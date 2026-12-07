import { and, eq, inArray } from "drizzle-orm";
import {
	cards,
	categories,
	financialAccounts,
	tags,
	transactions,
	transactionTags,
} from "@/db/schema";
import { db } from "@/shared/lib/db";
import { getFinancialDataOwnerId } from "@/shared/lib/payers/financial-context";
import { chunkTagIds } from "@/shared/lib/tags/queries";
import { toDateOnlyString } from "@/shared/utils/date";

export type TagTotals = {
	count: number;
	/** Soma das despesas, positiva. */
	expenses: number;
	/** Soma das receitas. */
	income: number;
	firstDate: string | null;
	lastDate: string | null;
};

export type TagOverviewItem = TagTotals & {
	id: string;
	name: string;
	color: string | null;
	note: string | null;
	archived: boolean;
};

export type TagTransactionView = {
	id: string;
	name: string;
	purchaseDate: string;
	period: string;
	transactionType: string;
	amount: number;
	categoryId: string | null;
	categoryName: string | null;
	accountName: string | null;
	cardName: string | null;
	isSettled: boolean | null;
	paymentMethod: string;
};

export type TagBreakdownRow = {
	key: string;
	label: string;
	total: number;
	count: number;
};

export type TagDetail = {
	tag: TagOverviewItem;
	transactions: TagTransactionView[];
	byCategory: TagBreakdownRow[];
	byMonth: TagBreakdownRow[];
};

type TxRow = {
	id: string;
	name: string;
	purchaseDate: Date | string | null;
	period: string | null;
	transactionType: string | null;
	amount: string | number | null;
	categoryId: string | null;
	accountId: string | null;
	cardId: string | null;
	isSettled: boolean | null;
	paymentMethod: string | null;
};

const round = (value: number) => Math.round(value * 100) / 100;

async function loadTransactions(ownerUserId: string, ids: string[]) {
	const rows: TxRow[] = [];
	for (const part of chunkTagIds(ids)) {
		const found = await db
			.select({
				id: transactions.id,
				name: transactions.name,
				purchaseDate: transactions.purchaseDate,
				period: transactions.period,
				transactionType: transactions.transactionType,
				amount: transactions.amount,
				categoryId: transactions.categoryId,
				accountId: transactions.accountId,
				cardId: transactions.cardId,
				isSettled: transactions.isSettled,
				paymentMethod: transactions.paymentMethod,
			})
			.from(transactions)
			.where(
				and(
					eq(transactions.userId, ownerUserId),
					inArray(transactions.id, part),
				),
			);
		rows.push(...found);
	}
	return rows;
}

function totalsOf(rows: TxRow[]): TagTotals {
	let expenses = 0;
	let income = 0;
	let firstDate: string | null = null;
	let lastDate: string | null = null;
	for (const row of rows) {
		const amount = Number(row.amount ?? 0);
		if (row.transactionType === "Despesa") expenses += Math.abs(amount);
		else if (row.transactionType === "Receita") income += Math.abs(amount);
		const date = toDateOnlyString(row.purchaseDate);
		if (date) {
			if (!firstDate || date < firstDate) firstDate = date;
			if (!lastDate || date > lastDate) lastDate = date;
		}
	}
	return {
		count: rows.length,
		expenses: round(expenses),
		income: round(income),
		firstDate,
		lastDate,
	};
}

/** Todas as tags com quantidade, totais e intervalo de datas. */
export async function fetchTagsOverview(
	userId: string,
): Promise<TagOverviewItem[]> {
	const ownerUserId = await getFinancialDataOwnerId(userId);
	const [tagRows, links] = await Promise.all([
		db.query.tags.findMany({ where: eq(tags.userId, ownerUserId) }),
		db
			.select({
				transactionId: transactionTags.transactionId,
				tagId: transactionTags.tagId,
			})
			.from(transactionTags)
			.where(eq(transactionTags.userId, ownerUserId)),
	]);
	const txRows = await loadTransactions(ownerUserId, [
		...new Set(links.map((link) => link.transactionId)),
	]);
	const txById = new Map(txRows.map((row) => [row.id, row]));

	return tagRows
		.map((tag) => {
			const rows = links
				.filter((link) => link.tagId === tag.id)
				.map((link) => txById.get(link.transactionId))
				.filter((row): row is TxRow => Boolean(row));
			return {
				id: tag.id,
				name: tag.name,
				color: tag.color,
				note: tag.note,
				archived: Boolean(tag.archived),
				...totalsOf(rows),
			};
		})
		.sort((a, b) =>
			a.archived === b.archived
				? a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base" })
				: a.archived
					? 1
					: -1,
		);
}

/**
 * Uma tag com seus lançamentos e os totais por categoria e por mês. Filtros
 * opcionais de data (YYYY-MM-DD) e de tipo.
 */
export async function fetchTagDetail(
	userId: string,
	tagId: string,
	filters: { dateFrom?: string; dateTo?: string } = {},
): Promise<TagDetail | null> {
	const ownerUserId = await getFinancialDataOwnerId(userId);
	const tag = await db.query.tags.findFirst({
		where: and(eq(tags.id, tagId), eq(tags.userId, ownerUserId)),
	});
	if (!tag) return null;

	const links = await db
		.select({ transactionId: transactionTags.transactionId })
		.from(transactionTags)
		.where(
			and(
				eq(transactionTags.userId, ownerUserId),
				eq(transactionTags.tagId, tagId),
			),
		);
	let rows = await loadTransactions(
		ownerUserId,
		links.map((link) => link.transactionId),
	);
	rows = rows.filter((row) => {
		const date = toDateOnlyString(row.purchaseDate) ?? "";
		if (filters.dateFrom && date < filters.dateFrom) return false;
		if (filters.dateTo && date > filters.dateTo) return false;
		return true;
	});

	const categoryIds = [
		...new Set(rows.map((r) => r.categoryId).filter(Boolean)),
	] as string[];
	const accountIds = [
		...new Set(rows.map((r) => r.accountId).filter(Boolean)),
	] as string[];
	const cardIds = [
		...new Set(rows.map((r) => r.cardId).filter(Boolean)),
	] as string[];
	const [categoryRows, accountRows, cardRows] = await Promise.all([
		categoryIds.length
			? db.query.categories.findMany({
					where: inArray(categories.id, categoryIds),
				})
			: Promise.resolve([]),
		accountIds.length
			? db.query.financialAccounts.findMany({
					where: inArray(financialAccounts.id, accountIds),
				})
			: Promise.resolve([]),
		cardIds.length
			? db.query.cards.findMany({ where: inArray(cards.id, cardIds) })
			: Promise.resolve([]),
	]);
	const categoryName = new Map(categoryRows.map((c) => [c.id, c.name]));
	const accountName = new Map(accountRows.map((a) => [a.id, a.name]));
	const cardName = new Map(cardRows.map((c) => [c.id, c.name]));

	const views: TagTransactionView[] = rows
		.map((row) => ({
			id: row.id,
			name: row.name,
			purchaseDate: toDateOnlyString(row.purchaseDate) ?? "",
			period: row.period ?? "",
			transactionType: row.transactionType ?? "",
			amount: Number(row.amount ?? 0),
			categoryId: row.categoryId,
			categoryName: row.categoryId
				? (categoryName.get(row.categoryId) ?? null)
				: null,
			accountName: row.accountId
				? (accountName.get(row.accountId) ?? null)
				: null,
			cardName: row.cardId ? (cardName.get(row.cardId) ?? null) : null,
			isSettled: row.isSettled,
			paymentMethod: row.paymentMethod ?? "",
		}))
		.sort((a, b) => b.purchaseDate.localeCompare(a.purchaseDate));

	const breakdown = (keyOf: (v: TagTransactionView) => [string, string]) => {
		const map = new Map<string, TagBreakdownRow>();
		for (const view of views) {
			if (view.transactionType !== "Despesa") continue;
			const [key, label] = keyOf(view);
			const row = map.get(key) ?? { key, label, total: 0, count: 0 };
			row.total = round(row.total + Math.abs(view.amount));
			row.count += 1;
			map.set(key, row);
		}
		return [...map.values()];
	};

	return {
		tag: {
			id: tag.id,
			name: tag.name,
			color: tag.color,
			note: tag.note,
			archived: Boolean(tag.archived),
			...totalsOf(rows),
		},
		transactions: views,
		byCategory: breakdown((v) => [
			v.categoryId ?? "sem-categoria",
			v.categoryName ?? "Sem categoria",
		]).sort((a, b) => b.total - a.total),
		byMonth: breakdown((v) => [
			v.purchaseDate.slice(0, 7),
			v.purchaseDate.slice(0, 7),
		]).sort((a, b) => a.key.localeCompare(b.key)),
	};
}
