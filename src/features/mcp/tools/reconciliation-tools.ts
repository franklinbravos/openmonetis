import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { eq, gte, lte, type SQL } from "drizzle-orm";
import { z } from "zod";
import { transactions } from "@/db/schema";
import {
	saveCardImportPdfPasswordAction,
	updateCardImportPdfPasswordSettingsAction,
} from "@/features/cards/actions/import-pdf-password-action";
import { fetchDashboardAccounts } from "@/features/dashboard/lib/accounts-queries";
import { fetchInvoiceData } from "@/features/invoices/queries";
import {
	type AppRow,
	type DocumentLine,
	reconcile,
	stripInstallment,
} from "@/features/mcp/lib/reconcile-match";
import {
	linkTransactionsToBatch,
	loadOwnedBatch,
	readStoredDocument,
	type StoredDocument,
} from "@/features/mcp/lib/stored-documents";
import {
	getMcpFinancialContext,
	idField,
	periodField,
	runAction,
	runRead,
	toDateOnly,
	toMoney,
} from "@/features/mcp/lib/tool-helpers";
import { loadReferenceData } from "@/features/mcp/tools/context-tools";
import {
	fetchImportDescriptionMemory,
	saveCategoryMappings,
} from "@/features/transactions/actions/category-memory-action";
import { undoImportAction } from "@/features/transactions/actions/import-action";
import { createTransactionAction } from "@/features/transactions/actions/single-actions";
import {
	PAYMENT_METHODS,
	TRANSACTION_TYPES,
} from "@/features/transactions/lib/constants";
import { normalizeDescriptionKey } from "@/features/transactions/lib/import-utils";
import { fetchTransactionsWithRelations } from "@/features/transactions/queries";
import { ActionError } from "@/shared/lib/actions/action-error";
import { parseLocalDateString } from "@/shared/utils/date";

const passwordField = z
	.string()
	.optional()
	.describe(
		"Senha do PDF, só se o arquivo for protegido e o cartão não tiver regra de senha salva.",
	);

const round = (value: number) => Math.round(value * 100) / 100;

const serializeLine = (line: DocumentLine) => ({
	index: line.index,
	date: line.date,
	description: line.description,
	amount: line.amount,
	installment: line.installment,
});

function documentRange(doc: StoredDocument) {
	if (doc.statement.period) return doc.statement.period;
	const dates = doc.lines.map((l) => l.date).sort();
	return dates.length ? { from: dates[0], to: dates[dates.length - 1] } : null;
}

/** Recorta um extrato de vários meses para um mês só (linhas e intervalo). */
function restrictToMonth(doc: StoredDocument, period: string): StoredDocument {
	const [year, month] = period.split("-").map(Number);
	const lastDay = new Date(Date.UTC(year, month, 0)).getUTCDate();
	const monthStart = `${period}-01`;
	const monthEnd = `${period}-${String(lastDay).padStart(2, "0")}`;
	const range = documentRange(doc);
	const from = range && range.from > monthStart ? range.from : monthStart;
	const to = range && range.to < monthEnd ? range.to : monthEnd;
	return {
		...doc,
		statement: {
			...doc.statement,
			period: { from, to },
			accountBalances: null,
		},
		lines: doc.lines.filter((line) => line.date.startsWith(period)),
	};
}

async function loadAppRows(doc: StoredDocument): Promise<AppRow[]> {
	const { dataOwnerUserId } = await getMcpFinancialContext();
	const filters: SQL[] = [eq(transactions.userId, dataOwnerUserId)];

	if (doc.cardId) {
		const period = doc.period ?? doc.statement.invoice?.period;
		if (!period) {
			throw new ActionError(
				"Não sei o mês desta fatura: guarde-a informando o período.",
			);
		}
		filters.push(
			eq(transactions.cardId, doc.cardId),
			eq(transactions.period, period),
		);
	} else if (doc.accountId) {
		const range = documentRange(doc);
		if (!range) return [];
		filters.push(
			eq(transactions.accountId, doc.accountId),
			gte(transactions.purchaseDate, parseLocalDateString(range.from)),
			lte(transactions.purchaseDate, parseLocalDateString(range.to)),
		);
	} else {
		throw new ActionError(
			"Este arquivo não está vinculado a um cartão ou conta.",
		);
	}

	const rows = await fetchTransactionsWithRelations({
		filters,
		excludeInitialBalanceFromIncome: false,
	});
	return rows.map((row) => ({
		id: row.id,
		name: row.name,
		purchaseDate: toDateOnly(row.purchaseDate),
		signedAmount: toMoney(row.amount),
		installment:
			row.condition === "Parcelado" &&
			row.currentInstallment &&
			row.installmentCount
				? { current: row.currentInstallment, total: row.installmentCount }
				: null,
		transactionType: row.transactionType,
	}));
}

async function suggestCategories(descriptions: string[]) {
	const cleaned = descriptions.map((d) => stripInstallment(d));
	const memory = await fetchImportDescriptionMemory(cleaned);
	const ref = await loadReferenceData();
	const nameById = new Map(ref.categories.map((c) => [c.id, c.name]));
	return descriptions.map((description, index) => {
		const entry = memory[normalizeDescriptionKey(cleaned[index])];
		const categoryId = entry?.categoryId ?? null;
		return {
			description,
			categoryId,
			categoryName: categoryId ? (nameById.get(categoryId) ?? null) : null,
			payerId: entry?.payerId ?? null,
		};
	});
}

/** Forma de pagamento provável de uma linha de extrato de conta. */
function guessAccountPaymentMethod(description: string) {
	const text = description.toUpperCase();
	if (/\bPIX\b/.test(text)) return "Pix";
	if (/BOLETO|TITULO|TÍTULO|PAGAMENTO EFETUADO/.test(text)) return "Boleto";
	if (/TED|DOC|TRANSFER/.test(text)) return "Transferência bancária";
	if (/DEBITO|DÉBITO|COMPRA/.test(text)) return "Cartão de débito";
	return "Pix";
}

export function registerReconciliationTools(server: McpServer) {
	server.registerTool(
		"read_invoice_file",
		{
			title: "Ler fatura/extrato guardado",
			description:
				"Lê no servidor um arquivo do histórico de importações (PDF, OFX, CSV, XLS) e devolve as linhas (índice, data, descrição, valor com sinal, parcela) e o resumo (total, vencimento, saldos). Abre PDF com senha usando a regra salva no cartão. Use depois de guardar o arquivo (attach_invoice_file ou link de upload) e pegar o importBatchId em list_invoice_files.",
			inputSchema: {
				importBatchId: z.string().uuid(),
				password: passwordField,
			},
			annotations: { readOnlyHint: true },
		},
		({ importBatchId, password }) =>
			runRead(async () => {
				const doc = await readStoredDocument(importBatchId, password);
				return {
					importBatchId,
					fileName: doc.fileName,
					cardId: doc.cardId,
					accountId: doc.accountId,
					period: doc.period,
					bank: doc.statement.source,
					isCreditCard: doc.statement.isCreditCard,
					range: documentRange(doc),
					invoice: doc.statement.invoice ?? null,
					accountBalances: doc.statement.accountBalances ?? null,
					totals: {
						lines: doc.lines.length,
						outflows: round(
							doc.lines
								.filter((l) => l.amount < 0)
								.reduce((a, l) => a + l.amount, 0),
						),
						inflows: round(
							doc.lines
								.filter((l) => l.amount > 0)
								.reduce((a, l) => a + l.amount, 0),
						),
					},
					lines: doc.lines.map(serializeLine),
				};
			}),
	);

	server.registerTool(
		"reconcile_invoice_file",
		{
			title: "Conferir fatura/extrato com o app",
			description:
				"Confere item a item um arquivo guardado contra os lançamentos do app: do cartão no mês da fatura, ou da conta no período do extrato. Devolve o que casou, o que falta no app (com categoria sugerida pelo histórico), o que sobra no app, diferenças de valor e os totais dos dois lados. Use import_invoice_file_lines para lançar o que falta.",
			inputSchema: {
				importBatchId: z.string().uuid(),
				password: passwordField,
				period: periodField
					.optional()
					.describe(
						"Só extrato de conta: confere apenas este mês (YYYY-MM) de um extrato que cobre vários meses.",
					),
			},
			annotations: { readOnlyHint: true },
		},
		({ importBatchId, password, period }) =>
			runRead(async () => {
				const fullDoc = await readStoredDocument(importBatchId, password);
				const doc =
					period && fullDoc.accountId
						? restrictToMonth(fullDoc, period)
						: fullDoc;
				const rows = await loadAppRows(doc);
				const mode = doc.cardId ? "card" : "account";
				const result = reconcile(doc.lines, rows, mode);
				const suggestions = await suggestCategories(
					result.missingInApp.map((l) => l.description),
				);
				const { userId } = await getMcpFinancialContext();

				const documentNet = round(
					doc.lines
						.filter((l) => !result.invoicePayments.includes(l))
						.reduce((a, l) => a + l.amount, 0),
				);
				let totals: Record<string, unknown>;
				if (doc.cardId) {
					const period = doc.period ?? doc.statement.invoice?.period ?? "";
					const invoice = await fetchInvoiceData(userId, doc.cardId, period);
					totals = {
						documentInvoiceTotal:
							doc.statement.invoice?.totalAmount ?? round(-documentNet),
						appInvoiceTotal: Math.abs(toMoney(invoice.totalAmount)),
						appInvoiceStatus: invoice.invoiceStatus,
						period,
					};
				} else {
					const snapshot = await fetchDashboardAccounts(userId);
					totals = {
						documentNet,
						appNetInRange: round(rows.reduce((a, r) => a + r.signedAmount, 0)),
						documentBalances: doc.statement.accountBalances ?? null,
						appCurrentBalance:
							snapshot.accounts.find((a) => a.id === doc.accountId)?.balance ??
							null,
						range: documentRange(doc),
					};
				}

				return {
					importBatchId,
					target: doc.cardId
						? { cardId: doc.cardId }
						: { accountId: doc.accountId },
					totals,
					summary: {
						documentLines: doc.lines.length,
						matched: result.matched.length,
						amountMismatches: result.amountMismatches.length,
						missingInApp: result.missingInApp.length,
						missingInAppTotal: round(
							result.missingInApp.reduce((a, l) => a + l.amount, 0),
						),
						extraInApp: result.extraInApp.length,
						invoicePayments: result.invoicePayments.length,
					},
					missingInApp: result.missingInApp.map((line, i) => ({
						...serializeLine(line),
						suggestedCategoryId: suggestions[i]?.categoryId ?? null,
						suggestedCategory: suggestions[i]?.categoryName ?? null,
					})),
					amountMismatches: result.amountMismatches.map((m) => ({
						line: serializeLine(m.line),
						transactionId: m.row.id,
						appName: m.row.name,
						appAmount: m.row.signedAmount,
						difference: m.difference,
					})),
					extraInApp: result.extraInApp,
					invoicePayments: result.invoicePayments.map(serializeLine),
					matched: result.matched.map((m) => ({
						index: m.line.index,
						transactionId: m.row.id,
						dateDiffDays: m.dateDiffDays,
					})),
				};
			}),
	);

	server.registerTool(
		"suggest_categories",
		{
			title: "Sugerir categorias",
			description:
				"Sugere categoria (e pessoa) para descrições de compras, pela memória de importações e pelo histórico do usuário. Descrição sem sugestão volta com categoryId nulo: pergunte ao usuário.",
			inputSchema: {
				descriptions: z.array(z.string().trim().min(1)).min(1).max(300),
			},
			annotations: { readOnlyHint: true },
		},
		({ descriptions }) => runRead(() => suggestCategories(descriptions)),
	);

	server.registerTool(
		"import_invoice_file_lines",
		{
			title: "Lançar linhas da fatura/extrato",
			description:
				"Cria lançamentos a partir de linhas de um arquivo guardado (índices de read_invoice_file/reconcile_invoice_file). Fatura de cartão: entra no cartão e no mês da fatura; linha 'Parcela k de n' vira série a partir da parcela k com o valor exato de cada parcela. Extrato: entra na conta como pago, com forma de pagamento deduzida (ajustável). Os lançamentos ficam vinculados ao arquivo no histórico e as categorias escolhidas são memorizadas para as próximas importações. Transferências entre contas próprias: use transfer_between_accounts. Fatura já paga recusa lançamentos novos: reabra com set_invoice_payment_status antes.",
			inputSchema: {
				importBatchId: z.string().uuid(),
				password: passwordField,
				items: z
					.array(
						z.object({
							index: z.number().int().min(0),
							categoryId: idField("categoria"),
							name: z
								.string()
								.trim()
								.min(1)
								.optional()
								.describe(
									"Nome a usar (padrão: descrição do arquivo, sem a parcela).",
								),
							payerId: idField("pessoa").optional(),
							paymentMethod: z
								.enum(PAYMENT_METHODS)
								.optional()
								.describe("Só extrato de conta."),
							transactionType: z
								.enum(TRANSACTION_TYPES)
								.optional()
								.describe("Padrão: pelo sinal do valor."),
							note: z.string().max(500).optional(),
						}),
					)
					.min(1)
					.max(300),
			},
		},
		({ importBatchId, password, items }) =>
			runRead(async () => {
				const doc = await readStoredDocument(importBatchId, password);
				const { adminPayerId } = await getMcpFinancialContext();
				const byIndex = new Map(doc.lines.map((l) => [l.index, l]));
				const period = doc.period ?? doc.statement.invoice?.period ?? undefined;
				if (doc.cardId && !period) {
					throw new ActionError(
						"Não sei o mês desta fatura: guarde-a informando o período.",
					);
				}

				const results: Array<{
					index: number;
					ok: boolean;
					ids?: string[];
					error?: string;
				}> = [];
				const toLink: string[] = [];
				const learned: {
					description: string;
					sourceDescription: string;
					categoryId: string;
				}[] = [];

				for (const item of items) {
					const line = byIndex.get(item.index);
					if (!line) {
						results.push({
							index: item.index,
							ok: false,
							error: "Linha inexistente.",
						});
						continue;
					}
					const name = item.name ?? stripInstallment(line.description);
					const transactionType =
						item.transactionType ?? (line.amount < 0 ? "Despesa" : "Receita");
					const base = {
						name,
						transactionType,
						categoryId: item.categoryId,
						payerId: item.payerId ?? adminPayerId,
						purchaseDate: line.date,
						note: item.note ?? null,
						isSplit: false,
					};

					const input = doc.cardId
						? {
								...base,
								paymentMethod: "Cartão de crédito" as const,
								cardId: doc.cardId,
								period,
								...(line.installment && line.installment.total > 1
									? {
											condition: "Parcelado" as const,
											// Valor da parcela × n: a divisão do app devolve a parcela exata.
											amount: round(
												Math.abs(line.amount) * line.installment.total,
											),
											installmentCount: line.installment.total,
											startInstallment: line.installment.current,
										}
									: {
											condition: "À vista" as const,
											amount: Math.abs(line.amount),
										}),
							}
						: {
								...base,
								condition: "À vista" as const,
								amount: Math.abs(line.amount),
								paymentMethod: (item.paymentMethod ??
									guessAccountPaymentMethod(
										line.description,
									)) as (typeof PAYMENT_METHODS)[number],
								accountId: doc.accountId,
								isSettled: true,
							};

					try {
						const created = await createTransactionAction(input);
						if (!created.success) {
							results.push({
								index: item.index,
								ok: false,
								error: created.error,
							});
							continue;
						}
						const ids = created.data?.ids ?? [];
						// Vincula a série inteira: "desfazer importação" remove tudo que
						// este documento criou, sem deixar parcelas futuras órfãs.
						toLink.push(...ids);
						results.push({ index: item.index, ok: true, ids });
						learned.push({
							description: name,
							sourceDescription: line.description,
							categoryId: item.categoryId,
						});
					} catch (error) {
						console.error("[MCP] import_invoice_file_lines:", error);
						results.push({
							index: item.index,
							ok: false,
							error:
								error instanceof ActionError
									? error.message
									: "Algo deu errado.",
						});
					}
				}

				const link = toLink.length
					? await linkTransactionsToBatch(importBatchId, toLink)
					: null;
				if (learned.length) await saveCategoryMappings(learned);

				return {
					created: results.filter((r) => r.ok).length,
					failed: results.filter((r) => !r.ok).length,
					linkedToFile: link?.linkedTransactions ?? 0,
					results,
				};
			}),
	);

	server.registerTool(
		"link_transactions_to_invoice_file",
		{
			title: "Vincular lançamentos ao arquivo",
			description:
				"Vincula lançamentos já existentes a uma fatura/extrato guardado: o histórico passa a mostrar 'Importado' e o 'desfazer importação' do app passa a considerar esses lançamentos.",
			inputSchema: {
				importBatchId: z.string().uuid(),
				transactionIds: z.array(idField("lançamento")).min(1).max(500),
			},
		},
		({ importBatchId, transactionIds }) =>
			runAction(async () => ({
				success: true as const,
				message: "Lançamentos vinculados ao arquivo.",
				data: await linkTransactionsToBatch(importBatchId, transactionIds),
			})),
	);

	server.registerTool(
		"delete_invoice_file",
		{
			title: "Apagar arquivo / desfazer importação",
			description:
				"Apaga um arquivo do histórico de importações e TODOS os lançamentos vinculados a ele (o mesmo 'desfazer importação' do app). Irreversível: confirme com o usuário, dizendo quantos lançamentos vinculados serão removidos (list_invoice_files mostra importedCount).",
			inputSchema: { importBatchId: z.string().uuid() },
			annotations: { destructiveHint: true },
		},
		({ importBatchId }) =>
			runAction(async () => {
				await loadOwnedBatch(importBatchId);
				const result = await undoImportAction(importBatchId);
				return result.success
					? {
							success: true as const,
							message: "Arquivo e lançamentos vinculados removidos.",
						}
					: {
							success: false as const,
							error: result.error ?? "Não foi possível remover.",
						};
			}),
	);

	server.registerTool(
		"set_card_pdf_password",
		{
			title: "Regra de senha do PDF do cartão",
			description:
				"Salva (criptografada) a regra de senha dos PDFs de fatura de um cartão, para o servidor abrir as próximas faturas sozinho. Regras: fixed (senha fixa), cpf_first_6, cnpj_first_6, cpf_digits (o secret é o documento) ou none (remove).",
			inputSchema: {
				cardId: idField("cartão"),
				rule: z.enum([
					"none",
					"fixed",
					"cpf_first_6",
					"cnpj_first_6",
					"cpf_digits",
				]),
				secret: z
					.string()
					.trim()
					.min(1)
					.optional()
					.describe("Senha (fixed) ou documento (cpf/cnpj)."),
			},
		},
		({ cardId, rule, secret }) =>
			runAction(async () => {
				const result =
					rule === "none" || !secret
						? await updateCardImportPdfPasswordSettingsAction({
								cardId,
								rule,
								secret,
							})
						: await saveCardImportPdfPasswordAction({ cardId, rule, secret });
				return result.success
					? {
							success: true as const,
							message: result.message ?? "Regra de senha salva.",
						}
					: {
							success: false as const,
							error: result.error ?? "Não foi possível salvar.",
						};
			}),
	);
}
