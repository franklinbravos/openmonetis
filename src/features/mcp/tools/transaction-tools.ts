import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { eq, gte, ilike, inArray, lte, type SQL, sql } from "drizzle-orm";
import { z } from "zod";
import { transactions } from "@/db/schema";
import { resolveTransactionPeriodForMcp } from "@/features/mcp/lib/card-period";
import {
	dateField,
	getMcpFinancialContext,
	getMcpUserId,
	idField,
	periodField,
	runAction,
	runRead,
	toDateOnly,
	toMoney,
	toolError,
} from "@/features/mcp/lib/tool-helpers";
import { setTransactionTagsAction } from "@/features/tags/actions";
import { resolveTagIdsByNames } from "@/features/tags/lib/resolve-tags";
import {
	createMassTransactionsAction,
	deleteMultipleTransactionsAction,
	deleteTransactionBulkAction,
	updateTransactionBulkAction,
} from "@/features/transactions/actions/bulk-actions";
import {
	linkTransactionsAction,
	unlinkTransactionsAction,
} from "@/features/transactions/actions/link-actions";
import {
	endRecurringSeriesAction,
	listRecurringSeriesAction,
} from "@/features/transactions/actions/recurring-series";
import { refundTransactionAction } from "@/features/transactions/actions/refund-action";
import {
	convertTransactionToInstallmentAction,
	convertTransactionToRecurringAction,
	createTransactionAction,
	deleteTransactionAction,
	toggleTransactionSettlementAction,
	updateTransactionAction,
} from "@/features/transactions/actions/single-actions";
import {
	deleteStatementAliasesAction,
	listStatementAliasesAction,
	saveStatementAliasesAction,
} from "@/features/transactions/actions/statement-alias-actions";
import {
	PAYMENT_METHODS,
	TRANSACTION_CONDITIONS,
	TRANSACTION_TYPES,
} from "@/features/transactions/lib/constants";
import { TRANSACTION_LINK_KINDS } from "@/features/transactions/lib/transaction-links";
import { loadTransactionLinks } from "@/features/transactions/lib/transaction-links-queries";
import {
	fetchTransactionsMonthSummaries,
	fetchTransactionsPage,
	fetchTransactionsWithRelations,
} from "@/features/transactions/queries";
import { ActionError } from "@/shared/lib/actions/action-error";
import { assertFinancialEditAccess } from "@/shared/lib/payers/financial-access";
import { fetchTransactionIdsByTagIds } from "@/shared/lib/tags/queries";
import {
	getTodayInfo,
	parseLocalDateString,
	toDateOnlyString,
} from "@/shared/utils/date";

const scopeField = z
	.enum(["current", "future", "all", "period"])
	.default("current")
	.describe(
		"Alcance em séries (parcelado/recorrente): current = só este lançamento; future = este e os próximos; all = a série inteira; period = todos do mesmo mês. Para lançamentos avulsos use current.",
	);

type TransactionRow = Awaited<
	ReturnType<typeof fetchTransactionsWithRelations>
>[number];

function serializeTransaction(row: TransactionRow) {
	return {
		id: row.id,
		name: row.name,
		amount: Math.abs(toMoney(row.amount)),
		signedAmount: toMoney(row.amount),
		transactionType: row.transactionType,
		condition: row.condition,
		paymentMethod: row.paymentMethod,
		purchaseDate: toDateOnly(row.purchaseDate),
		period: row.period,
		dueDate: toDateOnly(row.dueDate),
		boletoPaymentDate: toDateOnly(row.boletoPaymentDate),
		isSettled: row.isSettled,
		installment:
			row.condition === "Parcelado"
				? { current: row.currentInstallment, total: row.installmentCount }
				: null,
		recurrenceCount: row.recurrenceCount,
		seriesId: row.seriesId,
		isDivided: row.isDivided,
		category: row.category
			? {
					id: row.category.id,
					name: row.category.name,
					type: row.category.type,
				}
			: null,
		account: row.financialAccount
			? { id: row.financialAccount.id, name: row.financialAccount.name }
			: null,
		card: row.card ? { id: row.card.id, name: row.card.name } : null,
		payer: row.payer ? { id: row.payer.id, name: row.payer.name } : null,
		note: row.note,
		tags: (row.tags ?? []).map((tag) => ({ id: tag.id, name: tag.name })),
		hasAttachments: row.hasAttachments,
	};
}

async function loadOwnedTransaction(id: string) {
	const { dataOwnerUserId } = await getMcpFinancialContext();
	const [row] = await fetchTransactionsWithRelations({
		filters: [
			eq(transactions.id, id),
			eq(transactions.userId, dataOwnerUserId),
		],
		excludeInitialBalanceFromIncome: false,
	});
	return row ?? null;
}

const splitSharesField = z
	.array(
		z.object({
			payerId: idField("pessoa"),
			amount: z.number().min(0).describe("Valor da parte desta pessoa."),
		}),
	)
	.min(2)
	.optional()
	.describe(
		"Divisão entre pessoas (mín. 2 partes, incluindo a pessoa principal). A soma deve ser o valor total.",
	);

const updateTransactionShape = {
	id: idField("lançamento"),
	scope: scopeField,
	name: z.string().trim().min(1).optional(),
	amount: z.number().min(0).optional(),
	purchaseDate: dateField.optional(),
	period: periodField.optional(),
	categoryId: idField("categoria").optional(),
	accountId: idField("conta").optional(),
	cardId: idField("cartão").optional(),
	payerId: idField("pessoa").optional(),
	paymentMethod: z
		.enum(PAYMENT_METHODS)
		.optional()
		.describe("Só para scope=current."),
	transactionType: z
		.enum(TRANSACTION_TYPES)
		.optional()
		.describe("Só para scope=current."),
	dueDate: dateField.nullable().optional(),
	boletoPaymentDate: dateField.nullable().optional(),
	isSettled: z.boolean().optional(),
	note: z.string().max(500).nullable().optional(),
	tagIds: z
		.array(idField("tag"))
		.max(10)
		.optional()
		.describe(
			"Substitui as tags do lançamento por estas (lista vazia = sem tags). Para só acrescentar, use tag_transactions.",
		),
};

const updateTransactionSchema = z.object(updateTransactionShape);
type UpdateTransactionInput = z.infer<typeof updateTransactionSchema>;

/** Edição parcial de um lançamento (mantém o que não foi informado). */
async function applyTransactionUpdate(input: UpdateTransactionInput) {
	const { tagIds, ...rest } = input;
	const hasOtherChanges = Object.entries(rest).some(
		([key, value]) => key !== "id" && key !== "scope" && value !== undefined,
	);
	const result = hasOtherChanges
		? await applyTransactionFieldsUpdate(rest)
		: { success: true as const, message: "Lançamento mantido." };
	if (!result.success || tagIds === undefined || !("message" in result)) {
		return result;
	}
	const tagResult = await setTransactionTagsAction({
		transactionIds: [input.id],
		tagIds,
	});
	return tagResult.success
		? {
				success: true as const,
				message: hasOtherChanges
					? `${result.message} Tags atualizadas.`
					: "Tags atualizadas.",
			}
		: tagResult;
}

async function applyTransactionFieldsUpdate(
	input: Omit<UpdateTransactionInput, "tagIds">,
) {
	const existing = await loadOwnedTransaction(input.id);
	if (!existing) return { success: false, error: "Lançamento não encontrado." };
	if (existing.isDivided) {
		return {
			success: false,
			error: "Lançamentos divididos entre pessoas devem ser editados pelo app.",
		};
	}

	const keep = <T>(patch: T | undefined, current: T) =>
		patch === undefined ? current : patch;

	if (input.scope !== "current" && existing.seriesId) {
		return updateTransactionBulkAction({
			id: input.id,
			scope: input.scope,
			name: keep(input.name, existing.name),
			categoryId: keep(input.categoryId, existing.categoryId),
			note: keep(input.note, existing.note),
			payerId: keep(input.payerId, existing.payerId),
			accountId: keep(input.accountId, existing.accountId),
			cardId: keep(input.cardId, existing.cardId),
			amount: input.amount,
			purchaseDate: input.purchaseDate,
			period: input.period,
			dueDate: input.dueDate,
			boletoPaymentDate: input.boletoPaymentDate,
			isSettled: input.isSettled,
		});
	}

	const purchaseDate = keep(
		input.purchaseDate,
		toDateOnly(existing.purchaseDate) ?? undefined,
	);
	const dueDate = keep(input.dueDate, toDateOnly(existing.dueDate));
	const boletoPaymentDate = keep(
		input.boletoPaymentDate,
		toDateOnly(existing.boletoPaymentDate),
	);

	return updateTransactionAction({
		id: input.id,
		name: keep(input.name, existing.name),
		amount: keep(input.amount, Math.abs(toMoney(existing.amount))),
		transactionType: keep(
			input.transactionType,
			existing.transactionType as (typeof TRANSACTION_TYPES)[number],
		),
		condition: existing.condition as (typeof TRANSACTION_CONDITIONS)[number],
		paymentMethod: keep(
			input.paymentMethod,
			existing.paymentMethod as (typeof PAYMENT_METHODS)[number],
		),
		purchaseDate: purchaseDate as string,
		// Mantém o mês quando a data não muda; senão recalcula (cartão pela
		// regra de fechamento, demais pelo servidor).
		period:
			input.period ??
			(input.purchaseDate
				? await resolveTransactionPeriodForMcp({
						cardId: keep(input.cardId, existing.cardId),
						paymentMethod: keep(input.paymentMethod, existing.paymentMethod),
						purchaseDate: input.purchaseDate,
					})
				: existing.period),
		categoryId: keep(input.categoryId, existing.categoryId),
		accountId: keep(input.accountId, existing.accountId),
		cardId: keep(input.cardId, existing.cardId),
		payerId: keep(input.payerId, existing.payerId),
		note: keep(input.note, existing.note),
		installmentCount: existing.installmentCount ?? undefined,
		startInstallment: existing.currentInstallment ?? undefined,
		recurrenceCount: existing.recurrenceCount ?? undefined,
		dueDate: dueDate ?? undefined,
		boletoPaymentDate: boletoPaymentDate ?? undefined,
		isSettled: keep(input.isSettled, existing.isSettled),
		isSplit: false,
	});
}

export function registerTransactionTools(server: McpServer) {
	server.registerTool(
		"list_transactions",
		{
			title: "Listar lançamentos",
			description:
				"Lista lançamentos com filtros. Por padrão usa o período atual e só a pessoa admin (sem duplicar divisões). Valores sempre positivos em `amount`; `signedAmount` traz o sinal (despesa negativa).",
			inputSchema: {
				period: periodField
					.optional()
					.describe(
						"Período (YYYY-MM). Padrão: mês atual. Ignorado se dateFrom/dateTo forem informados.",
					),
				dateFrom: dateField
					.optional()
					.describe("Data de compra inicial (YYYY-MM-DD)."),
				dateTo: dateField
					.optional()
					.describe("Data de compra final (YYYY-MM-DD)."),
				search: z
					.string()
					.trim()
					.min(1)
					.optional()
					.describe("Busca no nome/estabelecimento."),
				transactionType: z.enum(TRANSACTION_TYPES).optional(),
				paymentMethod: z.enum(PAYMENT_METHODS).optional(),
				condition: z.enum(TRANSACTION_CONDITIONS).optional(),
				categoryId: idField("categoria").optional(),
				accountId: idField("conta").optional(),
				cardId: idField("cartão").optional(),
				payerId: idField("pessoa")
					.optional()
					.describe("Filtra por pessoa. Padrão: pessoa admin."),
				allPayers: z
					.boolean()
					.optional()
					.describe("true = inclui as partes de todas as pessoas."),
				isSettled: z
					.boolean()
					.optional()
					.describe("true = pagos/recebidos; false = em aberto."),
				tagIds: z
					.array(idField("tag"))
					.optional()
					.describe("Filtra por tags (IDs de list_tags)."),
				tagNames: z
					.array(z.string().trim().min(1))
					.optional()
					.describe("Filtra por tags pelo nome (sem diferenciar maiúsculas)."),
				tagMatch: z
					.enum(["any", "all"])
					.default("any")
					.describe("any = tem qualquer uma das tags; all = tem todas."),
				page: z.number().int().min(1).default(1),
				pageSize: z.number().int().min(1).max(200).default(50),
			},
			annotations: { readOnlyHint: true },
		},
		(input) =>
			runRead(async () => {
				const { dataOwnerUserId, adminPayerId } =
					await getMcpFinancialContext();
				const filters: SQL[] = [eq(transactions.userId, dataOwnerUserId)];

				if (input.dateFrom || input.dateTo) {
					if (input.dateFrom) {
						filters.push(
							gte(
								transactions.purchaseDate,
								parseLocalDateString(input.dateFrom),
							),
						);
					}
					if (input.dateTo) {
						filters.push(
							lte(
								transactions.purchaseDate,
								parseLocalDateString(input.dateTo),
							),
						);
					}
				} else {
					filters.push(
						eq(transactions.period, input.period ?? getTodayInfo().period),
					);
				}

				const payerId =
					input.payerId ?? (input.allPayers ? null : adminPayerId);
				if (payerId) filters.push(eq(transactions.payerId, payerId));
				if (input.search)
					filters.push(ilike(transactions.name, `%${input.search}%`));
				if (input.transactionType)
					filters.push(eq(transactions.transactionType, input.transactionType));
				if (input.paymentMethod)
					filters.push(eq(transactions.paymentMethod, input.paymentMethod));
				if (input.condition)
					filters.push(eq(transactions.condition, input.condition));
				if (input.categoryId)
					filters.push(eq(transactions.categoryId, input.categoryId));
				if (input.accountId)
					filters.push(eq(transactions.accountId, input.accountId));
				if (input.cardId) filters.push(eq(transactions.cardId, input.cardId));
				if (input.isSettled !== undefined)
					filters.push(eq(transactions.isSettled, input.isSettled));
				if (input.tagIds?.length || input.tagNames?.length) {
					const byName = input.tagNames?.length
						? await resolveTagIdsByNames(dataOwnerUserId, input.tagNames, false)
						: { ids: [] };
					const tagIds = [...new Set([...(input.tagIds ?? []), ...byName.ids])];
					const taggedIds = tagIds.length
						? await fetchTransactionIdsByTagIds(
								dataOwnerUserId,
								tagIds,
								input.tagMatch,
							)
						: [];
					filters.push(
						taggedIds.length ? inArray(transactions.id, taggedIds) : sql`false`,
					);
				}

				const result = await fetchTransactionsPage(filters, {
					page: input.page,
					pageSize: input.pageSize,
				});
				const rows = result.rows.map(serializeTransaction);
				const pageTotals = rows.reduce(
					(acc, row) => {
						if (row.transactionType === "Receita") acc.receitas += row.amount;
						else if (row.transactionType === "Despesa")
							acc.despesas += row.amount;
						return acc;
					},
					{ receitas: 0, despesas: 0 },
				);

				return {
					pagination: {
						page: result.page,
						pageSize: result.pageSize,
						totalItems: result.totalItems,
						totalPages: result.totalPages,
					},
					pageTotals: {
						receitas: toMoney(pageTotals.receitas),
						despesas: toMoney(pageTotals.despesas),
					},
					transactions: rows,
				};
			}),
	);

	server.registerTool(
		"get_transaction",
		{
			title: "Detalhar lançamento",
			description:
				"Retorna um lançamento pelo ID, com categoria, conta/cartão, pessoa e vínculos (`links.settles`: o que ele quita; `links.settledBy`: o que o quita).",
			inputSchema: { id: idField("lançamento") },
			annotations: { readOnlyHint: true },
		},
		({ id }) =>
			runRead(async () => {
				const row = await loadOwnedTransaction(id);
				if (!row) throw new ActionError("Lançamento não encontrado.");
				const { dataOwnerUserId } = await getMcpFinancialContext();
				const links = await loadTransactionLinks(dataOwnerUserId, id);
				return { ...serializeTransaction(row), links };
			}),
	);

	server.registerTool(
		"get_monthly_history",
		{
			title: "Histórico mensal",
			description:
				"Receitas, despesas e saldo por mês (últimos 24 meses até 2 meses à frente), por data de compra.",
			annotations: { readOnlyHint: true },
		},
		() =>
			runRead(async () => {
				const { userId } = await getMcpFinancialContext();
				return fetchTransactionsMonthSummaries(userId);
			}),
	);

	server.registerTool(
		"create_transaction",
		{
			title: "Criar lançamento",
			description:
				"Cria uma despesa, receita ou transferência. Use get_reference_data para obter categoryId, accountId/cardId e payerId. Cartão de crédito exige cardId; as demais formas exigem accountId. Parcelado exige installmentCount (≥2); recorrente aceita recurrenceCount (meses).",
			inputSchema: {
				name: z
					.string()
					.trim()
					.min(1)
					.describe("Estabelecimento ou descrição."),
				amount: z
					.number()
					.min(0)
					.describe("Valor total em reais, positivo (ex.: 129.9)."),
				transactionType: z.enum(TRANSACTION_TYPES).default("Despesa"),
				paymentMethod: z.enum(PAYMENT_METHODS),
				condition: z.enum(TRANSACTION_CONDITIONS).default("À vista"),
				categoryId: idField("categoria"),
				accountId: idField("conta")
					.optional()
					.describe("Obrigatório quando não é cartão de crédito."),
				cardId: idField("cartão")
					.optional()
					.describe("Obrigatório para cartão de crédito."),
				payerId: idField("pessoa").optional().describe("Padrão: pessoa admin."),
				purchaseDate: dateField
					.optional()
					.describe("Data da compra. Padrão: hoje."),
				period: periodField
					.optional()
					.describe(
						"Mês de competência/fatura. Normalmente calculado automaticamente.",
					),
				installmentCount: z.number().int().min(2).max(60).optional(),
				startInstallment: z
					.number()
					.int()
					.min(1)
					.max(60)
					.optional()
					.describe("Parcela inicial (para compras já em andamento)."),
				recurrenceCount: z.number().int().min(2).max(60).optional(),
				dueDate: dateField.optional().describe("Vencimento (boletos/contas)."),
				boletoPaymentDate: dateField
					.optional()
					.describe("Data em que o boleto foi pago."),
				isSettled: z
					.boolean()
					.optional()
					.describe("Já foi pago/recebido? Ignorado para cartão de crédito."),
				note: z.string().max(500).optional(),
				splitShares: splitSharesField,
				tagIds: z
					.array(idField("tag"))
					.max(10)
					.optional()
					.describe("Tags do lançamento (IDs de list_tags)."),
				tagNames: z
					.array(z.string().trim().min(1).max(40))
					.max(10)
					.optional()
					.describe(
						'Tags pelo nome; as que não existem são criadas (ex.: "Viagem Fortaleza").',
					),
			},
		},
		({ tagNames, ...input }) =>
			runAction(async () => {
				const { adminPayerId, dataOwnerUserId } =
					await getMcpFinancialContext();
				if (tagNames?.length) await assertFinancialEditAccess(getMcpUserId());
				const byName = tagNames?.length
					? await resolveTagIdsByNames(dataOwnerUserId, tagNames, true)
					: { ids: [] };
				const tagIds = [...new Set([...(input.tagIds ?? []), ...byName.ids])];
				const isSplit = Boolean(
					input.splitShares && input.splitShares.length >= 2,
				);
				const purchaseDate =
					input.purchaseDate ??
					(toDateOnlyString(getTodayInfo().date) as string);
				return createTransactionAction({
					...input,
					purchaseDate,
					period: await resolveTransactionPeriodForMcp({
						...input,
						purchaseDate,
					}),
					payerId: input.payerId ?? adminPayerId,
					note: input.note ?? null,
					tagIds: tagIds.length ? tagIds : undefined,
					isSplit,
				});
			}),
	);

	server.registerTool(
		"create_transactions_batch",
		{
			title: "Criar vários lançamentos",
			description:
				"Cria vários lançamentos de uma vez que compartilham forma de pagamento, conta/cartão e tipo (ex.: itens de um extrato).",
			inputSchema: {
				transactionType: z.enum(TRANSACTION_TYPES).default("Despesa"),
				paymentMethod: z.enum(PAYMENT_METHODS),
				condition: z.enum(TRANSACTION_CONDITIONS).default("À vista"),
				accountId: idField("conta").optional(),
				cardId: idField("cartão").optional(),
				period: periodField.optional(),
				transactions: z
					.array(
						z.object({
							name: z.string().trim().min(1),
							amount: z.number().min(0),
							purchaseDate: dateField,
							categoryId: idField("categoria").optional(),
							payerId: idField("pessoa").optional(),
						}),
					)
					.min(1)
					.max(200),
			},
		},
		(input) =>
			runAction(async () => {
				const { adminPayerId } = await getMcpFinancialContext();
				// O lote compartilha um só período; no cartão, cada compra pode cair
				// numa fatura diferente — então agrupa por fatura e envia um lote cada.
				const groups = new Map<string | undefined, typeof input.transactions>();
				for (const item of input.transactions) {
					const period = await resolveTransactionPeriodForMcp({
						cardId: input.cardId,
						paymentMethod: input.paymentMethod,
						purchaseDate: item.purchaseDate,
						period: input.period,
					});
					groups.set(period, [...(groups.get(period) ?? []), item]);
				}

				const ids: string[] = [];
				for (const [period, items] of groups) {
					const result = await createMassTransactionsAction({
						fixedFields: {
							transactionType: input.transactionType,
							paymentMethod: input.paymentMethod,
							condition: input.condition,
							period,
							accountId: input.accountId ?? null,
							cardId: input.cardId ?? null,
						},
						transactions: items.map((item) => ({
							...item,
							categoryId: item.categoryId ?? null,
							payerId: item.payerId ?? adminPayerId,
						})),
					});
					if (!result.success) {
						return ids.length > 0
							? {
									success: false as const,
									error: `${result.error} (${ids.length} lançamento(s) de outras faturas já foram criados.)`,
								}
							: result;
					}
					ids.push(...(result.data?.ids ?? []));
				}
				return {
					success: true as const,
					message: `${ids.length} lançamento(s) criado(s).`,
					data: { ids },
				};
			}),
	);

	server.registerTool(
		"update_transaction",
		{
			title: "Editar lançamento",
			description:
				"Edita um lançamento. Informe só os campos que mudam; os demais são mantidos. Em séries (parcelado/recorrente) use `scope` para aplicar aos próximos ou à série inteira; em recorrência sem fim, scope=future/all também atualiza o modelo da série, e os meses gerados depois vêm com os valores novos. Lançamentos divididos entre pessoas devem ser editados no app. Para vários de uma vez, use update_transactions.",
			inputSchema: updateTransactionShape,
		},
		(input) => runAction(() => applyTransactionUpdate(input)),
	);

	server.registerTool(
		"update_transactions",
		{
			title: "Editar vários lançamentos",
			description:
				"Aplica várias edições numa chamada só (ex.: recategorizar itens de uma fatura, corrigir centavos de parcelas, mudar datas). Cada item segue as regras de update_transaction. Não para no primeiro erro: devolve o resultado de cada um.",
			inputSchema: {
				updates: z.array(updateTransactionSchema).min(1).max(100),
			},
		},
		({ updates }) =>
			runRead(async () => {
				const results = [];
				for (const update of updates) {
					try {
						const result = await applyTransactionUpdate(update);
						results.push(
							result.success
								? { id: update.id, ok: true }
								: { id: update.id, ok: false, error: result.error },
						);
					} catch (error) {
						console.error("[MCP] update_transactions:", error);
						results.push({
							id: update.id,
							ok: false,
							error:
								error instanceof ActionError
									? error.message
									: "Algo deu errado.",
						});
					}
				}
				return {
					updated: results.filter((r) => r.ok).length,
					failed: results.filter((r) => !r.ok).length,
					results,
				};
			}),
	);

	server.registerTool(
		"delete_transaction",
		{
			title: "Excluir lançamento",
			description:
				"Exclui um lançamento. Em séries, `scope` define se remove só este, os próximos ou a série inteira. Em recorrência sem fim, scope=current exclui só aquele mês (ele não volta a ser gerado) e scope=future encerra a série no mês anterior — para encerrar mantendo os pagos, prefira end_recurring_series. Irreversível — confirme com o usuário antes.",
			inputSchema: { id: idField("lançamento"), scope: scopeField },
			annotations: { destructiveHint: true },
		},
		(input) =>
			runAction(async () => {
				const existing = await loadOwnedTransaction(input.id);
				if (!existing)
					return { success: false, error: "Lançamento não encontrado." };
				if (input.scope !== "current" && existing.seriesId) {
					return deleteTransactionBulkAction({
						id: input.id,
						scope: input.scope,
					});
				}
				return deleteTransactionAction({ id: input.id });
			}),
	);

	server.registerTool(
		"end_recurring_series",
		{
			title: "Encerrar série recorrente",
			description:
				"Encerra uma série recorrente (assinatura cancelada, conta que deixou de existir). Grava o último mês da série, para que nenhum lançamento seja gerado depois dele, e exclui só os lançamentos NÃO pagos posteriores; os pagos ficam como histórico. Sem lastPeriod, o mês atual já fica sem lançamento (último mês = mês anterior). Exclui lançamentos — confirme com o usuário antes. Para remover só um mês, use delete_transaction com scope=current.",
			inputSchema: {
				id: idField("série").describe(
					"seriesId da série ou id de qualquer lançamento dela.",
				),
				lastPeriod: periodField
					.optional()
					.describe(
						"Último mês (YYYY-MM) que ainda pertence à série. Vazio = encerra a partir do mês atual.",
					),
			},
			annotations: { destructiveHint: true },
		},
		(input) => runAction(() => endRecurringSeriesAction(input)),
	);

	server.registerTool(
		"list_recurring_series",
		{
			title: "Listar séries recorrentes",
			description:
				"Lista as séries recorrentes com o modelo vigente (valor, conta, cartão, categoria, forma de pagamento e dia usados nos próximos meses), status (ativa/encerrada), primeiro e último mês, meses pulados e quantos lançamentos já foram pagos. IDs de conta/cartão/categoria batem com get_reference_data.",
			inputSchema: {
				status: z
					.enum(["active", "ended", "all"])
					.default("all")
					.describe("active = ativas; ended = encerradas; all = todas."),
			},
			annotations: { readOnlyHint: true },
		},
		(input) => runRead(() => listRecurringSeriesAction(input)),
	);

	server.registerTool(
		"delete_transactions",
		{
			title: "Excluir vários lançamentos",
			description:
				"Exclui uma lista de lançamentos avulsos pelos IDs. Irreversível — confirme antes.",
			inputSchema: { ids: z.array(idField("lançamento")).min(1).max(200) },
			annotations: { destructiveHint: true },
		},
		({ ids }) => runAction(() => deleteMultipleTransactionsAction({ ids })),
	);

	server.registerTool(
		"set_transaction_settled",
		{
			title: "Marcar como pago/recebido",
			description:
				"Marca (ou desmarca) um lançamento de conta/Pix/boleto como pago ou recebido. Não se aplica a cartão de crédito (use as ferramentas de fatura).",
			inputSchema: {
				id: idField("lançamento"),
				settled: z
					.boolean()
					.describe("true = pago/recebido; false = em aberto."),
				paymentDate: dateField.optional(),
				paymentAccountId: idField("conta")
					.optional()
					.describe("Conta usada no pagamento, se diferente."),
			},
		},
		(input) =>
			runAction(() =>
				toggleTransactionSettlementAction({
					id: input.id,
					value: input.settled,
					paymentDate: input.paymentDate,
					// Sem conta informada, não envia o campo: em boleto, `null` apaga a conta.
					paymentAccountId: input.paymentAccountId,
				}),
			),
	);

	server.registerTool(
		"refund_transaction",
		{
			title: "Estornar lançamento",
			description:
				'Registra o estorno/reembolso de uma despesa à vista (não dividida), criando uma receita "Reembolso de: …" na mesma conta/cartão. Cada despesa só pode ser estornada uma vez; no cartão, a fatura do mês do estorno não pode estar paga.',
			inputSchema: {
				originalTransactionId: idField("lançamento"),
				refundDate: dateField,
				refundPeriod: periodField.describe(
					"Mês em que o estorno entra (fatura/competência).",
				),
			},
		},
		(input) => runAction(() => refundTransactionAction(input)),
	);

	server.registerTool(
		"link_transactions",
		{
			title: "Vincular recebimento/pagamento a lançamentos",
			description:
				"Grava por ID que um lançamento (origem: o Pix recebido, o pagamento feito) quita outros (destinos), com o valor alocado em cada um. Ex.: o Pix de R$ 208 de quem foi reembolsar cobre duas despesas. N:N: um Pix pode cobrir várias despesas e uma despesa pode ser paga por vários Pix. Sem amount, o destino recebe o que ainda está livre nele (limitado ao que sobra na origem). Use no lugar de anotar o vínculo em texto.",
			inputSchema: {
				sourceTransactionId: idField("lançamento de origem").describe(
					"O recebimento ou pagamento que quita os destinos.",
				),
				kind: z
					.enum(TRANSACTION_LINK_KINDS)
					.describe(
						"reembolso = alguém devolveu o que foi gasto; pagamento = quita uma conta/dívida; adiantamento = pago antes da despesa existir.",
					),
				targets: z
					.array(
						z.object({
							transactionId: idField("lançamento de destino"),
							amount: z
								.number()
								.positive()
								.optional()
								.describe(
									"Valor alocado (positivo). Vazio = o que está livre.",
								),
						}),
					)
					.min(1)
					.max(50),
				note: z.string().trim().max(500).optional(),
			},
		},
		(input) => runAction(() => linkTransactionsAction(input)),
	);

	server.registerTool(
		"unlink_transactions",
		{
			title: "Remover vínculo entre lançamentos",
			description:
				"Remove vínculos pelo linkId (de get_transaction → links). Os lançamentos continuam; só a ligação some.",
			inputSchema: {
				linkIds: z.array(idField("vínculo")).min(1).max(100),
			},
		},
		(input) => runAction(() => unlinkTransactionsAction(input)),
	);

	server.registerTool(
		"list_statement_aliases",
		{
			title: "Listar apelidos de extrato",
			description:
				"Apelidos aprendidos: texto que o banco imprime no extrato (statementKey, normalizado) → nome do lançamento no app (targetName) e categoria. A importação usa o apelido para dar o nome do app à linha e casar com o cadastro pelo nome.",
			annotations: { readOnlyHint: true },
		},
		() => runRead(() => listStatementAliasesAction()),
	);

	server.registerTool(
		"save_statement_aliases",
		{
			title: "Gravar apelidos de extrato",
			description:
				'Grava o texto do extrato → nome no app (ex.: "RESTAURANTE E PANIFICADORA REAL ALIMENTOS LTDA" → "Padaria Real"; a transferência da Landor → "Salário Kolivo"). Mantenha o nome amigável no lançamento e grave aqui o texto do banco, em vez de renomear o lançamento com o texto do banco. A chave ignora maiúsculas, espaços repetidos, * e # e números no fim.',
			inputSchema: {
				aliases: z
					.array(
						z.object({
							statementDescription: z
								.string()
								.describe("Texto exatamente como vem no extrato/fatura."),
							targetName: z.string().describe("Nome do lançamento no app."),
							targetCategoryId: idField("categoria").optional(),
						}),
					)
					.min(1)
					.max(100),
			},
		},
		(input) => runAction(() => saveStatementAliasesAction(input)),
	);

	server.registerTool(
		"delete_statement_aliases",
		{
			title: "Remover apelidos de extrato",
			description:
				"Remove apelidos pelo texto do extrato. Os lançamentos não mudam.",
			inputSchema: {
				statementDescriptions: z.array(z.string()).min(1).max(100),
			},
			annotations: { destructiveHint: true },
		},
		(input) => runAction(() => deleteStatementAliasesAction(input)),
	);

	server.registerTool(
		"convert_transaction",
		{
			title: "Converter em parcelado ou recorrente",
			description:
				"Converte um lançamento à vista em série. Parcelado (installmentCount): só compras à vista no cartão de crédito. Recorrente (recurrenceCount meses; vazio = sem fim definido): qualquer lançamento à vista. Lançamentos divididos não podem ser convertidos.",
			inputSchema: {
				id: idField("lançamento"),
				to: z.enum(["installments", "recurring"]),
				installmentCount: z.number().int().min(2).max(60).optional(),
				recurrenceCount: z.number().int().min(2).max(60).optional(),
			},
		},
		(input) => {
			if (input.to === "installments") {
				if (!input.installmentCount) {
					return Promise.resolve(toolError("Informe installmentCount."));
				}
				return runAction(() =>
					convertTransactionToInstallmentAction({
						id: input.id,
						installmentCount: input.installmentCount as number,
					}),
				);
			}
			return runAction(() =>
				convertTransactionToRecurringAction({
					id: input.id,
					recurrenceCount: input.recurrenceCount ?? null,
				}),
			);
		},
	);
}
