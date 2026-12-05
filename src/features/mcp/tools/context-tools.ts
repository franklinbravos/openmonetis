import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { asc, eq } from "drizzle-orm";
import { cards, categories, financialAccounts, payers } from "@/db/schema";
import {
	getMcpFinancialContext,
	getMcpUserId,
	runRead,
	toMoney,
} from "@/features/mcp/lib/tool-helpers";
import {
	PAYMENT_METHODS,
	TRANSACTION_CONDITIONS,
	TRANSACTION_TYPES,
} from "@/features/transactions/lib/constants";
import { getApiIdentitySession } from "@/shared/lib/auth/api-identity";
import {
	DEFAULT_CARD_BRANDS,
	DEFAULT_CARD_STATUS,
} from "@/shared/lib/cards/constants";
import { CATEGORY_TYPES } from "@/shared/lib/categories/constants";
import { db } from "@/shared/lib/db";
import { INVOICE_STATUS_VALUES } from "@/shared/lib/invoices";
import { PAYER_STATUS_OPTIONS } from "@/shared/lib/payers/constants";
import { getTodayInfo, toDateOnlyString } from "@/shared/utils/date";

export const ACCOUNT_TYPES = [
	"Conta Corrente",
	"Conta Poupança",
	"Carteira Digital",
	"Conta Investimento",
	"Dinheiro",
	"Pré-Pago | VR/VA",
	"Outros",
] as const;

export const ACCOUNT_STATUS = ["Ativa", "Inativa"] as const;

export async function loadReferenceData() {
	const { dataOwnerUserId } = await getMcpFinancialContext();

	const [accountRows, cardRows, categoryRows, payerRows] = await Promise.all([
		db.query.financialAccounts.findMany({
			where: eq(financialAccounts.userId, dataOwnerUserId),
			orderBy: asc(financialAccounts.name),
		}),
		db.query.cards.findMany({
			where: eq(cards.userId, dataOwnerUserId),
			orderBy: asc(cards.name),
		}),
		db.query.categories.findMany({
			where: eq(categories.userId, dataOwnerUserId),
			orderBy: asc(categories.sortOrder),
		}),
		db.query.payers.findMany({
			where: eq(payers.userId, dataOwnerUserId),
			orderBy: asc(payers.name),
		}),
	]);

	const categoryNameById = new Map(
		categoryRows.map((row) => [row.id, row.name]),
	);

	return {
		accounts: accountRows.map((row) => ({
			id: row.id,
			name: row.name,
			accountType: row.accountType,
			status: row.status,
			logo: row.logo,
			initialBalance: toMoney(row.initialBalance),
			excludeFromBalance: row.excludeFromBalance,
			note: row.note,
		})),
		cards: cardRows.map((row) => ({
			id: row.id,
			name: row.name,
			brand: row.brand,
			status: row.status,
			closingDay: Number(row.closingDay),
			dueDay: Number(row.dueDay),
			limit: toMoney(row.limit),
			accountId: row.accountId,
			logo: row.logo,
			note: row.note,
		})),
		categories: categoryRows.map((row) => ({
			id: row.id,
			name: row.name,
			type: row.type,
			icon: row.icon,
			parentId: row.parentId,
			parentName: row.parentId
				? (categoryNameById.get(row.parentId) ?? null)
				: null,
		})),
		payers: payerRows.map((row) => ({
			id: row.id,
			name: row.name,
			email: row.email,
			role: row.role,
			status: row.status,
			isAutoSend: row.isAutoSend,
			note: row.note,
		})),
	};
}

export function registerContextTools(server: McpServer) {
	server.registerTool(
		"get_profile",
		{
			title: "Perfil e contexto",
			description:
				"Retorna o usuário conectado, a data de hoje, o período atual (YYYY-MM) e as permissões no ambiente familiar. Chame no início da conversa.",
			annotations: { readOnlyHint: true },
		},
		() =>
			runRead(async () => {
				const session = getApiIdentitySession();
				const context = await getMcpFinancialContext();
				const today = getTodayInfo();
				return {
					user: {
						id: getMcpUserId(),
						name: session?.user.name,
						email: session?.user.email,
					},
					today: toDateOnlyString(today.date),
					currentPeriod: today.period,
					adminPayerId: context.adminPayerId,
					isSharedAccess: context.isSharedAccess,
					canEditFinancial: context.canEditFinancial,
					currency: "BRL",
				};
			}),
	);

	server.registerTool(
		"get_reference_data",
		{
			title: "Dados de referência",
			description:
				"Lista contas, cartões, categorias e pessoas (com IDs) e os valores válidos de cada campo (tipos de lançamento, condições, formas de pagamento, tipos de conta, status etc.). Use para descobrir o ID certo antes de criar ou editar qualquer coisa.",
			annotations: { readOnlyHint: true },
		},
		() =>
			runRead(async () => ({
				...(await loadReferenceData()),
				enums: {
					transactionTypes: TRANSACTION_TYPES,
					transactionConditions: TRANSACTION_CONDITIONS,
					paymentMethods: PAYMENT_METHODS,
					categoryTypes: CATEGORY_TYPES,
					accountTypes: ACCOUNT_TYPES,
					accountStatus: ACCOUNT_STATUS,
					cardBrands: DEFAULT_CARD_BRANDS,
					cardStatus: DEFAULT_CARD_STATUS,
					payerStatus: PAYER_STATUS_OPTIONS,
					invoicePaymentStatus: INVOICE_STATUS_VALUES,
					noteTypes: ["nota", "tarefa"],
				},
			})),
	);
}
