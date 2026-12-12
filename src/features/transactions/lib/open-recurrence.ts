import { randomUUID } from "node:crypto";
import { and, eq, isNotNull, isNull } from "drizzle-orm";
import type { RecurringSeriesTemplate } from "@/db/schema";
import { transactions } from "@/db/schema";
import { db } from "@/shared/lib/db";
import { addMonthsToDate, parseLocalDateString } from "@/shared/utils/date";
import {
	buildPeriodRange,
	comparePeriods,
	parsePeriod,
} from "@/shared/utils/period";
import {
	CONDITION_RECURRING,
	isPeriodSkipped,
	loadRecurringSeriesState,
	recurringPayerKey,
} from "./recurring-series";

/** Evita materializar a mesma série em paralelo no mesmo processo. */
const materializeSeriesLocks = new Map<string, Promise<void>>();

type RecurrenceTemplate = {
	id: string;
	payerId: string | null;
	period: string | null;
	purchaseDate: Date | null;
	dueDate: Date | null;
	isSettled: boolean | null;
	name: string;
	transactionType: string;
	condition: string;
	paymentMethod: string;
	note: string | null;
	accountId: string | null;
	cardId: string | null;
	categoryId: string | null;
	amount: string;
	boletoPaymentDate: Date | null;
	isDivided: boolean | null;
	splitGroupId: string | null;
};

function getPeriodOffset(basePeriod: string, targetPeriod: string): number {
	const base = parsePeriod(basePeriod);
	const target = parsePeriod(targetPeriod);
	return (target.year - base.year) * 12 + (target.month - base.month);
}

function recurrencePayerKey(
	payerId: string | null,
	templateId: string,
): string {
	return payerId ?? templateId;
}

/** Uma ocorrência por pessoa na âncora — evita amplificar duplicatas históricas. */
export function dedupeRecurrenceTemplatesByPayer<T extends RecurrenceTemplate>(
	rows: T[],
): T[] {
	const byPayer = new Map<string, T>();

	for (const row of rows) {
		const key = recurrencePayerKey(row.payerId, row.id);
		if (!byPayer.has(key)) {
			byPayer.set(key, row);
		}
	}

	return [...byPayer.values()];
}

export function buildOpenRecurrenceRowsToInsert(params: {
	dataOwnerUserId: string;
	seriesId: string;
	anchorPeriod: string;
	period: string;
	anchorTemplates: RecurrenceTemplate[];
	existingAtPeriod: RecurrenceTemplate[];
	isSplitSeries: boolean;
	/** Exceções da série ("YYYY-MM" ou "YYYY-MM:<pessoa>"). */
	skippedPeriods?: readonly string[];
	/** Modelo vigente por pessoa (gravado em edições "daqui para frente"). */
	templateOverrides?: Record<string, RecurringSeriesTemplate> | null;
}): Array<typeof transactions.$inferInsert> {
	const {
		dataOwnerUserId,
		seriesId,
		anchorPeriod,
		period,
		anchorTemplates,
		existingAtPeriod,
		isSplitSeries,
		skippedPeriods,
		templateOverrides,
	} = params;

	if (isPeriodSkipped(skippedPeriods, period)) {
		return [];
	}

	const templates = dedupeRecurrenceTemplatesByPayer(anchorTemplates);
	const existingPayerKeys = new Set(
		existingAtPeriod.map((row) => recurrencePayerKey(row.payerId, row.id)),
	);

	if (existingPayerKeys.size >= templates.length) {
		return [];
	}

	const offset = getPeriodOffset(anchorPeriod, period);
	const splitGroupId = isSplitSeries && offset > 0 ? randomUUID() : null;
	const rowsToInsert: Array<typeof transactions.$inferInsert> = [];
	const scheduledPayerKeys = new Set(existingPayerKeys);

	for (const template of templates) {
		const payerKey = recurrencePayerKey(template.payerId, template.id);
		if (scheduledPayerKeys.has(payerKey)) {
			continue;
		}
		if (isPeriodSkipped(skippedPeriods, period, template.payerId)) {
			continue;
		}

		const override =
			templateOverrides?.[recurringPayerKey(template.payerId)] ?? null;
		const activeOverride =
			override && comparePeriods(period, override.fromPeriod) >= 0
				? override
				: null;
		const payerId =
			activeOverride && activeOverride.payerId !== undefined
				? activeOverride.payerId
				: template.payerId;
		if (
			payerId !== template.payerId &&
			(scheduledPayerKeys.has(recurrencePayerKey(payerId, template.id)) ||
				isPeriodSkipped(skippedPeriods, period, payerId))
		) {
			continue;
		}
		const source = activeOverride
			? {
					...template,
					name: activeOverride.name,
					amount: activeOverride.amount,
					transactionType: activeOverride.transactionType,
					paymentMethod: activeOverride.paymentMethod,
					accountId: activeOverride.accountId,
					cardId: activeOverride.cardId,
					categoryId: activeOverride.categoryId,
					note: activeOverride.note,
				}
			: template;
		const dateOffset = activeOverride
			? getPeriodOffset(activeOverride.fromPeriod, period)
			: offset;
		const basePurchaseDate = activeOverride?.purchaseDate
			? parseLocalDateString(activeOverride.purchaseDate)
			: template.purchaseDate;
		const baseDueDate = activeOverride
			? activeOverride.dueDate
				? parseLocalDateString(activeOverride.dueDate)
				: null
			: template.dueDate;

		const purchaseDateValue = basePurchaseDate
			? addMonthsToDate(basePurchaseDate, dateOffset)
			: null;
		if (!purchaseDateValue) {
			continue;
		}
		const dueDate = baseDueDate
			? addMonthsToDate(baseDueDate, dateOffset)
			: null;
		const settled = offset === 0 ? template.isSettled : false;

		rowsToInsert.push({
			userId: dataOwnerUserId,
			seriesId,
			name: source.name,
			transactionType: source.transactionType,
			condition: template.condition,
			paymentMethod: source.paymentMethod,
			note: source.note,
			accountId: source.accountId,
			cardId: source.cardId,
			categoryId: source.categoryId,
			amount: source.amount,
			payerId,
			purchaseDate: purchaseDateValue,
			period,
			isSettled: settled,
			recurrenceCount: null,
			installmentCount: null,
			currentInstallment: null,
			dueDate,
			boletoPaymentDate:
				source.paymentMethod === "Boleto" && settled
					? template.boletoPaymentDate
					: null,
			isDivided: template.isDivided ?? false,
			isAnticipated: false,
			splitGroupId: offset === 0 ? template.splitGroupId : splitGroupId,
		});
		scheduledPayerKeys.add(payerKey);
	}

	return rowsToInsert;
}

type SeriesState = {
	endPeriod: string | null;
	skippedPeriods: string[];
	templates: Record<string, RecurringSeriesTemplate> | null;
};

async function materializeOpenRecurrenceSeries(
	dataOwnerUserId: string,
	seriesId: string,
	requestedPeriod: string,
	state: SeriesState | null,
): Promise<void> {
	// Série encerrada: nunca gera nada depois do último mês.
	const targetPeriod =
		state?.endPeriod && comparePeriods(requestedPeriod, state.endPeriod) > 0
			? state.endPeriod
			: requestedPeriod;

	const lockKey = `${dataOwnerUserId}:${seriesId}`;
	const inflight = materializeSeriesLocks.get(lockKey);
	if (inflight) {
		await inflight;
		return;
	}

	const work = (async () => {
		const seriesTransactions = await db.query.transactions.findMany({
			where: and(
				eq(transactions.userId, dataOwnerUserId),
				eq(transactions.seriesId, seriesId),
				eq(transactions.condition, CONDITION_RECURRING),
				isNull(transactions.recurrenceCount),
			),
		});

		if (seriesTransactions.length === 0) {
			return;
		}

		let anchorPeriod = seriesTransactions[0]?.period ?? null;
		for (const row of seriesTransactions) {
			if (!row.period) continue;
			if (!anchorPeriod || comparePeriods(row.period, anchorPeriod) < 0) {
				anchorPeriod = row.period;
			}
		}

		if (!anchorPeriod || comparePeriods(targetPeriod, anchorPeriod) < 0) {
			return;
		}

		const anchorTemplates = seriesTransactions.filter(
			(row) => row.period === anchorPeriod,
		);
		const isSplitSeries = anchorTemplates.some((row) => row.splitGroupId);
		const knownRows = [...seriesTransactions];

		for (const period of buildPeriodRange(anchorPeriod, targetPeriod)) {
			const existingAtPeriod = knownRows.filter((row) => row.period === period);
			const rowsToInsert = buildOpenRecurrenceRowsToInsert({
				dataOwnerUserId,
				seriesId,
				anchorPeriod,
				period,
				anchorTemplates,
				existingAtPeriod,
				isSplitSeries,
				skippedPeriods: state?.skippedPeriods,
				templateOverrides: state?.templates,
			});

			if (rowsToInsert.length === 0) {
				continue;
			}

			const inserted = await db
				.insert(transactions)
				.values(rowsToInsert)
				.returning();
			knownRows.push(...inserted);
		}
	})();

	materializeSeriesLocks.set(lockKey, work);
	try {
		await work;
	} finally {
		materializeSeriesLocks.delete(lockKey);
	}
}

/**
 * Materializa ocorrências de séries recorrentes abertas (recurrenceCount null)
 * do mês inicial até o período solicitado.
 */
export async function ensureOpenRecurrenceInstancesForPeriod(
	dataOwnerUserId: string,
	targetPeriod: string,
): Promise<void> {
	if (!/^\d{4}-\d{2}$/.test(targetPeriod)) {
		return;
	}

	const seriesRows = await db
		.selectDistinct({ seriesId: transactions.seriesId })
		.from(transactions)
		.where(
			and(
				eq(transactions.userId, dataOwnerUserId),
				eq(transactions.condition, CONDITION_RECURRING),
				isNull(transactions.recurrenceCount),
				isNotNull(transactions.seriesId),
			),
		);

	const seriesIds = seriesRows
		.map((row) => row.seriesId)
		.filter((id): id is string => Boolean(id));

	const states = await loadRecurringSeriesState(dataOwnerUserId, seriesIds);

	for (const seriesId of seriesIds) {
		const state = states.get(seriesId) ?? null;
		await materializeOpenRecurrenceSeries(
			dataOwnerUserId,
			seriesId,
			targetPeriod,
			state,
		);
	}
}
