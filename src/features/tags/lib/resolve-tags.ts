import { and, eq } from "drizzle-orm";
import { tags } from "@/db/schema";
import { ActionError } from "@/shared/lib/actions/action-error";
import { db } from "@/shared/lib/db";
import { fetchTagOptions } from "@/shared/lib/tags/queries";
import {
	normalizeTagName,
	TAG_NAME_MAX_LENGTH,
	tagNameKey,
} from "@/shared/lib/tags/types";

/**
 * Converte nomes em IDs de tag do dono, sem diferenciar maiúsculas. Com
 * `createMissing`, cria as que faltam; sem, falha na primeira que não existe.
 */
export async function resolveTagIdsByNames(
	ownerUserId: string,
	names: string[],
	createMissing: boolean,
): Promise<{ ids: string[]; created: string[] }> {
	const wanted = [
		...new Map(
			names
				.map(normalizeTagName)
				.filter(Boolean)
				.map((name) => [tagNameKey(name), name]),
		).entries(),
	];
	if (wanted.length === 0) return { ids: [], created: [] };

	const existing = new Map(
		(await fetchTagOptions(ownerUserId)).map((tag) => [
			tagNameKey(tag.name),
			tag,
		]),
	);
	const ids: string[] = [];
	const created: string[] = [];
	for (const [key, name] of wanted) {
		const found = existing.get(key);
		if (found) {
			ids.push(found.id);
			continue;
		}
		if (!createMissing) throw new ActionError(`Tag "${name}" não encontrada.`);
		if (name.length > TAG_NAME_MAX_LENGTH) {
			throw new ActionError(
				`O nome da tag pode ter no máximo ${TAG_NAME_MAX_LENGTH} caracteres.`,
			);
		}
		const [row] = await db
			.insert(tags)
			.values({ userId: ownerUserId, name })
			.returning({ id: tags.id });
		if (!row) throw new ActionError("Não foi possível criar a tag.");
		ids.push(row.id);
		created.push(name);
	}
	return { ids, created };
}

/** Já existe outra tag com esse nome (ignorando maiúsculas)? */
export async function findTagIdByName(
	ownerUserId: string,
	name: string,
): Promise<string | null> {
	const key = tagNameKey(name);
	const all = await fetchTagOptions(ownerUserId);
	return all.find((tag) => tagNameKey(tag.name) === key)?.id ?? null;
}

export async function loadOwnedTag(ownerUserId: string, tagId: string) {
	const tag = await db.query.tags.findFirst({
		where: and(eq(tags.id, tagId), eq(tags.userId, ownerUserId)),
	});
	if (!tag) throw new ActionError("Tag não encontrada.");
	return tag;
}
