"use server";

import { eq } from "drizzle-orm";
import { z } from "zod";
import { tags } from "@/db/schema";
import {
	findTagIdByName,
	loadOwnedTag,
	resolveTagIdsByNames,
} from "@/features/tags/lib/resolve-tags";
import {
	ActionError,
	type ActionResult,
	handleActionError,
	revalidateForEntity,
} from "@/shared/lib/actions/helpers";
import { getUser } from "@/shared/lib/auth/server";
import { db } from "@/shared/lib/db";
import {
	assertFinancialEditAccess,
	assertFinancialReadAccess,
} from "@/shared/lib/payers/financial-access";
import { uuidSchema } from "@/shared/lib/schemas/common";
import {
	addTagsToTransactions,
	assertOwnedTagIds,
	assertOwnedTransactionIds,
	removeTagsFromTransactions,
	replaceTransactionTags,
} from "@/shared/lib/tags/mutations";
import { fetchTagOptions } from "@/shared/lib/tags/queries";
import {
	MAX_TAGS_PER_TRANSACTION,
	normalizeTagName,
	TAG_COLORS,
	TAG_NAME_MAX_LENGTH,
	type TagOption,
} from "@/shared/lib/tags/types";

const nameSchema = z
	.string({ message: "Informe o nome da tag." })
	.transform(normalizeTagName)
	.pipe(
		z
			.string()
			.min(1, "Informe o nome da tag.")
			.max(
				TAG_NAME_MAX_LENGTH,
				`O nome da tag pode ter no máximo ${TAG_NAME_MAX_LENGTH} caracteres.`,
			),
	);
const colorSchema = z.enum(TAG_COLORS).nullable().optional();
const noteSchema = z.string().trim().max(500).nullable().optional();

const createTagSchema = z.object({
	name: nameSchema,
	color: colorSchema,
	note: noteSchema,
});

const updateTagSchema = z.object({
	id: uuidSchema("Tag"),
	name: nameSchema.optional(),
	color: colorSchema,
	note: noteSchema,
	archived: z.boolean().optional(),
});

const tagIdsSchema = z.array(uuidSchema("Tag")).max(MAX_TAGS_PER_TRANSACTION);
const transactionIdsSchema = z
	.array(uuidSchema("Lançamento"))
	.min(1, "Informe ao menos um lançamento.")
	.max(500);

/** Tags por ID ou por nome (as que não existem são criadas). */
const tagRefsSchema = z
	.object({
		tagIds: z.array(uuidSchema("Tag")).max(MAX_TAGS_PER_TRANSACTION).optional(),
		tagNames: z
			.array(z.string().trim().min(1).max(TAG_NAME_MAX_LENGTH))
			.max(MAX_TAGS_PER_TRANSACTION)
			.optional(),
	})
	.refine(
		(value) => (value.tagIds?.length ?? 0) + (value.tagNames?.length ?? 0) > 0,
		{
			message: "Informe ao menos uma tag.",
		},
	);

async function editContext() {
	const user = await getUser();
	const { dataOwnerUserId } = await assertFinancialEditAccess(user.id);
	return { user, ownerUserId: dataOwnerUserId };
}

async function resolveTagRefs(
	ownerUserId: string,
	refs: { tagIds?: string[]; tagNames?: string[] },
	createMissing: boolean,
) {
	const byId = await assertOwnedTagIds(ownerUserId, refs.tagIds ?? []);
	const byName = await resolveTagIdsByNames(
		ownerUserId,
		refs.tagNames ?? [],
		createMissing,
	);
	return {
		ids: [...new Set([...byId, ...byName.ids])],
		created: byName.created,
	};
}

export async function fetchTagOptionsAction(): Promise<
	ActionResult<{ tags: TagOption[] }>
> {
	try {
		const user = await getUser();
		const { dataOwnerUserId } = await assertFinancialReadAccess(user.id);
		return {
			success: true,
			message: "",
			data: { tags: await fetchTagOptions(dataOwnerUserId) },
		};
	} catch (error) {
		return handleActionError(error) as ActionResult<{ tags: TagOption[] }>;
	}
}

export async function createTagAction(
	input: z.input<typeof createTagSchema>,
): Promise<ActionResult<{ tag: TagOption }>> {
	try {
		const { user, ownerUserId } = await editContext();
		const data = createTagSchema.parse(input);
		if (await findTagIdByName(ownerUserId, data.name)) {
			throw new ActionError(`Já existe uma tag "${data.name}".`);
		}
		const [row] = await db
			.insert(tags)
			.values({
				userId: ownerUserId,
				name: data.name,
				color: data.color ?? null,
				note: data.note || null,
			})
			.returning({
				id: tags.id,
				name: tags.name,
				color: tags.color,
				archived: tags.archived,
			});
		if (!row) throw new ActionError("Não foi possível criar a tag.");
		revalidateForEntity("tags", user.id);
		return {
			success: true,
			message: "Tag criada.",
			data: { tag: { ...row, archived: Boolean(row.archived) } },
		};
	} catch (error) {
		return handleActionError(error) as ActionResult<{ tag: TagOption }>;
	}
}

export async function updateTagAction(
	input: z.input<typeof updateTagSchema>,
): Promise<ActionResult> {
	try {
		const { user, ownerUserId } = await editContext();
		const data = updateTagSchema.parse(input);
		await loadOwnedTag(ownerUserId, data.id);
		if (data.name) {
			const other = await findTagIdByName(ownerUserId, data.name);
			if (other && other !== data.id) {
				throw new ActionError(`Já existe uma tag "${data.name}".`);
			}
		}
		await db
			.update(tags)
			.set({
				...(data.name !== undefined ? { name: data.name } : {}),
				...(data.color !== undefined ? { color: data.color } : {}),
				...(data.note !== undefined ? { note: data.note || null } : {}),
				...(data.archived !== undefined ? { archived: data.archived } : {}),
				updatedAt: new Date(),
			})
			.where(eq(tags.id, data.id));
		revalidateForEntity("tags", user.id);
		return { success: true, message: "Tag atualizada." };
	} catch (error) {
		return handleActionError(error);
	}
}

/** Exclui a tag; os lançamentos ficam, só perdem a marcação. */
export async function deleteTagAction(input: {
	id: string;
}): Promise<ActionResult> {
	try {
		const { user, ownerUserId } = await editContext();
		const id = uuidSchema("Tag").parse(input.id);
		await loadOwnedTag(ownerUserId, id);
		await db.delete(tags).where(eq(tags.id, id));
		revalidateForEntity("tags", user.id);
		revalidateForEntity("transactions", user.id);
		return { success: true, message: "Tag excluída." };
	} catch (error) {
		return handleActionError(error);
	}
}

/** Deixa cada lançamento exatamente com estas tags (lista vazia = sem tags). */
export async function setTransactionTagsAction(input: {
	transactionIds: string[];
	tagIds: string[];
}): Promise<ActionResult> {
	try {
		const { user, ownerUserId } = await editContext();
		const transactionIds = await assertOwnedTransactionIds(
			ownerUserId,
			transactionIdsSchema.parse(input.transactionIds),
		);
		const tagIds = await assertOwnedTagIds(
			ownerUserId,
			tagIdsSchema.parse(input.tagIds),
		);
		await replaceTransactionTags(ownerUserId, transactionIds, tagIds);
		revalidateForEntity("tags", user.id);
		return { success: true, message: "Tags atualizadas." };
	} catch (error) {
		return handleActionError(error);
	}
}

/** Acrescenta tags (por ID ou nome) a vários lançamentos. */
export async function tagTransactionsAction(input: {
	transactionIds: string[];
	tagIds?: string[];
	tagNames?: string[];
	createMissing?: boolean;
}): Promise<ActionResult<{ added: number; createdTags: string[] }>> {
	try {
		const { user, ownerUserId } = await editContext();
		const transactionIds = await assertOwnedTransactionIds(
			ownerUserId,
			transactionIdsSchema.parse(input.transactionIds),
		);
		const refs = tagRefsSchema.parse(input);
		const { ids, created } = await resolveTagRefs(
			ownerUserId,
			refs,
			input.createMissing ?? true,
		);
		const added = await addTagsToTransactions(ownerUserId, transactionIds, ids);
		revalidateForEntity("tags", user.id);
		return {
			success: true,
			message: `${added} marcação(ões) adicionada(s).`,
			data: { added, createdTags: created },
		};
	} catch (error) {
		return handleActionError(error) as ActionResult<{
			added: number;
			createdTags: string[];
		}>;
	}
}

/** Tira tags (por ID ou nome) de vários lançamentos. */
export async function untagTransactionsAction(input: {
	transactionIds: string[];
	tagIds?: string[];
	tagNames?: string[];
}): Promise<ActionResult<{ removed: number }>> {
	try {
		const { user, ownerUserId } = await editContext();
		const transactionIds = await assertOwnedTransactionIds(
			ownerUserId,
			transactionIdsSchema.parse(input.transactionIds),
		);
		const refs = tagRefsSchema.parse(input);
		const { ids } = await resolveTagRefs(ownerUserId, refs, false);
		const removed = await removeTagsFromTransactions(
			ownerUserId,
			transactionIds,
			ids,
		);
		revalidateForEntity("tags", user.id);
		return {
			success: true,
			message: `${removed} marcação(ões) removida(s).`,
			data: { removed },
		};
	} catch (error) {
		return handleActionError(error) as ActionResult<{ removed: number }>;
	}
}
