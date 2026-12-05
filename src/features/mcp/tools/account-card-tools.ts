import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { cards, financialAccounts } from "@/db/schema";
import {
	addAccountYieldAction,
	adjustAccountBalanceAction,
	createAccountAction,
	deleteAccountAction,
	transferBetweenAccountsAction,
	updateAccountAction,
} from "@/features/accounts/actions";
import {
	createCardAction,
	deleteCardAction,
	updateCardAction,
} from "@/features/cards/actions";
import { fetchDashboardInvoices } from "@/features/dashboard/invoices/invoices-queries";
import { fetchDashboardAccounts } from "@/features/dashboard/lib/accounts-queries";
import {
	adjustInvoiceAction,
	registerInvoiceAmortizationsAction,
	updateInvoicePaymentStatusAction,
	updatePaymentDateAction,
} from "@/features/invoices/actions";
import { fetchInvoiceData } from "@/features/invoices/queries";
import { resolveLogo, searchLogos } from "@/features/mcp/lib/logo";
import {
	dateField,
	getMcpFinancialContext,
	idField,
	periodField,
	runAction,
	runRead,
	toDateOnly,
	toMoney,
} from "@/features/mcp/lib/tool-helpers";
import {
	ACCOUNT_STATUS,
	ACCOUNT_TYPES,
} from "@/features/mcp/tools/context-tools";
import { DEFAULT_CARD_STATUS } from "@/shared/lib/cards/constants";
import { CARD_IMPORT_PDF_PASSWORD_RULES } from "@/shared/lib/cards/import-pdf-password";
import { db } from "@/shared/lib/db";
import {
	INVOICE_STATUS_VALUES,
	type InvoicePaymentStatus,
} from "@/shared/lib/invoices";
import { getTodayInfo, toDateOnlyString } from "@/shared/utils/date";

const dayField = z.number().int().min(1).max(31);

async function loadOwnedAccount(id: string) {
	const { dataOwnerUserId } = await getMcpFinancialContext();
	return db.query.financialAccounts.findFirst({
		where: and(
			eq(financialAccounts.id, id),
			eq(financialAccounts.userId, dataOwnerUserId),
		),
	});
}

async function loadOwnedCard(id: string) {
	const { dataOwnerUserId } = await getMcpFinancialContext();
	return db.query.cards.findFirst({
		where: and(eq(cards.id, id), eq(cards.userId, dataOwnerUserId)),
	});
}

export function registerAccountCardTools(server: McpServer) {
	// ── Contas ─────────────────────────────────────────────────────────────
	server.registerTool(
		"list_accounts",
		{
			title: "Contas e saldos",
			description:
				"Lista as contas com o saldo atual de cada uma e o saldo total.",
			annotations: { readOnlyHint: true },
		},
		() =>
			runRead(async () => {
				const { userId } = await getMcpFinancialContext();
				return fetchDashboardAccounts(userId);
			}),
	);

	server.registerTool(
		"search_logos",
		{
			title: "Buscar logos",
			description:
				"Procura arquivos de logo de bancos/instituições pelo nome (para contas e cartões). Se não informar logo ao criar, ele é escolhido pelo nome.",
			inputSchema: { query: z.string().trim().min(1) },
			annotations: { readOnlyHint: true },
		},
		({ query }) =>
			runRead(async () => ({ logos: await searchLogos(query, 15) })),
	);

	server.registerTool(
		"create_account",
		{
			title: "Criar conta",
			description:
				"Cria uma conta bancária, carteira ou conta de investimento.",
			inputSchema: {
				name: z.string().trim().min(1),
				accountType: z.enum(ACCOUNT_TYPES).default("Conta Corrente"),
				status: z.enum(ACCOUNT_STATUS).default("Ativa"),
				initialBalance: z
					.number()
					.default(0)
					.describe("Saldo inicial em reais."),
				logo: z
					.string()
					.optional()
					.describe("Arquivo de logo (ver search_logos). Padrão: pelo nome."),
				excludeFromBalance: z.boolean().default(false),
				excludeInitialBalanceFromIncome: z.boolean().default(true),
				note: z.string().max(500).optional(),
			},
		},
		(input) =>
			runAction(async () =>
				createAccountAction({
					...input,
					note: input.note ?? null,
					logo: await resolveLogo(input.logo, input.name),
				}),
			),
	);

	server.registerTool(
		"update_account",
		{
			title: "Editar conta",
			description: "Edita uma conta. Informe só os campos que mudam.",
			inputSchema: {
				id: idField("conta"),
				name: z.string().trim().min(1).optional(),
				accountType: z.enum(ACCOUNT_TYPES).optional(),
				status: z.enum(ACCOUNT_STATUS).optional(),
				initialBalance: z.number().optional(),
				logo: z.string().optional(),
				excludeFromBalance: z.boolean().optional(),
				excludeInitialBalanceFromIncome: z.boolean().optional(),
				note: z.string().max(500).nullable().optional(),
			},
		},
		(input) =>
			runAction(async () => {
				const current = await loadOwnedAccount(input.id);
				if (!current) return { success: false, error: "Conta não encontrada." };
				const name = input.name ?? current.name;
				return updateAccountAction({
					id: input.id,
					name,
					accountType: input.accountType ?? current.accountType,
					status: input.status ?? current.status,
					initialBalance:
						input.initialBalance ?? toMoney(current.initialBalance),
					logo: input.logo ? await resolveLogo(input.logo, name) : current.logo,
					excludeFromBalance:
						input.excludeFromBalance ?? current.excludeFromBalance,
					excludeInitialBalanceFromIncome:
						input.excludeInitialBalanceFromIncome ??
						current.excludeInitialBalanceFromIncome,
					note: input.note === undefined ? current.note : input.note,
				});
			}),
	);

	server.registerTool(
		"delete_account",
		{
			title: "Excluir conta",
			description:
				"Exclui uma conta e TODOS os lançamentos e cartões vinculados. Irreversível — confirme explicitamente com o usuário antes.",
			inputSchema: { id: idField("conta") },
			annotations: { destructiveHint: true },
		},
		({ id }) => runAction(() => deleteAccountAction({ id })),
	);

	server.registerTool(
		"transfer_between_accounts",
		{
			title: "Transferir entre contas",
			description: "Registra uma transferência entre duas contas próprias.",
			inputSchema: {
				fromAccountId: idField("conta de origem"),
				toAccountId: idField("conta de destino"),
				amount: z.number().positive(),
				date: dateField.optional().describe("Padrão: hoje."),
				period: periodField.optional().describe("Padrão: mês da data."),
			},
		},
		(input) =>
			runAction(() => {
				const date =
					input.date ?? (toDateOnlyString(getTodayInfo().date) as string);
				return transferBetweenAccountsAction({
					fromAccountId: input.fromAccountId,
					toAccountId: input.toAccountId,
					amount: input.amount.toFixed(2),
					date,
					period: input.period ?? date.slice(0, 7),
				});
			}),
	);

	server.registerTool(
		"add_account_yield",
		{
			title: "Lançar rendimento",
			description: "Registra rendimento (juros/investimento) em uma conta.",
			inputSchema: {
				accountId: idField("conta"),
				amount: z.number().positive(),
				date: dateField.optional().describe("Padrão: hoje."),
			},
		},
		(input) =>
			runAction(() =>
				addAccountYieldAction({
					accountId: input.accountId,
					amount: input.amount,
					date: input.date ?? (toDateOnlyString(getTodayInfo().date) as string),
				}),
			),
	);

	server.registerTool(
		"adjust_account_balance",
		{
			title: "Ajustar saldo da conta",
			description:
				"Cria um lançamento de ajuste para que o saldo da conta fique igual ao saldo real informado (targetBalance).",
			inputSchema: {
				accountId: idField("conta"),
				targetBalance: z.number().describe("Saldo correto, conforme o banco."),
				period: periodField.optional().describe("Padrão: mês atual."),
				date: dateField.optional(),
			},
		},
		(input) =>
			runAction(async () => {
				const { userId } = await getMcpFinancialContext();
				const snapshot = await fetchDashboardAccounts(userId);
				const account = snapshot.accounts.find(
					(item) => item.id === input.accountId,
				);
				if (!account) return { success: false, error: "Conta não encontrada." };
				return adjustAccountBalanceAction({
					accountId: input.accountId,
					period: input.period ?? getTodayInfo().period,
					currentBalance: account.balance,
					targetBalance: input.targetBalance,
					purchaseDate: input.date,
				});
			}),
	);

	// ── Cartões ────────────────────────────────────────────────────────────
	server.registerTool(
		"create_card",
		{
			title: "Criar cartão",
			description:
				"Cria um cartão de crédito vinculado a uma conta (de onde a fatura é paga).",
			inputSchema: {
				name: z.string().trim().min(1),
				brand: z
					.string()
					.trim()
					.min(1)
					.describe("Bandeira (Visa, Mastercard, Elo...)."),
				accountId: idField("conta de pagamento"),
				closingDay: dayField.describe("Dia de fechamento da fatura."),
				dueDay: dayField.describe("Dia de vencimento da fatura."),
				limit: z.number().min(0).default(0),
				status: z.enum(DEFAULT_CARD_STATUS).default("Ativo"),
				logo: z.string().optional(),
				note: z.string().max(500).optional(),
			},
		},
		(input) =>
			runAction(async () =>
				createCardAction({
					...input,
					closingDay: String(input.closingDay),
					dueDay: String(input.dueDay),
					note: input.note ?? null,
					logo: await resolveLogo(input.logo, input.name),
					importPdfPasswordRule: CARD_IMPORT_PDF_PASSWORD_RULES.none,
				}),
			),
	);

	server.registerTool(
		"update_card",
		{
			title: "Editar cartão",
			description: "Edita um cartão. Informe só os campos que mudam.",
			inputSchema: {
				id: idField("cartão"),
				name: z.string().trim().min(1).optional(),
				brand: z.string().trim().min(1).optional(),
				accountId: idField("conta").optional(),
				closingDay: dayField.optional(),
				dueDay: dayField.optional(),
				limit: z.number().min(0).optional(),
				status: z.enum(DEFAULT_CARD_STATUS).optional(),
				logo: z.string().optional(),
				note: z.string().max(500).nullable().optional(),
			},
		},
		(input) =>
			runAction(async () => {
				const current = await loadOwnedCard(input.id);
				if (!current)
					return { success: false, error: "Cartão não encontrado." };
				const name = input.name ?? current.name;
				return updateCardAction({
					id: input.id,
					name,
					brand: input.brand ?? current.brand ?? "Visa",
					accountId: input.accountId ?? current.accountId,
					closingDay: String(input.closingDay ?? current.closingDay),
					dueDay: String(input.dueDay ?? current.dueDay),
					limit: input.limit ?? toMoney(current.limit),
					status: input.status ?? current.status,
					logo: input.logo
						? await resolveLogo(input.logo, name)
						: (current.logo ?? (await resolveLogo(null, name))),
					note: input.note === undefined ? current.note : input.note,
					importPdfPasswordRule: (current.importPdfPasswordRule ??
						CARD_IMPORT_PDF_PASSWORD_RULES.none) as typeof CARD_IMPORT_PDF_PASSWORD_RULES.none,
				});
			}),
	);

	server.registerTool(
		"delete_card",
		{
			title: "Excluir cartão",
			description:
				"Exclui um cartão e todos os lançamentos e faturas dele. Irreversível — confirme explicitamente antes.",
			inputSchema: { id: idField("cartão") },
			annotations: { destructiveHint: true },
		},
		({ id }) => runAction(() => deleteCardAction({ id })),
	);

	// ── Faturas ────────────────────────────────────────────────────────────
	server.registerTool(
		"list_invoices",
		{
			title: "Faturas do mês",
			description:
				"Lista as faturas de todos os cartões em um período: total, status de pagamento, vencimento e divisão por pessoa.",
			inputSchema: {
				period: periodField.optional().describe("Padrão: mês atual."),
			},
			annotations: { readOnlyHint: true },
		},
		({ period }) =>
			runRead(async () => {
				const { userId } = await getMcpFinancialContext();
				const snapshot = await fetchDashboardInvoices(
					userId,
					period ?? getTodayInfo().period,
				);
				// Totais vêm com sinal (despesa negativa); a tela mostra o módulo.
				return {
					totalPending: Math.abs(toMoney(snapshot.totalPending)),
					invoices: snapshot.invoices.map((invoice) => ({
						...invoice,
						totalAmount: Math.abs(toMoney(invoice.totalAmount)),
					})),
					paymentAccountOptions: snapshot.paymentAccountOptions,
				};
			}),
	);

	server.registerTool(
		"get_invoice",
		{
			title: "Detalhar fatura",
			description:
				"Total, status e data de pagamento da fatura de um cartão em um período. Para os itens, use list_transactions com cardId.",
			inputSchema: { cardId: idField("cartão"), period: periodField },
			annotations: { readOnlyHint: true },
		},
		({ cardId, period }) =>
			runRead(async () => {
				const { userId } = await getMcpFinancialContext();
				const data = await fetchInvoiceData(userId, cardId, period);
				return {
					cardId,
					period,
					// O total vem com sinal (despesa negativa); a tela mostra o módulo.
					totalAmount: Math.abs(toMoney(data.totalAmount)),
					status: data.invoiceStatus,
					paymentDate: toDateOnly(data.paymentDate),
				};
			}),
	);

	server.registerTool(
		"set_invoice_payment_status",
		{
			title: "Pagar/reabrir fatura",
			description:
				"Marca a fatura como paga (gera o lançamento de pagamento na conta) ou pendente. Para pagamento parcial use register_invoice_payments.",
			inputSchema: {
				cardId: idField("cartão"),
				period: periodField,
				status: z.enum(
					INVOICE_STATUS_VALUES as [
						InvoicePaymentStatus,
						...InvoicePaymentStatus[],
					],
				),
				paymentDate: dateField.optional(),
				paymentAccountId: idField("conta")
					.optional()
					.describe("Padrão: conta vinculada ao cartão."),
			},
		},
		(input) =>
			runAction(() =>
				updateInvoicePaymentStatusAction({
					...input,
					paymentAccountId: input.paymentAccountId ?? null,
				}),
			),
	);

	server.registerTool(
		"update_invoice_payment_date",
		{
			title: "Alterar data de pagamento da fatura",
			description: "Altera a data de pagamento de uma fatura já paga.",
			inputSchema: {
				cardId: idField("cartão"),
				period: periodField,
				paymentDate: dateField,
			},
		},
		(input) => runAction(() => updatePaymentDateAction(input)),
	);

	server.registerTool(
		"adjust_invoice_total",
		{
			title: "Ajustar total da fatura",
			description:
				"Cria um lançamento de ajuste para que o total da fatura bata com o valor do banco (targetAmount).",
			inputSchema: {
				cardId: idField("cartão"),
				period: periodField,
				targetAmount: z.number().min(0),
			},
		},
		(input) =>
			runAction(async () => {
				const { userId } = await getMcpFinancialContext();
				const data = await fetchInvoiceData(userId, input.cardId, input.period);
				return adjustInvoiceAction({
					...input,
					currentTotal: toMoney(data.totalAmount),
				});
			}),
	);

	server.registerTool(
		"register_invoice_payments",
		{
			title: "Registrar pagamentos parciais",
			description:
				"Registra um ou mais pagamentos (amortizações) de uma fatura.",
			inputSchema: {
				cardId: idField("cartão"),
				period: periodField,
				accountId: idField("conta").optional(),
				payments: z
					.array(z.object({ date: dateField, amount: z.number().positive() }))
					.min(1),
			},
		},
		(input) =>
			runAction(() =>
				registerInvoiceAmortizationsAction({
					...input,
					accountId: input.accountId ?? null,
				}),
			),
	);
}
