"use server";

import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { z } from "zod";
import {
	attachments,
	recurringSeries,
	transactionAttachments,
	transactions,
} from "@/db/schema";
import { handleActionError } from "@/shared/lib/actions/helpers";
import { getUser } from "@/shared/lib/auth/server";
import { db } from "@/shared/lib/db";
import {
	assertFinancialEditAccess,
	assertFinancialReadAccess,
} from "@/shared/lib/payers/financial-access";
import { uuidSchema } from "@/shared/lib/schemas/common";
import type { ActionResult } from "@/shared/lib/types/actions";
import { getTodayInfo, toDateOnlyString } from "@/shared/utils/date";
import {
	buildPeriodRange,
	comparePeriods,
	getPreviousPeriod,
} from "@/shared/utils/period";
import {
	CONDITION_RECURRING,
	recurringPayerKey,
	setRecurringSeriesEndPeriod,
} from "../lib/recurring-series";
import { cleanupAttachmentsAfterTransactionDelete } from "./attachments";
import { revalidate } from "./core";

const periodSchema = z
	.string()
	.trim()
	.regex(/^\d{4}-(0[1-9]|1[0-2])$/, "Use o período no formato YYYY-MM.");

const endRecurringSeriesSchema = z.object({
	id: uuidSchema("Série ou lançamento"),
	lastPeriod: periodSchema.optional(),
});

export type EndRecurringSeriesInput = z.infer<typeof endRecurringSeriesSchema>;

export type EndRecurringSeriesResult = {
	seriesId: string;
	name: string;
	lastPeriod: string;
	removedCount: number;
	removedPeriods: string[];
	/** Lançamentos pagos depois do último mês: mantidos como histórico. */
	keptSettledAfterEnd: number;
};

/** Aceita o id da série ou de qualquer lançamento dela. */
async function resolveSeriesId(
	dataOwnerUserId: string,
	id: string,
): Promise<string | null> {
	const byTransaction = await db.query.transactions.findFirst({
		columns: { seriesId: true },
		where: and(
			eq(transactions.id, id),
			eq(transactions.userId, dataOwnerUserId),
		),
	});
	if (byTransaction) return byTransaction.seriesId ?? null;

	const bySeries = await db.query.transactions.findFirst({
		columns: { seriesId: true },
		where: and(
			eq(transactions.seriesId, id),
			eq(transactions.userId, dataOwnerUserId),
		),
	});
	return bySeries?.seriesId ?? null;
}

/**
 * Encerra uma série recorrente: grava o último mês (o gerador nunca mais cria
 * lançamentos depois dele) e exclui só os lançamentos não pagos posteriores.
 * Lançamentos pagos ficam como histórico.
 */
export async function endRecurringSeriesAction(
	input: EndRecurringSeriesInput,
): Promise<ActionResult<EndRecurringSeriesResult>> {
	try {
		const user = await getUser();
		const { dataOwnerUserId } = await assertFinancialEditAccess(user.id);
		const data = endRecurringSeriesSchema.parse(input);

		const seriesId = await resolveSeriesId(dataOwnerUserId, data.id);
		if (!seriesId) {
			return {
				success: false,
				error:
					"Série não encontrada (ou o lançamento não faz parte de uma série).",
			};
		}

		const rows = await db.query.transactions.findMany({
			columns: {
				id: true,
				name: true,
				period: true,
				isSettled: true,
				condition: true,
				recurrenceCount: true,
			},
			where: and(
				eq(transactions.userId, dataOwnerUserId),
				eq(transactions.seriesId, seriesId),
			),
		});

		if (!rows.some((row) => row.condition === CONDITION_RECURRING)) {
			return {
				success: false,
				error:
					"Esta série não é recorrente (parcelamentos não são encerrados por aqui).",
			};
		}

		const lastPeriod =
			data.lastPeriod ?? getPreviousPeriod(getTodayInfo().period);
		const afterEnd = rows.filter(
			(row) => comparePeriods(row.period, lastPeriod) > 0,
		);
		const toRemove = afterEnd.filter((row) => !row.isSettled);
		const keptSettledAfterEnd = afterEnd.length - toRemove.length;
		const removeIds = toRemove.map((row) => row.id);

		const linkedAttachments =
			removeIds.length > 0
				? await db
						.select({ id: attachments.id, fileKey: attachments.fileKey })
						.from(transactionAttachments)
						.innerJoin(
							attachments,
							eq(transactionAttachments.attachmentId, attachments.id),
						)
						.where(inArray(transactionAttachments.transactionId, removeIds))
				: [];

		// Série com quantidade definida: ajusta o total para bater com o novo fim.
		const firstPeriod = rows
			.map((row) => row.period)
			.sort(comparePeriods)[0] as string;
		const hasFixedCount = rows.some((row) => row.recurrenceCount != null);
		const newCount =
			comparePeriods(lastPeriod, firstPeriod) >= 0
				? buildPeriodRange(firstPeriod, lastPeriod).length
				: null;

		await db.transaction(async (tx: typeof db) => {
			if (removeIds.length > 0) {
				await tx
					.delete(transactions)
					.where(
						and(
							inArray(transactions.id, removeIds),
							eq(transactions.userId, dataOwnerUserId),
						),
					);
			}
			if (hasFixedCount && newCount != null) {
				await tx
					.update(transactions)
					.set({ recurrenceCount: newCount })
					.where(
						and(
							eq(transactions.userId, dataOwnerUserId),
							eq(transactions.seriesId, seriesId),
							isNotNull(transactions.recurrenceCount),
						),
					);
			}
			await setRecurringSeriesEndPeriod(
				dataOwnerUserId,
				seriesId,
				lastPeriod,
				tx,
			);
		});

		await cleanupAttachmentsAfterTransactionDelete(
			linkedAttachments,
			dataOwnerUserId,
		);

		revalidate(user.id);

		const name = rows[0]?.name ?? "";
		const removedPeriods = [...new Set(toRemove.map((row) => row.period))].sort(
			comparePeriods,
		);
		const keptNote =
			keptSettledAfterEnd > 0
				? ` ${keptSettledAfterEnd} lançamento(s) pago(s) depois desse mês foram mantidos.`
				: "";

		return {
			success: true,
			message: `Série "${name}" encerrada em ${lastPeriod}. ${toRemove.length} lançamento(s) futuro(s) não pago(s) removido(s).${keptNote}`,
			data: {
				seriesId,
				name,
				lastPeriod,
				removedCount: toRemove.length,
				removedPeriods,
				keptSettledAfterEnd,
			},
		};
	} catch (error) {
		return handleActionError(error) as ActionResult<EndRecurringSeriesResult>;
	}
}

const listRecurringSeriesSchema = z.object({
	status: z.enum(["active", "ended", "all"]).default("all"),
});

export type RecurringSeriesSummary = {
	seriesId: string;
	name: string;
	status: "ativa" | "encerrada";
	/** Sem fim (gerada mês a mês) ou com quantidade de meses definida. */
	kind: "sem_fim" | "quantidade_definida";
	firstPeriod: string;
	/** Último mês da série; null = sem fim. */
	lastPeriod: string | null;
	/** Último mês que já tem lançamento criado. */
	lastMaterializedPeriod: string;
	skippedPeriods: string[];
	occurrences: number;
	settledOccurrences: number;
	/** Valores usados nos próximos meses gerados (modelo vigente). */
	template: Array<{
		payerId: string | null;
		fromPeriod: string;
		name: string;
		amount: number;
		transactionType: string;
		paymentMethod: string;
		accountId: string | null;
		cardId: string | null;
		categoryId: string | null;
		dayOfMonth: number | null;
	}>;
};

/** Lista as séries recorrentes com modelo vigente, status e último mês. */
export async function listRecurringSeriesAction(
	input: z.input<typeof listRecurringSeriesSchema> = {},
): Promise<RecurringSeriesSummary[]> {
	const user = await getUser();
	const { dataOwnerUserId } = await assertFinancialReadAccess(user.id);
	const { status } = listRecurringSeriesSchema.parse(input);

	const [rows, states] = await Promise.all([
		db.query.transactions.findMany({
			columns: {
				id: true,
				seriesId: true,
				name: true,
				amount: true,
				period: true,
				isSettled: true,
				recurrenceCount: true,
				transactionType: true,
				paymentMethod: true,
				accountId: true,
				cardId: true,
				categoryId: true,
				payerId: true,
				purchaseDate: true,
			},
			where: and(
				eq(transactions.userId, dataOwnerUserId),
				eq(transactions.condition, CONDITION_RECURRING),
				isNotNull(transactions.seriesId),
			),
		}),
		db
			.select()
			.from(recurringSeries)
			.where(eq(recurringSeries.userId, dataOwnerUserId)),
	]);

	const stateById = new Map(states.map((state) => [state.seriesId, state]));
	const bySeries = new Map<string, typeof rows>();
	for (const row of rows) {
		const list = bySeries.get(row.seriesId as string) ?? [];
		list.push(row);
		bySeries.set(row.seriesId as string, list);
	}

	const currentPeriod = getTodayInfo().period;
	const result: RecurringSeriesSummary[] = [];

	for (const [seriesId, seriesRows] of bySeries) {
		seriesRows.sort((a, b) => comparePeriods(a.period, b.period));
		const first = seriesRows[0];
		const last = seriesRows[seriesRows.length - 1];
		if (!first || !last) continue;

		const state = stateById.get(seriesId);
		const isOpen = seriesRows.every((row) => row.recurrenceCount == null);
		const lastPeriod = state?.endPeriod ?? (isOpen ? null : last.period);
		const seriesStatus =
			lastPeriod && comparePeriods(lastPeriod, currentPeriod) < 0
				? "encerrada"
				: "ativa";
		if (status === "active" && seriesStatus !== "ativa") continue;
		if (status === "ended" && seriesStatus !== "encerrada") continue;

		// Modelo: o do primeiro mês por pessoa, sobreposto pelo modelo gravado.
		const anchors = new Map<string, (typeof seriesRows)[number]>();
		for (const row of seriesRows) {
			if (row.period !== first.period) continue;
			const key = recurringPayerKey(row.payerId);
			if (!anchors.has(key)) anchors.set(key, row);
		}
		const template = [...anchors.entries()].map(([key, anchor]) => {
			const override = state?.templates?.[key];
			const purchaseDate = override
				? override.purchaseDate
				: toDateOnlyString(anchor.purchaseDate);
			return {
				payerId:
					override?.payerId !== undefined ? override.payerId : anchor.payerId,
				fromPeriod: override?.fromPeriod ?? anchor.period,
				name: override?.name ?? anchor.name,
				amount: Math.abs(Number(override?.amount ?? anchor.amount)),
				transactionType: override?.transactionType ?? anchor.transactionType,
				paymentMethod: override?.paymentMethod ?? anchor.paymentMethod,
				accountId: override ? override.accountId : anchor.accountId,
				cardId: override ? override.cardId : anchor.cardId,
				categoryId: override ? override.categoryId : anchor.categoryId,
				dayOfMonth: purchaseDate ? Number(purchaseDate.slice(8, 10)) : null,
			};
		});

		result.push({
			seriesId,
			name: template[0]?.name ?? last.name,
			status: seriesStatus,
			kind: isOpen ? "sem_fim" : "quantidade_definida",
			firstPeriod: first.period,
			lastPeriod,
			lastMaterializedPeriod: last.period,
			skippedPeriods: state?.skippedPeriods ?? [],
			occurrences: seriesRows.length,
			settledOccurrences: seriesRows.filter((row) => row.isSettled).length,
			template,
		});
	}

	return result.sort((a, b) => a.name.localeCompare(b.name, "pt-BR"));
}
