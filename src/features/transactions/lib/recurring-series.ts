import { and, eq, inArray, sql } from "drizzle-orm";
import {
	type RecurringSeries,
	type RecurringSeriesTemplate,
	recurringSeries,
	transactions,
} from "@/db/schema";
import { db } from "@/shared/lib/db";
import { toDateOnlyString } from "@/shared/utils/date";

export const CONDITION_RECURRING = "Recorrente";

/** Chave estável de pessoa usada no modelo e nas exceções da série. */
export function recurringPayerKey(payerId: string | null | undefined): string {
	return payerId ?? "-";
}

function skipKeyForPayer(
	period: string,
	payerId: string | null | undefined,
): string {
	return `${period}:${recurringPayerKey(payerId)}`;
}

/** O mês (ou só a parte desta pessoa no mês) foi excluído de propósito? */
export function isPeriodSkipped(
	skipped: readonly string[] | null | undefined,
	period: string,
	payerId?: string | null,
): boolean {
	if (!skipped || skipped.length === 0) return false;
	if (skipped.includes(period)) return true;
	return (
		payerId !== undefined && skipped.includes(skipKeyForPayer(period, payerId))
	);
}

export async function loadRecurringSeriesState(
	dataOwnerUserId: string,
	seriesIds: string[],
): Promise<Map<string, RecurringSeries>> {
	if (seriesIds.length === 0) return new Map();
	const rows = await db
		.select()
		.from(recurringSeries)
		.where(
			and(
				eq(recurringSeries.userId, dataOwnerUserId),
				inArray(recurringSeries.seriesId, seriesIds),
			),
		);
	return new Map(rows.map((row) => [row.seriesId, row]));
}

type Executor = Pick<typeof db, "insert" | "update" | "delete" | "select">;

async function upsertState(
	executor: Executor,
	dataOwnerUserId: string,
	seriesId: string,
	insertValues: Partial<typeof recurringSeries.$inferInsert>,
	updateSet: Record<string, unknown>,
) {
	await executor
		.insert(recurringSeries)
		.values({ seriesId, userId: dataOwnerUserId, ...insertValues })
		.onConflictDoUpdate({
			target: recurringSeries.seriesId,
			set: { ...updateSet, updatedAt: new Date() },
			setWhere: eq(recurringSeries.userId, dataOwnerUserId),
		});
}

/** Grava o último mês da série; o gerador não cria nada depois dele. */
export async function setRecurringSeriesEndPeriod(
	dataOwnerUserId: string,
	seriesId: string,
	endPeriod: string | null,
	executor: Executor = db,
) {
	await upsertState(
		executor,
		dataOwnerUserId,
		seriesId,
		{ endPeriod },
		{ endPeriod },
	);
}

/** Registra exceções para que o gerador não recrie lançamentos excluídos. */
async function addRecurringSeriesSkips(
	dataOwnerUserId: string,
	seriesId: string,
	skips: string[],
	executor: Executor = db,
) {
	const unique = [...new Set(skips)];
	if (unique.length === 0) return;
	const json = JSON.stringify(unique);
	await upsertState(
		executor,
		dataOwnerUserId,
		seriesId,
		{ skippedPeriods: unique },
		{
			skippedPeriods: sql`(
				SELECT coalesce(jsonb_agg(DISTINCT value ORDER BY value), '[]'::jsonb)
				FROM jsonb_array_elements_text(
					${recurringSeries.skippedPeriods} || ${json}::jsonb
				) AS value
			)`,
		},
	);
}

/** Grava o modelo vigente de uma pessoa da série a partir de um mês. */
export async function setRecurringSeriesTemplate(
	dataOwnerUserId: string,
	seriesId: string,
	payerId: string | null,
	template: RecurringSeriesTemplate,
	executor: Executor = db,
) {
	const key = recurringPayerKey(payerId);
	const json = JSON.stringify({ [key]: template });
	await upsertState(
		executor,
		dataOwnerUserId,
		seriesId,
		{ templates: { [key]: template } },
		{
			templates: sql`coalesce(${recurringSeries.templates}, '{}'::jsonb) || ${json}::jsonb`,
		},
	);
}

export async function deleteRecurringSeriesState(
	dataOwnerUserId: string,
	seriesId: string,
	executor: Executor = db,
) {
	await executor
		.delete(recurringSeries)
		.where(
			and(
				eq(recurringSeries.userId, dataOwnerUserId),
				eq(recurringSeries.seriesId, seriesId),
			),
		);
}

/** Monta o modelo a partir de um lançamento (já com os valores novos). */
export function buildTemplateFromTransaction(row: {
	period: string;
	name: string;
	amount: string;
	transactionType: string;
	paymentMethod: string;
	accountId: string | null;
	cardId: string | null;
	categoryId: string | null;
	note: string | null;
	purchaseDate: Date | null;
	dueDate: Date | null;
}): RecurringSeriesTemplate {
	return {
		fromPeriod: row.period,
		name: row.name,
		amount: row.amount,
		transactionType: row.transactionType,
		paymentMethod: row.paymentMethod,
		accountId: row.accountId,
		cardId: row.cardId,
		categoryId: row.categoryId,
		note: row.note,
		purchaseDate: toDateOnlyString(row.purchaseDate),
		dueDate: toDateOnlyString(row.dueDate),
	};
}

type DeletedSeriesRow = {
	seriesId: string | null;
	period: string | null;
	payerId: string | null;
	condition: string | null;
	recurrenceCount: number | null;
};

/**
 * Depois de excluir lançamentos avulsos de uma recorrência sem fim, registra a
 * exceção do mês (ou só da parte da pessoa, em séries divididas) para que o
 * gerador não recrie o que foi excluído. Se a série ficou vazia, apaga o estado.
 */
export async function syncOpenRecurrencesAfterDelete(
	dataOwnerUserId: string,
	deletedRows: DeletedSeriesRow[],
): Promise<void> {
	const bySeries = new Map<string, DeletedSeriesRow[]>();
	for (const row of deletedRows) {
		if (
			!row.seriesId ||
			!row.period ||
			row.condition !== CONDITION_RECURRING ||
			row.recurrenceCount != null
		) {
			continue;
		}
		const list = bySeries.get(row.seriesId) ?? [];
		list.push(row);
		bySeries.set(row.seriesId, list);
	}

	for (const [seriesId, rows] of bySeries) {
		const remaining = await db
			.select({ period: transactions.period, payerId: transactions.payerId })
			.from(transactions)
			.where(
				and(
					eq(transactions.userId, dataOwnerUserId),
					eq(transactions.seriesId, seriesId),
				),
			);

		if (remaining.length === 0) {
			await deleteRecurringSeriesState(dataOwnerUserId, seriesId);
			continue;
		}

		const remainingPeriods = new Set(remaining.map((row) => row.period));
		const skips = rows.map((row) =>
			remainingPeriods.has(row.period as string)
				? skipKeyForPayer(row.period as string, row.payerId)
				: (row.period as string),
		);
		await addRecurringSeriesSkips(dataOwnerUserId, seriesId, skips);
	}
}

/** A série é uma recorrência sem fim (gerada mês a mês)? */
export function isOpenRecurrence(row: {
	condition: string | null;
	recurrenceCount: number | null;
	seriesId: string | null;
}): row is { condition: string; recurrenceCount: null; seriesId: string } {
	return (
		row.condition === CONDITION_RECURRING &&
		row.recurrenceCount == null &&
		Boolean(row.seriesId)
	);
}
