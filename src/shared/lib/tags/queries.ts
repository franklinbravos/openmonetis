import { and, asc, eq, inArray } from "drizzle-orm";
import { tags, transactionTags } from "@/db/schema";
import { db } from "@/shared/lib/db";
import type { TagChip, TagOption } from "./types";

/** PostgREST põe o `in.(...)` na URL: lotes pequenos evitam URL longa demais. */
const ID_CHUNK = 150;

function chunk<T>(items: T[], size = ID_CHUNK): T[][] {
	const out: T[][] = [];
	for (let i = 0; i < items.length; i += size)
		out.push(items.slice(i, i + size));
	return out;
}

/** Tags do dono dos dados, em ordem alfabética. */
export async function fetchTagOptions(
	ownerUserId: string,
	{ includeArchived = true }: { includeArchived?: boolean } = {},
): Promise<TagOption[]> {
	const rows = await db
		.select({
			id: tags.id,
			name: tags.name,
			color: tags.color,
			archived: tags.archived,
		})
		.from(tags)
		.where(
			includeArchived
				? eq(tags.userId, ownerUserId)
				: and(eq(tags.userId, ownerUserId), eq(tags.archived, false)),
		)
		.orderBy(asc(tags.name));
	return rows
		.map((row) => ({ ...row, archived: Boolean(row.archived) }))
		.sort((a, b) =>
			a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base" }),
		);
}

/** Tags de cada lançamento (só os que têm alguma). */
export async function fetchTagsByTransactionIds(
	ownerUserId: string,
	transactionIds: string[],
): Promise<Map<string, TagChip[]>> {
	const result = new Map<string, TagChip[]>();
	const ids = [...new Set(transactionIds.filter(Boolean))];
	if (ids.length === 0) return result;

	const links: { transactionId: string; tagId: string }[] = [];
	for (const part of chunk(ids)) {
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
		links.push(...rows);
	}
	if (links.length === 0) return result;

	const tagById = new Map(
		(await fetchTagOptions(ownerUserId)).map((tag) => [tag.id, tag]),
	);
	for (const link of links) {
		const tag = tagById.get(link.tagId);
		if (!tag) continue;
		const list = result.get(link.transactionId) ?? [];
		list.push({ id: tag.id, name: tag.name, color: tag.color });
		result.set(link.transactionId, list);
	}
	for (const list of result.values()) {
		list.sort((a, b) =>
			a.name.localeCompare(b.name, "pt-BR", { sensitivity: "base" }),
		);
	}
	return result;
}

/**
 * IDs dos lançamentos que têm as tags. `match: "any"` (padrão) = qualquer uma;
 * `"all"` = todas ao mesmo tempo.
 */
export async function fetchTransactionIdsByTagIds(
	ownerUserId: string,
	tagIds: string[],
	match: "any" | "all" = "any",
): Promise<string[]> {
	const ids = [...new Set(tagIds.filter(Boolean))];
	if (ids.length === 0) return [];
	const rows = await db
		.select({
			transactionId: transactionTags.transactionId,
			tagId: transactionTags.tagId,
		})
		.from(transactionTags)
		.where(
			and(
				eq(transactionTags.userId, ownerUserId),
				inArray(transactionTags.tagId, ids),
			),
		);
	if (match === "any") {
		return [...new Set(rows.map((row) => row.transactionId))];
	}
	const counts = new Map<string, Set<string>>();
	for (const row of rows) {
		const set = counts.get(row.transactionId) ?? new Set<string>();
		set.add(row.tagId);
		counts.set(row.transactionId, set);
	}
	return [...counts.entries()]
		.filter(([, set]) => set.size === ids.length)
		.map(([transactionId]) => transactionId);
}

export { chunk as chunkTagIds };
