import { and, eq, inArray, sql } from "drizzle-orm";
import { categories, reconciliationAliases } from "@/db/schema";
import { db } from "@/shared/lib/db";
import {
	isSameStatementName,
	normalizeStatementKey,
} from "@/shared/lib/import/statement-key";

/**
 * Apelidos de extrato (tabela `reconciliacao_aliases`): o texto que o banco
 * imprime ("Transferencia recebida: \"341 1619 377821 LANDOR…\"",
 * "RESTAURANTE E PANIFICADORA REAL ALIMENTOS LTDA") → o nome que o lançamento
 * tem no app ("Salário Kolivo", "Padaria Real"), com a categoria.
 *
 * Funções sem checagem de sessão: quem chama já validou o dono dos dados.
 */

export type StatementAlias = {
	statementKey: string;
	targetName: string;
	targetCategoryId: string | null;
};

export type StatementAliasSource = "manual" | "confirmed" | "ai";

export async function loadStatementAliases(
	dataOwnerUserId: string,
	descriptions: string[],
): Promise<Map<string, StatementAlias>> {
	const keys = [
		...new Set(descriptions.map(normalizeStatementKey).filter(Boolean)),
	];
	if (keys.length === 0) return new Map();

	const rows = await db
		.select({
			statementKey: reconciliationAliases.statementKey,
			targetName: reconciliationAliases.targetName,
			targetCategoryId: reconciliationAliases.targetCategoryId,
		})
		.from(reconciliationAliases)
		.where(
			and(
				eq(reconciliationAliases.userId, dataOwnerUserId),
				inArray(reconciliationAliases.statementKey, keys),
			),
		);

	return new Map(rows.map((row) => [row.statementKey, row]));
}

export async function listStatementAliases(dataOwnerUserId: string): Promise<
	Array<
		StatementAlias & {
			hitCount: number;
			source: string;
			lastUsedAt: Date | null;
		}
	>
> {
	return db
		.select({
			statementKey: reconciliationAliases.statementKey,
			targetName: reconciliationAliases.targetName,
			targetCategoryId: reconciliationAliases.targetCategoryId,
			hitCount: reconciliationAliases.hitCount,
			source: reconciliationAliases.source,
			lastUsedAt: reconciliationAliases.lastUsedAt,
		})
		.from(reconciliationAliases)
		.where(eq(reconciliationAliases.userId, dataOwnerUserId));
}

/**
 * Grava (ou atualiza) apelidos. Ignora entradas em que o nome do app é só
 * outra grafia do texto do banco — aí não há apelido a lembrar — e categorias
 * que não são do dono. Devolve quantos apelidos foram gravados.
 */
export async function upsertStatementAliases(
	dataOwnerUserId: string,
	entries: Array<{
		statementDescription: string;
		targetName: string;
		targetCategoryId?: string | null;
		source: StatementAliasSource;
	}>,
): Promise<number> {
	const byKey = new Map<
		string,
		{ targetName: string; targetCategoryId: string | null; source: string }
	>();
	for (const entry of entries) {
		const statementKey = normalizeStatementKey(entry.statementDescription);
		const targetName = entry.targetName.trim();
		if (!statementKey || !targetName) continue;
		if (isSameStatementName(entry.statementDescription, targetName)) continue;
		byKey.set(statementKey, {
			targetName,
			targetCategoryId: entry.targetCategoryId ?? null,
			source: entry.source,
		});
	}
	if (byKey.size === 0) return 0;

	const categoryIds = [
		...new Set(
			[...byKey.values()]
				.map((value) => value.targetCategoryId)
				.filter((id): id is string => Boolean(id)),
		),
	];
	const owned = categoryIds.length
		? new Set(
				(
					await db
						.select({ id: categories.id })
						.from(categories)
						.where(
							and(
								eq(categories.userId, dataOwnerUserId),
								inArray(categories.id, categoryIds),
							),
						)
				).map((row) => row.id),
			)
		: new Set<string>();

	const existing = await db
		.select({
			statementKey: reconciliationAliases.statementKey,
			hitCount: reconciliationAliases.hitCount,
		})
		.from(reconciliationAliases)
		.where(
			and(
				eq(reconciliationAliases.userId, dataOwnerUserId),
				inArray(reconciliationAliases.statementKey, [...byKey.keys()]),
			),
		);
	const hitsByKey = new Map(
		existing.map((row) => [row.statementKey, row.hitCount]),
	);
	const now = new Date();

	await db
		.insert(reconciliationAliases)
		.values(
			[...byKey.entries()].map(([statementKey, value]) => ({
				userId: dataOwnerUserId,
				statementKey,
				targetName: value.targetName,
				targetCategoryId:
					value.targetCategoryId && owned.has(value.targetCategoryId)
						? value.targetCategoryId
						: null,
				source: value.source,
				hitCount: (hitsByKey.get(statementKey) ?? 0) + 1,
				lastUsedAt: now,
				updatedAt: now,
			})),
		)
		.onConflictDoUpdate({
			target: [
				reconciliationAliases.userId,
				reconciliationAliases.statementKey,
			],
			set: {
				targetName: sql`excluded.nome_alvo`,
				targetCategoryId: sql`excluded.categoria_id`,
				source: sql`excluded.origem`,
				hitCount: sql`excluded.qtd_acertos`,
				lastUsedAt: sql`excluded.ultimo_uso`,
				updatedAt: sql`excluded.updated_at`,
			},
		});

	return byKey.size;
}

export async function deleteStatementAliases(
	dataOwnerUserId: string,
	statementDescriptions: string[],
): Promise<number> {
	const keys = [
		...new Set(
			statementDescriptions.map(normalizeStatementKey).filter(Boolean),
		),
	];
	if (keys.length === 0) return 0;
	const removed = await db
		.delete(reconciliationAliases)
		.where(
			and(
				eq(reconciliationAliases.userId, dataOwnerUserId),
				inArray(reconciliationAliases.statementKey, keys),
			),
		)
		.returning({ statementKey: reconciliationAliases.statementKey });
	return removed.length;
}
