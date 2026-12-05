import { and, eq, inArray, or } from "drizzle-orm";
import {
	cards,
	financialAccounts,
	transactionLinks,
	transactions,
} from "@/db/schema";
import type { TransactionLinkKind } from "@/features/transactions/lib/transaction-links";
import { db } from "@/shared/lib/db";
import { toDateOnlyString } from "@/shared/utils/date";

export type LinkedTransactionSummary = {
	linkId: string;
	kind: TransactionLinkKind;
	amount: number;
	note: string | null;
	transaction: {
		id: string;
		name: string;
		amount: number;
		transactionType: string;
		purchaseDate: string | null;
		period: string;
		accountName: string | null;
		cardName: string | null;
	};
};

export type TransactionLinksData = {
	/** Lançamentos que este (origem) quita. */
	settles: LinkedTransactionSummary[];
	/** Lançamentos que quitam este (destino). */
	settledBy: LinkedTransactionSummary[];
};

/** Leitura sem checagem de sessão — quem chama já validou o dono. Nunca exportar de arquivo "use server". */
export async function loadTransactionLinks(
	dataOwnerUserId: string,
	transactionId: string,
): Promise<TransactionLinksData> {
	const links = await db
		.select()
		.from(transactionLinks)
		.where(
			and(
				eq(transactionLinks.userId, dataOwnerUserId),
				or(
					eq(transactionLinks.sourceTransactionId, transactionId),
					eq(transactionLinks.targetTransactionId, transactionId),
				),
			),
		);
	if (links.length === 0) return { settles: [], settledBy: [] };

	const otherIds = [
		...new Set(
			links.map((link) =>
				link.sourceTransactionId === transactionId
					? link.targetTransactionId
					: link.sourceTransactionId,
			),
		),
	];
	const others = await db
		.select({
			id: transactions.id,
			name: transactions.name,
			amount: transactions.amount,
			transactionType: transactions.transactionType,
			purchaseDate: transactions.purchaseDate,
			period: transactions.period,
			accountId: transactions.accountId,
			cardId: transactions.cardId,
		})
		.from(transactions)
		.where(
			and(
				eq(transactions.userId, dataOwnerUserId),
				inArray(transactions.id, otherIds),
			),
		);

	const accountIds = [
		...new Set(others.map((o) => o.accountId).filter(Boolean)),
	] as string[];
	const cardIds = [
		...new Set(others.map((o) => o.cardId).filter(Boolean)),
	] as string[];
	const [accountRows, cardRows] = await Promise.all([
		accountIds.length
			? db
					.select({ id: financialAccounts.id, name: financialAccounts.name })
					.from(financialAccounts)
					.where(inArray(financialAccounts.id, accountIds))
			: Promise.resolve([]),
		cardIds.length
			? db
					.select({ id: cards.id, name: cards.name })
					.from(cards)
					.where(inArray(cards.id, cardIds))
			: Promise.resolve([]),
	]);
	const accountName = new Map(accountRows.map((a) => [a.id, a.name]));
	const cardName = new Map(cardRows.map((c) => [c.id, c.name]));
	const otherById = new Map(others.map((o) => [o.id, o]));

	const result: TransactionLinksData = { settles: [], settledBy: [] };
	for (const link of links) {
		const isSource = link.sourceTransactionId === transactionId;
		const other = otherById.get(
			isSource ? link.targetTransactionId : link.sourceTransactionId,
		);
		if (!other) continue;
		const summary: LinkedTransactionSummary = {
			linkId: link.id,
			kind: link.kind as TransactionLinkKind,
			amount: Number(link.amount),
			note: link.note,
			transaction: {
				id: other.id,
				name: other.name,
				amount: Number(other.amount),
				transactionType: other.transactionType,
				purchaseDate: toDateOnlyString(other.purchaseDate) ?? null,
				period: other.period,
				accountName: other.accountId
					? (accountName.get(other.accountId) ?? null)
					: null,
				cardName: other.cardId ? (cardName.get(other.cardId) ?? null) : null,
			},
		};
		(isSource ? result.settles : result.settledBy).push(summary);
	}
	return result;
}
