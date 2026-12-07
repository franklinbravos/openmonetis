import { and, eq, inArray } from "drizzle-orm";
import { tags, transactions, transactionTags } from "@/db/schema";
import { ActionError } from "@/shared/lib/actions/action-error";
import { db } from "@/shared/lib/db";
import { chunkTagIds } from "./queries";
import { MAX_TAGS_PER_TRANSACTION } from "./types";

/** Garante que as tags existem e são do dono dos dados. */
export async function assertOwnedTagIds(
	ownerUserId: string,
	tagIds: string[],
): Promise<string[]> {
	const ids = [...new Set(tagIds.filter(Boolean))];
	if (ids.length === 0) return [];
	const rows = await db
		.select({ id: tags.id })
		.from(tags)
		.where(and(eq(tags.userId, ownerUserId), inArray(tags.id, ids)));
	if (rows.length !== ids.length) {
		throw new ActionError("Tag não encontrada.");
	}
	return ids;
}

/** Garante que os lançamentos existem e são do dono dos dados. */
export async function assertOwnedTransactionIds(
	ownerUserId: string,
	transactionIds: string[],
): Promise<string[]> {
	const ids = [...new Set(transactionIds.filter(Boolean))];
	if (ids.length === 0) return [];
	let found = 0;
	for (const part of chunkTagIds(ids)) {
		const rows = await db
			.select({ id: transactions.id })
			.from(transactions)
			.where(
				and(
					eq(transactions.userId, ownerUserId),
					inArray(transactions.id, part),
				),
			);
		found += rows.length;
	}
	if (found !== ids.length) {
		throw new ActionError("Lançamento não encontrado.");
	}
	return ids;
}

async function countTagsPerTransaction(
	ownerUserId: string,
	transactionIds: string[],
): Promise<Map<string, Set<string>>> {
	const map = new Map<string, Set<string>>();
	for (const part of chunkTagIds(transactionIds)) {
		const rows = await db
			.select({
				transactionId: transactionTags.transactionId,
				tagId: transactionTags.tagId,
			})
			.from(transactionTags)
			.where(
				and(
					eq(transactionTags.userId, ownerUserId),
					inArray(transactionTags.transactionId, part),
				),
			);
		for (const row of rows) {
			const set = map.get(row.transactionId) ?? new Set<string>();
			set.add(row.tagId);
			map.set(row.transactionId, set);
		}
	}
	return map;
}

/**
 * Acrescenta as tags aos lançamentos (o que já existe fica). Devolve quantos
 * vínculos novos foram criados. IDs já validados pelo chamador.
 */
export async function addTagsToTransactions(
	ownerUserId: string,
	transactionIds: string[],
	tagIds: string[],
): Promise<number> {
	if (transactionIds.length === 0 || tagIds.length === 0) return 0;
	const current = await countTagsPerTransaction(ownerUserId, transactionIds);
	const rows: (typeof transactionTags.$inferInsert)[] = [];
	for (const transactionId of transactionIds) {
		const existing = current.get(transactionId) ?? new Set<string>();
		const missing = tagIds.filter((tagId) => !existing.has(tagId));
		if (existing.size + missing.length > MAX_TAGS_PER_TRANSACTION) {
			throw new ActionError(
				`Um lançamento pode ter no máximo ${MAX_TAGS_PER_TRANSACTION} tags.`,
			);
		}
		for (const tagId of missing) {
			rows.push({ transactionId, tagId, userId: ownerUserId });
		}
	}
	for (const part of chunkTagIds(rows, 200)) {
		await db.insert(transactionTags).values(part).onConflictDoNothing();
	}
	return rows.length;
}

/** Tira as tags dos lançamentos. Devolve quantos vínculos existiam. */
export async function removeTagsFromTransactions(
	ownerUserId: string,
	transactionIds: string[],
	tagIds: string[],
): Promise<number> {
	if (transactionIds.length === 0 || tagIds.length === 0) return 0;
	let removed = 0;
	for (const part of chunkTagIds(transactionIds)) {
		const rows = await db
			.delete(transactionTags)
			.where(
				and(
					eq(transactionTags.userId, ownerUserId),
					inArray(transactionTags.transactionId, part),
					inArray(transactionTags.tagId, tagIds),
				),
			)
			.returning({ tagId: transactionTags.tagId });
		removed += rows.length;
	}
	return removed;
}

/** Deixa o lançamento exatamente com estas tags. */
export async function replaceTransactionTags(
	ownerUserId: string,
	transactionIds: string[],
	tagIds: string[],
): Promise<void> {
	const wanted = [...new Set(tagIds)];
	if (wanted.length > MAX_TAGS_PER_TRANSACTION) {
		throw new ActionError(
			`Um lançamento pode ter no máximo ${MAX_TAGS_PER_TRANSACTION} tags.`,
		);
	}
	const current = await countTagsPerTransaction(ownerUserId, transactionIds);
	for (const transactionId of transactionIds) {
		const existing = [...(current.get(transactionId) ?? new Set<string>())];
		const toRemove = existing.filter((id) => !wanted.includes(id));
		if (toRemove.length > 0) {
			await removeTagsFromTransactions(ownerUserId, [transactionId], toRemove);
		}
	}
	await addTagsToTransactions(ownerUserId, transactionIds, wanted);
}
