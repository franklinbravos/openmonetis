import type { SQL } from "drizzle-orm";
import { eq, gte, inArray, isNull, lte, or, sql } from "drizzle-orm";
import {
	type cards,
	type categories,
	type financialAccounts,
	type payers,
	transactionAttachments,
	transactions,
} from "@/db/schema";
import type { SelectOption } from "@/features/transactions/components/types";
import {
	AMOUNT_MAX_PARAM,
	AMOUNT_MIN_PARAM,
	DATE_END_PARAM,
	DATE_START_PARAM,
	PAYMENT_METHODS,
	SETTLED_FILTER_VALUES,
	TRANSACTION_CONDITIONS,
	TRANSACTION_TYPES,
} from "@/features/transactions/lib/constants";
import { resolveTransactionDueDate } from "@/features/transactions/lib/form-helpers";
import type { TransactionsViewMode } from "@/features/transactions/lib/view-mode";
import { DEFAULT_TRANSACTIONS_VIEW_MODE } from "@/features/transactions/lib/view-mode";
import {
	ACCOUNT_AUTO_INVOICE_NOTE_PREFIX,
	INITIAL_BALANCE_CONDITION,
	INITIAL_BALANCE_NOTE,
	INITIAL_BALANCE_PAYMENT_METHOD,
	INITIAL_BALANCE_TRANSACTION_TYPE,
} from "@/shared/lib/accounts/constants";
import {
	buildCategoryTree,
	flattenCategoryTree,
	getCategoryAncestorPathLabel,
	getCategoryPathLabel,
} from "@/shared/lib/categories/tree";
import { db } from "@/shared/lib/db";
import {
	type InvoicePaymentCardSnapshot,
	resolveInvoicePaymentTransactionMeta,
} from "@/shared/lib/invoices/invoice-payment-transaction";
import {
	PAYER_ROLE_ADMIN,
	PAYER_ROLE_THIRD_PARTY,
} from "@/shared/lib/payers/constants";
import { getFinancialDataOwnerId } from "@/shared/lib/payers/financial-context";
import { callRpc } from "@/shared/lib/supabase/rpc";
import { fetchTransactionIdsByTagIds } from "@/shared/lib/tags/queries";
import { TAG_FILTER_PARAM, type TagChip } from "@/shared/lib/tags/types";
import { parseLocalDateString, toDateOnlyString } from "@/shared/utils/date";
import { getPeriodPurchaseDateBounds } from "@/shared/utils/period";
import { slugify } from "@/shared/utils/string";

type PayerRow = typeof payers.$inferSelect;
type AccountRow = typeof financialAccounts.$inferSelect;
type CardRow = typeof cards.$inferSelect;
type CategoryRow = typeof categories.$inferSelect;

export type ResolvedSearchParams =
	| Record<string, string | string[] | undefined>
	| undefined;

const TRANSACTIONS_DEFAULT_PAGE_SIZE = 30;
const TRANSACTIONS_PAGE_SIZE_OPTIONS = [5, 10, 20, 30, 40, 50, 100];

export type TransactionSearchFilters = {
	transactionFilter: string | null;
	conditionFilters: string[];
	paymentFilters: string[];
	payerFilters: string[];
	categoryFilters: string[];
	accountCardFilters: string[];
	/** IDs de tag (qualquer uma delas). */
	tagFilters: string[];
	searchFilter: string | null;
	settledFilter: string | null;
	attachmentFilter: string | null;
	dividedFilter: string | null;
	amountMinFilter: number | null;
	amountMaxFilter: number | null;
	dateStartFilter: string | null;
	dateEndFilter: string | null;
};

type BaseSluggedOption = {
	id: string;
	label: string;
	slug: string;
};

type PayerSluggedOption = BaseSluggedOption & {
	role: string | null;
	avatarUrl: string | null;
};

type CategorySluggedOption = BaseSluggedOption & {
	type: string | null;
	icon: string | null;
	parentId: string | null;
	categoryPath?: string;
	categoryDepth?: number;
};

type AccountSluggedOption = BaseSluggedOption & {
	kind: "conta";
	logo: string | null;
	accountType: string | null;
};

type CardSluggedOption = BaseSluggedOption & {
	kind: "cartao";
	logo: string | null;
	closingDay: string | null;
	dueDay: string | null;
};

export type SluggedFilters = {
	payerFiltersRaw: PayerSluggedOption[];
	categoryFiltersRaw: CategorySluggedOption[];
	accountFiltersRaw: AccountSluggedOption[];
	cardFiltersRaw: CardSluggedOption[];
};

export type SlugMaps = {
	payer: Map<string, string>;
	category: Map<string, string>;
	financialAccount: Map<string, string>;
	card: Map<string, string>;
};

type FilterOption = {
	slug: string;
	label: string;
	icon?: string | null;
	avatarUrl?: string | null;
	type?: string | null;
};

type AccountCardFilterOption = FilterOption & {
	kind: "conta" | "cartao";
};

type TransactionOptionSets = {
	payerOptions: SelectOption[];
	splitPayerOptions: SelectOption[];
	defaultPayerId: string | null;
	accountOptions: SelectOption[];
	cardOptions: SelectOption[];
	categoryOptions: SelectOption[];
	payerFilterOptions: FilterOption[];
	categoryFilterOptions: FilterOption[];
	accountCardFilterOptions: AccountCardFilterOption[];
};

export const getSingleParam = (
	params: ResolvedSearchParams,
	key: string,
): string | null => {
	const value = params?.[key];
	if (!value) {
		return null;
	}
	return Array.isArray(value) ? (value[0] ?? null) : value;
};

const getMultiParam = (params: ResolvedSearchParams, key: string): string[] => {
	const value = params?.[key];
	if (!value) {
		return [];
	}
	const list = Array.isArray(value) ? value : [value];
	return list.filter((item): item is string => Boolean(item));
};

export const parsePositiveAmount = (value: string | null): number | null => {
	if (!value) return null;
	const normalized = Number.parseFloat(value.replace(",", "."));
	if (!Number.isFinite(normalized) || normalized < 0) return null;
	return Math.round(normalized * 100) / 100;
};

export const parseDateFilterParam = (value: string | null): string | null => {
	if (!value) return null;
	const normalized = value.trim();
	if (!/^\d{4}-\d{2}-\d{2}$/.test(normalized)) return null;
	const parsed = parseLocalDateString(normalized);
	return Number.isNaN(parsed.getTime()) ? null : normalized;
};

export const extractTransactionSearchFilters = (
	params: ResolvedSearchParams,
): TransactionSearchFilters => ({
	transactionFilter: getSingleParam(params, "type"),
	conditionFilters: getMultiParam(params, "condition"),
	paymentFilters: getMultiParam(params, "payment"),
	payerFilters: getMultiParam(params, "payer"),
	categoryFilters: getMultiParam(params, "category"),
	accountCardFilters: getMultiParam(params, "accountCard"),
	tagFilters: getMultiParam(params, TAG_FILTER_PARAM).filter((value) =>
		/^[0-9a-f-]{36}$/i.test(value),
	),
	searchFilter: getSingleParam(params, "q"),
	settledFilter: getSingleParam(params, "settled"),
	attachmentFilter: getSingleParam(params, "hasAttachment"),
	dividedFilter: getSingleParam(params, "isDivided"),
	amountMinFilter: parsePositiveAmount(
		getSingleParam(params, AMOUNT_MIN_PARAM),
	),
	amountMaxFilter: parsePositiveAmount(
		getSingleParam(params, AMOUNT_MAX_PARAM),
	),
	dateStartFilter: parseDateFilterParam(
		getSingleParam(params, DATE_START_PARAM),
	),
	dateEndFilter: parseDateFilterParam(getSingleParam(params, DATE_END_PARAM)),
});

export const resolveTransactionPagination = (
	params: ResolvedSearchParams,
): {
	page: number;
	pageSize: number;
} => {
	const pageParam = Number.parseInt(getSingleParam(params, "page") ?? "", 10);
	const pageSizeParam = Number.parseInt(
		getSingleParam(params, "pageSize") ?? "",
		10,
	);

	const page = Number.isFinite(pageParam) && pageParam > 0 ? pageParam : 1;
	const pageSize = TRANSACTIONS_PAGE_SIZE_OPTIONS.includes(pageSizeParam)
		? pageSizeParam
		: TRANSACTIONS_DEFAULT_PAGE_SIZE;

	return { page, pageSize };
};

const normalizeLabel = (value: string | null | undefined) =>
	value?.trim().length ? value.trim() : "Sem descrição";

const typeSlugToValue = Object.fromEntries(
	TRANSACTION_TYPES.map((t) => [slugify(t), t]),
) as Record<string, (typeof TRANSACTION_TYPES)[number]>;

const conditionSlugToValue = Object.fromEntries(
	TRANSACTION_CONDITIONS.map((c) => [slugify(c), c]),
) as Record<string, (typeof TRANSACTION_CONDITIONS)[number]>;

const paymentSlugToValue = Object.fromEntries(
	PAYMENT_METHODS.map((m) => [slugify(m), m]),
) as Record<string, (typeof PAYMENT_METHODS)[number]>;

const createSlugGenerator = () => {
	const seen = new Map<string, number>();
	return (label: string) => {
		const base = slugify(label);
		const count = seen.get(base) ?? 0;
		seen.set(base, count + 1);
		if (count === 0) {
			return base;
		}
		return `${base}-${count + 1}`;
	};
};

const toOption = (
	value: string,
	label: string | null | undefined,
	role?: string | null,
	group?: string | null,
	slug?: string | null,
	avatarUrl?: string | null,
	logo?: string | null,
	icon?: string | null,
	accountType?: string | null,
	closingDay?: string | null,
	dueDay?: string | null,
): SelectOption => ({
	value,
	label: normalizeLabel(label),
	role: role ?? null,
	group: group ?? null,
	slug: slug ?? null,
	avatarUrl: avatarUrl ?? null,
	logo: logo ?? null,
	icon: icon ?? null,
	accountType: accountType ?? null,
	closingDay: closingDay ?? null,
	dueDay: dueDay ?? null,
});

export const buildSluggedFilters = ({
	payerRows,
	categoryRows,
	accountRows,
	cardRows,
}: {
	payerRows: PayerRow[];
	categoryRows: CategoryRow[];
	accountRows: AccountRow[];
	cardRows: CardRow[];
}): SluggedFilters => {
	const payerSlugger = createSlugGenerator();
	const categorySlugger = createSlugGenerator();
	const accountCardSlugger = createSlugGenerator();

	const payerFiltersRaw = payerRows.map((payer) => {
		const label = normalizeLabel(payer.name);
		return {
			id: payer.id,
			label,
			slug: payerSlugger(label),
			role: payer.role ?? null,
			avatarUrl: payer.avatarUrl ?? null,
		};
	});

	const categoryFiltersRaw = categoryRows.map((category) => {
		const label = normalizeLabel(category.name);
		return {
			id: category.id,
			label,
			slug: categorySlugger(label),
			type: category.type ?? null,
			icon: category.icon ?? null,
			parentId: category.parentId ?? null,
		};
	});

	const accountFiltersRaw = accountRows.map((account) => {
		const label = normalizeLabel(account.name);
		return {
			id: account.id,
			label,
			slug: accountCardSlugger(label),
			kind: "conta" as const,
			logo: account.logo ?? null,
			accountType: account.accountType ?? null,
		};
	});

	const cardFiltersRaw = cardRows.map((card) => {
		const label = normalizeLabel(card.name);
		return {
			id: card.id,
			label,
			slug: accountCardSlugger(label),
			kind: "cartao" as const,
			logo: card.logo ?? null,
			closingDay: card.closingDay ?? null,
			dueDay: card.dueDay ?? null,
		};
	});

	return {
		payerFiltersRaw,
		categoryFiltersRaw,
		accountFiltersRaw,
		cardFiltersRaw,
	};
};

export const buildSlugMaps = ({
	payerFiltersRaw,
	categoryFiltersRaw,
	accountFiltersRaw,
	cardFiltersRaw,
}: SluggedFilters): SlugMaps => ({
	payer: new Map(payerFiltersRaw.map(({ slug, id }) => [slug, id])),
	category: new Map(categoryFiltersRaw.map(({ slug, id }) => [slug, id])),
	financialAccount: new Map(
		accountFiltersRaw.map(({ slug, id }) => [slug, id]),
	),
	card: new Map(cardFiltersRaw.map(({ slug, id }) => [slug, id])),
});

const isValidTransaction = (
	value: string | null,
): value is (typeof TRANSACTION_TYPES)[number] =>
	!!value && (TRANSACTION_TYPES as readonly string[]).includes(value ?? "");

const isValidCondition = (
	value: string | null,
): value is (typeof TRANSACTION_CONDITIONS)[number] =>
	!!value &&
	(TRANSACTION_CONDITIONS as readonly string[]).includes(value ?? "");

const isValidPaymentMethod = (
	value: string | null,
): value is (typeof PAYMENT_METHODS)[number] =>
	!!value && (PAYMENT_METHODS as readonly string[]).includes(value ?? "");

export const buildSearchPattern = (value: string | null) =>
	value ? `%${value.trim().replace(/\s+/g, "%")}%` : null;

/**
 * Busca lançamentos por termo via RPC nativa no Supabase.
 * Retorna os IDs que casam nome/anotação/forma/condição (ILIKE no Postgres),
 * para combinar com os demais filtros dinâmicos via `inArray`.
 */
/**
 * Ids de lançamento que têm pelo menos um anexo.
 *
 * A tabela de vínculo não guarda `user_id`, então a consulta traz todos os
 * vínculos e o escopo por usuário fica com as demais condições do where — que
 * sempre incluem `userId`. A tabela tem uma linha por anexo vinculado.
 */
async function fetchTransactionIdsWithAttachment(): Promise<string[]> {
	const rows = await db
		.select({ transactionId: transactionAttachments.transactionId })
		.from(transactionAttachments);

	return [...new Set(rows.map((row) => row.transactionId))];
}

export async function fetchSearchTransactionIds(
	userId: string,
	term: string,
): Promise<string[]> {
	const pattern = buildSearchPattern(term);
	if (!pattern) return [];

	const dataOwnerUserId = await getFinancialDataOwnerId(userId);
	const rows = await callRpc<{ id: string }>("get_search_transaction_ids", {
		p_user_id: dataOwnerUserId,
		p_term: pattern,
	});
	return rows.map((row) => row.id);
}

export const buildTransactionWhere = async ({
	userId,
	period,
	filters,
	slugMaps,
	cardId,
	accountId,
	payerId,
	hideAnticipatedInstallments = false,
	viewMode = DEFAULT_TRANSACTIONS_VIEW_MODE,
}: {
	userId: string;
	period: string;
	filters: TransactionSearchFilters;
	slugMaps: SlugMaps;
	cardId?: string;
	accountId?: string;
	payerId?: string;
	hideAnticipatedInstallments?: boolean;
	viewMode?: TransactionsViewMode;
}): Promise<SQL[]> => {
	const dataOwnerUserId = await getFinancialDataOwnerId(userId);
	const where: SQL[] = [eq(transactions.userId, dataOwnerUserId)];

	const isGeneralList = !cardId && !accountId && !payerId;
	const usePurchaseDateMonthFilter =
		isGeneralList && viewMode === "competencia";
	const useAccountStatementDateFilter = Boolean(accountId);

	if (usePurchaseDateMonthFilter) {
		const { start, end } = getPeriodPurchaseDateBounds(period);
		where.push(
			gte(transactions.purchaseDate, parseLocalDateString(start)),
			lte(transactions.purchaseDate, parseLocalDateString(end)),
		);
	} else if (useAccountStatementDateFilter) {
		// Extrato lista só quitados: data_compra já é a data de pagamento (Pix, débito,
		// transferência e boleto quitado). Evita or(and(...)) que o bridge achata mal.
		const { start, end } = getPeriodPurchaseDateBounds(period);
		where.push(
			gte(transactions.purchaseDate, parseLocalDateString(start)),
			lte(transactions.purchaseDate, parseLocalDateString(end)),
		);
	} else {
		where.push(eq(transactions.period, period));
	}

	if (filters.dateStartFilter) {
		where.push(
			gte(
				transactions.purchaseDate,
				parseLocalDateString(filters.dateStartFilter),
			),
		);
	}

	if (filters.dateEndFilter) {
		where.push(
			lte(
				transactions.purchaseDate,
				parseLocalDateString(filters.dateEndFilter),
			),
		);
	}

	if (payerId) {
		where.push(eq(transactions.payerId, payerId));
	}

	if (hideAnticipatedInstallments) {
		where.push(
			or(
				isNull(transactions.isAnticipated),
				eq(transactions.isAnticipated, false),
			) as SQL,
		);
	}

	if (cardId) {
		where.push(eq(transactions.cardId, cardId));
	}

	if (accountId) {
		where.push(eq(transactions.accountId, accountId));
	}

	const typeValue = typeSlugToValue[filters.transactionFilter ?? ""] ?? null;
	if (isValidTransaction(typeValue)) {
		where.push(eq(transactions.transactionType, typeValue));
	}

	const conditionValues = filters.conditionFilters
		.map((slug) => conditionSlugToValue[slug] ?? null)
		.filter(isValidCondition);
	if (conditionValues.length > 0) {
		where.push(inArray(transactions.condition, conditionValues));
	}

	const paymentValues = filters.paymentFilters
		.map((slug) => paymentSlugToValue[slug] ?? null)
		.filter(isValidPaymentMethod);
	if (paymentValues.length > 0) {
		where.push(inArray(transactions.paymentMethod, paymentValues));
	}

	if (!payerId && filters.payerFilters.length > 0) {
		const ids = filters.payerFilters
			.map((slug) => slugMaps.payer.get(slug))
			.filter((id): id is string => Boolean(id));
		if (ids.length > 0) {
			where.push(inArray(transactions.payerId, ids));
		}
	}

	if (filters.categoryFilters.length > 0) {
		const ids = filters.categoryFilters
			.map((slug) => slugMaps.category.get(slug))
			.filter((id): id is string => Boolean(id));
		if (ids.length > 0) {
			where.push(inArray(transactions.categoryId, ids));
		}
	}

	if (filters.accountCardFilters.length > 0) {
		const accountIds: string[] = [];
		const cardIds: string[] = [];
		for (const slug of filters.accountCardFilters) {
			const accountId = slugMaps.financialAccount.get(slug);
			if (accountId) {
				accountIds.push(accountId);
				continue;
			}
			const cardId = slugMaps.card.get(slug);
			if (cardId) {
				cardIds.push(cardId);
			}
		}
		if (accountIds.length > 0 && cardIds.length > 0) {
			where.push(
				or(
					inArray(transactions.accountId, accountIds),
					inArray(transactions.cardId, cardIds),
				) as SQL,
			);
		} else if (accountIds.length > 0) {
			where.push(inArray(transactions.accountId, accountIds));
		} else if (cardIds.length > 0) {
			where.push(inArray(transactions.cardId, cardIds));
		}
	}

	if (filters.settledFilter === SETTLED_FILTER_VALUES.PAID) {
		where.push(eq(transactions.isSettled, true));
	} else if (filters.settledFilter === SETTLED_FILTER_VALUES.UNPAID) {
		where.push(eq(transactions.isSettled, false));
	}

	if (filters.attachmentFilter === "true") {
		// PostgREST não expressa EXISTS. Vira interseção por id, como já é feito
		// no filtro de busca; o escopo por usuário vem das outras condições.
		const attachmentIds = await fetchTransactionIdsWithAttachment();
		if (attachmentIds.length === 0) {
			where.push(sql`false`);
		} else {
			where.push(inArray(transactions.id, attachmentIds));
		}
	}

	if (filters.dividedFilter === "true") {
		where.push(eq(transactions.isDivided, true));
	}

	// Despesa é gravada negativa, então o filtro é sobre o módulo. Sem `abs()`
	// — que a ponte não traduz — o mesmo se expressa comparando os dois sinais.
	if (filters.amountMinFilter !== null) {
		const min = filters.amountMinFilter.toFixed(2);
		const absMin = or(
			gte(transactions.amount, min),
			lte(transactions.amount, `-${min}`),
		);
		if (absMin) where.push(absMin);
	}

	if (filters.amountMaxFilter !== null) {
		const max = filters.amountMaxFilter.toFixed(2);
		where.push(lte(transactions.amount, max));
		where.push(gte(transactions.amount, `-${max}`));
	}

	const searchTerm = filters.searchFilter?.trim();
	if (searchTerm) {
		// Busca nativa no Postgres via RPC: evita o emulador de or(ilike) do bridge.
		const searchIds = await fetchSearchTransactionIds(userId, searchTerm);
		if (searchIds.length === 0) {
			// PostgREST rejeita `in.()` vazio; expressa "nenhum resultado" de forma segura.
			where.push(sql`false`);
		} else {
			where.push(inArray(transactions.id, searchIds));
		}
	}

	if (filters.tagFilters.length > 0) {
		const taggedIds = await fetchTransactionIdsByTagIds(
			dataOwnerUserId,
			filters.tagFilters,
		);
		if (taggedIds.length === 0) {
			where.push(sql`false`);
		} else {
			where.push(inArray(transactions.id, taggedIds));
		}
	}

	return where;
};

type TransactionRowWithRelations = Partial<typeof transactions.$inferSelect> & {
	payer?: PayerRow | null;
	financialAccount?: AccountRow | null;
	card?: CardRow | null;
	category?: CategoryRow | null;
	hasAttachments?: boolean;
	tags?: TagChip[];
	transferFromAccountId?: string | null;
	transferFromAccountName?: string | null;
	transferFromAccountLogo?: string | null;
	transferToAccountId?: string | null;
	transferToAccountName?: string | null;
	transferToAccountLogo?: string | null;
};

export const mapTransactionsData = (
	rows: TransactionRowWithRelations[],
	categoryRows?: CategoryRow[],
	cardRows?: CardRow[],
) => {
	const categoriesById = categoryRows
		? new Map(
				categoryRows.map((category) => [
					category.id,
					{ name: category.name, parentId: category.parentId },
				]),
			)
		: null;

	const cardsById = cardRows
		? new Map<string, InvoicePaymentCardSnapshot>(
				cardRows.map((card) => [
					card.id,
					{
						id: card.id,
						name: card.name ?? "",
						logo: card.logo,
						brand: card.brand,
					},
				]),
			)
		: undefined;

	return rows.map((item) => {
		const categoryId = item.categoryId ?? null;
		const invoiceMeta = resolveInvoicePaymentTransactionMeta(
			item.note,
			cardsById,
		);

		return {
			id: item.id ?? "",
			userId: item.userId ?? "",
			name: item.name ?? "",
			purchaseDate: toDateOnlyString(item.purchaseDate) ?? "",
			period: item.period ?? "",
			transactionType: item.transactionType ?? "",
			amount: Number(item.amount ?? 0),
			condition: item.condition ?? "",
			paymentMethod: item.paymentMethod ?? "",
			payerId: item.payerId ?? null,
			pagadorName: item.payer?.name ?? null,
			pagadorAvatar: item.payer?.avatarUrl ?? null,
			pagadorRole: item.payer?.role ?? null,
			accountId: item.accountId ?? null,
			contaName: item.financialAccount?.name ?? null,
			contaLogo: item.financialAccount?.logo ?? null,
			cardId: item.cardId ?? null,
			cartaoName: item.card?.name ?? null,
			cartaoLogo: item.card?.logo ?? null,
			categoryId,
			categoriaName: item.category?.name ?? null,
			categoriaParentName:
				categoryId && categoriesById
					? getCategoryAncestorPathLabel(categoryId, categoriesById)
					: null,
			categoriaType: item.category?.type ?? null,
			categoriaIcon: item.category?.icon ?? null,
			installmentCount: item.installmentCount ?? null,
			recurrenceCount: item.recurrenceCount ?? null,
			currentInstallment: item.currentInstallment ?? null,
			dueDate: resolveTransactionDueDate({
				dueDate: item.dueDate,
				paymentMethod: item.paymentMethod ?? "",
				isSettled: item.isSettled,
				purchaseDate: item.purchaseDate,
				boletoPaymentDate: item.boletoPaymentDate,
			}),
			boletoPaymentDate: item.boletoPaymentDate
				? item.boletoPaymentDate.toISOString().slice(0, 10)
				: null,
			note: item.note ?? null,
			isSettled: item.isSettled ?? null,
			isDivided: item.isDivided ?? false,
			isAnticipated: item.isAnticipated ?? false,
			anticipationId: item.anticipationId ?? null,
			seriesId: item.seriesId ?? null,
			splitGroupId: item.splitGroupId ?? null,
			transferFromAccountId: item.transferFromAccountId ?? null,
			transferFromAccountName: item.transferFromAccountName ?? null,
			transferFromAccountLogo: item.transferFromAccountLogo ?? null,
			transferToAccountId: item.transferToAccountId ?? null,
			transferToAccountName: item.transferToAccountName ?? null,
			transferToAccountLogo: item.transferToAccountLogo ?? null,
			hasAttachments: item.hasAttachments ?? false,
			tags: item.tags ?? [],
			readonly:
				Boolean(item.note?.startsWith(ACCOUNT_AUTO_INVOICE_NOTE_PREFIX)) ||
				(item.note === INITIAL_BALANCE_NOTE &&
					item.transactionType === INITIAL_BALANCE_TRANSACTION_TYPE &&
					item.condition === INITIAL_BALANCE_CONDITION &&
					item.paymentMethod === INITIAL_BALANCE_PAYMENT_METHOD),
			invoicePaymentCardId: invoiceMeta?.cardId ?? null,
			invoicePaymentPeriod: invoiceMeta?.period ?? null,
			invoicePaymentCardName: invoiceMeta?.cardName ?? null,
			invoicePaymentCardLogo: invoiceMeta?.cardLogo ?? null,
			invoicePaymentCardBrand: invoiceMeta?.cardBrand ?? null,
			invoicePaymentIsAmortization: invoiceMeta?.isAmortization ?? false,
		};
	});
};

const sortByLabel = <T extends { label: string }>(items: T[]) =>
	items.sort((a, b) =>
		a.label.localeCompare(b.label, "pt-BR", { sensitivity: "base" }),
	);

const buildOrderedCategoryOptions = (
	categoryFiltersRaw: CategorySluggedOption[],
) => {
	const categoriesById = new Map(
		categoryFiltersRaw.map((category) => [
			category.id,
			{ name: category.label, parentId: category.parentId },
		]),
	);

	const categoriesByType = categoryFiltersRaw.reduce<
		Record<string, CategorySluggedOption[]>
	>((groups, category) => {
		const type = category.type ?? "outros";
		if (!groups[type]) {
			groups[type] = [];
		}
		groups[type].push(category);
		return groups;
	}, {});

	const orderedCategories: CategorySluggedOption[] = [];

	for (const typeCategories of Object.values(categoriesByType)) {
		const flattened = flattenCategoryTree(
			buildCategoryTree(
				typeCategories.map((category) => ({
					id: category.id,
					name: category.label,
					parentId: category.parentId,
					type: category.type ?? undefined,
				})),
			),
		);

		for (const category of flattened) {
			const source = typeCategories.find((item) => item.id === category.id);
			if (!source) {
				continue;
			}

			orderedCategories.push({
				...source,
				label: category.name,
				categoryPath: getCategoryPathLabel(category.id, categoriesById),
				categoryDepth: category.depth,
			});
		}
	}

	return orderedCategories;
};

export const buildOptionSets = ({
	payerFiltersRaw,
	categoryFiltersRaw,
	accountFiltersRaw,
	cardFiltersRaw,
	payerRows,
	limitCartaoId,
	limitContaId,
}: SluggedFilters & {
	payerRows: PayerRow[];
	limitCartaoId?: string;
	limitContaId?: string;
}): TransactionOptionSets => {
	const payerOptions = sortByLabel(
		payerFiltersRaw.map(({ id, label, role, slug, avatarUrl }) =>
			toOption(id, label, role, undefined, slug, avatarUrl),
		),
	);

	const payerFilterOptions = sortByLabel(
		payerFiltersRaw.map(({ slug, label, avatarUrl }) => ({
			slug,
			label,
			avatarUrl,
		})),
	);

	const defaultPayerId =
		payerRows.find((payer) => payer.role === PAYER_ROLE_ADMIN)?.id ?? null;

	const splitPayerOptions = payerOptions.filter(
		(option) => option.role === PAYER_ROLE_THIRD_PARTY,
	);

	const contaOptionsSource = accountFiltersRaw;

	const accountOptions = sortByLabel(
		contaOptionsSource.map(({ id, label, slug, logo, accountType }) =>
			toOption(
				id,
				label,
				undefined,
				undefined,
				slug,
				undefined,
				logo,
				undefined,
				accountType,
			),
		),
	);

	const cartaoOptionsSource = limitCartaoId
		? cardFiltersRaw.filter((cartao) => cartao.id === limitCartaoId)
		: cardFiltersRaw;

	const cardOptions = sortByLabel(
		cartaoOptionsSource.map(({ id, label, slug, logo, closingDay, dueDay }) =>
			toOption(
				id,
				label,
				undefined,
				undefined,
				slug,
				undefined,
				logo,
				undefined,
				undefined,
				closingDay,
				dueDay,
			),
		),
	);

	const orderedCategoryFilters =
		buildOrderedCategoryOptions(categoryFiltersRaw);

	const categoryOptions = orderedCategoryFilters.map(
		({
			id,
			label,
			type,
			slug,
			icon,
			parentId,
			categoryPath,
			categoryDepth,
		}) => ({
			...toOption(id, label, undefined, type, slug, undefined, undefined, icon),
			parentId,
			categoryPath: categoryPath ?? label,
			categoryDepth,
		}),
	);

	const categoryFilterOptions = orderedCategoryFilters.map(
		({ slug, label, type, icon, categoryPath, categoryDepth }) => ({
			slug,
			label: categoryPath ?? label,
			type,
			icon,
			categoryDepth,
		}),
	);

	const accountCardFilterOptions = sortByLabel(
		[...accountFiltersRaw, ...cardFiltersRaw]
			.filter(
				(option) =>
					(limitCartaoId && option.kind === "cartao"
						? option.id === limitCartaoId
						: true) &&
					(limitContaId && option.kind === "conta"
						? option.id === limitContaId
						: true),
			)
			.map(({ slug, label, kind, logo }) => ({ slug, label, kind, logo })),
	);

	return {
		payerOptions,
		splitPayerOptions,
		defaultPayerId,
		accountOptions,
		cardOptions,
		categoryOptions,
		payerFilterOptions,
		categoryFilterOptions,
		accountCardFilterOptions,
	};
};
