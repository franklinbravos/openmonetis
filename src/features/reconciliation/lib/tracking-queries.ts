import { and, desc, eq, gte, inArray, lte } from "drizzle-orm";
import {
	cards,
	financialAccounts,
	importBatches,
	reconciliationSessions,
	transactions,
} from "@/db/schema";
import { fetchInvoiceData } from "@/features/invoices/queries";
import {
	MANUAL_RECONCILIATION_SOURCE,
	RECONCILIATION_STATUSES,
} from "@/features/reconciliation/lib/constants";
import { buildImportLandingHref } from "@/features/transactions/lib/import-continue-href";
import { db } from "@/shared/lib/db";
import {
	buildCoveragePeriods,
	type CoverageBatch,
	type CoverageCellState,
	RECONCILIATION_TOLERANCE,
	type ReconciliationVerdict,
	resolveBatchCoveredPeriods,
	resolveCoverageCellState,
	resolveInvoiceClosingDate,
	resolveInvoiceVerdict,
} from "@/shared/lib/import/document-coverage";
import { getFinancialDataOwnerId } from "@/shared/lib/payers/financial-context";
import {
	getTodayDateString,
	parseLocalDateString,
	toDateOnlyString,
} from "@/shared/utils/date";
import {
	comparePeriods,
	formatPeriodForUrl,
	getCurrentPeriod,
	getPeriodPurchaseDateBounds,
} from "@/shared/utils/period";

export type TrackingFile = {
	id: string;
	fileName: string;
	imported: boolean;
	createdAt: string;
};

export type TrackingCell = {
	period: string;
	state: CoverageCellState;
	files: TrackingFile[];
	/** Comparação automática da fatura (cartões com total no arquivo). */
	invoiceCheck: { appTotal: number; bankTotal: number } | null;
	/** Marcado como conciliado à mão (pode ser desmarcado). */
	markedReconciled: boolean;
	/** Diferença da última sessão de conciliação aplicada, se houver. */
	sessionDifference: number | null;
	viewHref: string;
	uploadHref: string;
	closingDate: string | null;
};

export type TrackingRow = {
	id: string;
	kind: "card" | "account";
	name: string;
	logo: string | null;
	cells: TrackingCell[];
};

export type ReconciliationTrackingData = {
	periods: string[];
	currentPeriod: string;
	rows: TrackingRow[];
	summary: Record<CoverageCellState, number>;
};

export const TRACKING_MONTHS = 12;

const toIso = (value: Date | string) =>
	value instanceof Date ? value.toISOString() : String(value);

type BatchRow = CoverageBatch & {
	attachmentId: string | null;
	sourceInvoiceTotal: string | number | null;
};

export async function fetchReconciliationTracking(
	userId: string,
	endPeriod: string,
	months = TRACKING_MONTHS,
): Promise<ReconciliationTrackingData> {
	const dataOwnerUserId = await getFinancialDataOwnerId(userId);
	const periods = buildCoveragePeriods(endPeriod, months);
	const currentPeriod = getCurrentPeriod();
	const today = getTodayDateString();

	const [
		cardRows,
		accountRows,
		batchRows,
		cardActivity,
		accountActivity,
		sessionRows,
	] = await Promise.all([
		db.query.cards.findMany({ where: eq(cards.userId, dataOwnerUserId) }),
		db.query.financialAccounts.findMany({
			where: eq(financialAccounts.userId, dataOwnerUserId),
		}),
		db.query.importBatches.findMany({
			columns: {
				id: true,
				sourceFileName: true,
				status: true,
				invoicePeriod: true,
				cardId: true,
				accountId: true,
				attachmentId: true,
				sourceInvoiceTotal: true,
				createdAt: true,
			},
			where: eq(importBatches.userId, dataOwnerUserId),
		}) as Promise<BatchRow[]>,
		// Uma consulta por mês: o distinct é feito depois da leitura e o
		// PostgREST corta em 1.000 linhas — um ano inteiro de uma vez perdia
		// os primeiros meses.
		Promise.all(
			periods.map((period) =>
				db
					.selectDistinct({
						cardId: transactions.cardId,
						period: transactions.period,
					})
					.from(transactions)
					.where(
						and(
							eq(transactions.userId, dataOwnerUserId),
							eq(transactions.period, period),
						),
					),
			),
		).then((chunks) => chunks.flat()),
		Promise.all(
			periods.map((period) => {
				const bounds = getPeriodPurchaseDateBounds(period);
				return db
					.selectDistinct({
						accountId: transactions.accountId,
						purchaseDate: transactions.purchaseDate,
					})
					.from(transactions)
					.where(
						and(
							eq(transactions.userId, dataOwnerUserId),
							gte(
								transactions.purchaseDate,
								parseLocalDateString(bounds.start),
							),
							lte(transactions.purchaseDate, parseLocalDateString(bounds.end)),
						),
					);
			}),
		).then((chunks) => chunks.flat()),
		db.query.reconciliationSessions.findMany({
			columns: {
				targetType: true,
				targetId: true,
				period: true,
				sourceType: true,
				difference: true,
				status: true,
				updatedAt: true,
			},
			where: and(
				eq(reconciliationSessions.userId, dataOwnerUserId),
				eq(reconciliationSessions.status, RECONCILIATION_STATUSES.APPLIED),
				inArray(reconciliationSessions.period, periods),
			),
			orderBy: desc(reconciliationSessions.updatedAt),
		}),
	]);

	const cardActive = new Set(
		cardActivity
			.filter((row) => row.cardId)
			.map((row) => `${row.cardId}|${row.period}`),
	);
	const accountActive = new Set(
		accountActivity
			.filter((row) => row.accountId && row.purchaseDate)
			.map(
				(row) =>
					`${row.accountId}|${toDateOnlyString(row.purchaseDate)?.slice(0, 7)}`,
			),
	);

	const batchesByKey = new Map<string, BatchRow[]>();
	for (const row of batchRows) {
		const ownerId = row.cardId ?? row.accountId;
		if (!row.attachmentId || !ownerId) continue;
		for (const period of resolveBatchCoveredPeriods(row)) {
			const key = `${ownerId}|${period}`;
			batchesByKey.set(key, [...(batchesByKey.get(key) ?? []), row]);
		}
	}

	// Última sessão aplicada por alvo + mês (a lista já vem da mais recente).
	const sessionByKey = new Map<string, (typeof sessionRows)[number]>();
	for (const session of sessionRows) {
		const key = `${session.targetId}|${session.period}`;
		if (!sessionByKey.has(key)) sessionByKey.set(key, session);
	}

	const sessionVerdict = (
		key: string,
	): {
		verdict: ReconciliationVerdict;
		manual: boolean;
		difference: number | null;
	} => {
		const session = sessionByKey.get(key);
		if (!session) return { verdict: null, manual: false, difference: null };
		const manual = session.sourceType === MANUAL_RECONCILIATION_SOURCE;
		const difference =
			session.difference == null ? null : Number(session.difference);
		if (manual) return { verdict: "reconciled", manual, difference: 0 };
		if (difference == null)
			return { verdict: null, manual: false, difference: null };
		return {
			verdict:
				Math.abs(difference) < RECONCILIATION_TOLERANCE
					? "reconciled"
					: "divergent",
			manual: false,
			difference,
		};
	};

	const toFiles = (batches: BatchRow[]): TrackingFile[] =>
		[...batches]
			.sort((a, b) => toIso(b.createdAt).localeCompare(toIso(a.createdAt)))
			.map((batch) => ({
				id: batch.id,
				fileName: batch.sourceFileName,
				imported: batch.status === "imported",
				createdAt: toIso(batch.createdAt),
			}));

	const rows: TrackingRow[] = [];

	for (const card of cardRows) {
		const cells = await Promise.all(
			periods.map(async (period): Promise<TrackingCell> => {
				const key = `${card.id}|${period}`;
				const batches = batchesByKey.get(key) ?? [];
				const closingDate = resolveInvoiceClosingDate(
					period,
					card.closingDay,
					card.dueDay,
				);
				const session = sessionVerdict(key);

				// Conferência automática: total do arquivo × total da fatura no app.
				const bankTotal = batches
					.map((batch) =>
						batch.sourceInvoiceTotal == null
							? null
							: Number(batch.sourceInvoiceTotal),
					)
					.find((total) => total != null && total > 0);
				let invoiceCheck: TrackingCell["invoiceCheck"] = null;
				let invoiceVerdict: ReconciliationVerdict = null;
				if (bankTotal != null) {
					const invoice = await fetchInvoiceData(userId, card.id, period);
					invoiceCheck = {
						appTotal: Math.abs(invoice.totalAmount),
						bankTotal,
					};
					invoiceVerdict = resolveInvoiceVerdict(
						invoice.totalAmount,
						bankTotal,
					);
				}

				return {
					period,
					state: resolveCoverageCellState({
						batches,
						hasActivity: cardActive.has(key),
						isOpen: closingDate ? closingDate > today : false,
						reconciliation: session.verdict ?? invoiceVerdict,
					}),
					files: toFiles(batches),
					invoiceCheck,
					markedReconciled: session.manual,
					sessionDifference: session.manual ? null : session.difference,
					viewHref: `/cards/${card.id}/invoice?periodo=${formatPeriodForUrl(period)}`,
					uploadHref: buildImportLandingHref({
						cardId: card.id,
						invoicePeriod: period,
					}),
					closingDate,
				};
			}),
		);
		rows.push({
			id: card.id,
			kind: "card",
			name: card.name,
			logo: card.logo,
			cells,
		});
	}

	for (const account of accountRows) {
		const cells = periods.map((period): TrackingCell => {
			const key = `${account.id}|${period}`;
			const batches = batchesByKey.get(key) ?? [];
			const session = sessionVerdict(key);
			return {
				period,
				state: resolveCoverageCellState({
					batches,
					// Conta que já teve movimento antes e "parou" num mês passado
					// quase sempre está desatualizada, não vazia: o extrato existe.
					hasActivity:
						accountActive.has(key) ||
						periods.some(
							(earlier) =>
								comparePeriods(earlier, period) < 0 &&
								accountActive.has(`${account.id}|${earlier}`),
						),
					isOpen: comparePeriods(period, currentPeriod) >= 0,
					reconciliation: session.verdict,
				}),
				files: toFiles(batches),
				invoiceCheck: null,
				markedReconciled: session.manual,
				sessionDifference: session.manual ? null : session.difference,
				viewHref: `/accounts/${account.id}/statement?periodo=${formatPeriodForUrl(period)}`,
				uploadHref: buildImportLandingHref({
					accountId: account.id,
					invoicePeriod: period,
				}),
				closingDate: null,
			};
		});
		rows.push({
			id: account.id,
			kind: "account",
			name: account.name,
			logo: account.logo,
			cells,
		});
	}

	const isActive = (row: TrackingRow) => {
		const status =
			row.kind === "card"
				? cardRows.find((card) => card.id === row.id)?.status
				: accountRows.find((account) => account.id === row.id)?.status;
		return status === "Ativo" || status === "Ativa";
	};
	// Conta ou cartão inativo saiu do acompanhamento: só aparece se já tiver
	// arquivo guardado ou conferência. Movimento sozinho ("falta o arquivo",
	// "em aberto") não basta — conta de passagem nunca terá extrato.
	const HIDDEN_WHEN_INACTIVE = new Set<CoverageCellState>([
		"empty",
		"open",
		"missing",
	]);
	const visibleRows = rows.filter(
		(row) =>
			isActive(row) ||
			row.cells.some((cell) => !HIDDEN_WHEN_INACTIVE.has(cell.state)),
	);

	const summary = {
		reconciled: 0,
		divergent: 0,
		imported: 0,
		stored: 0,
		missing: 0,
		open: 0,
		empty: 0,
	} satisfies Record<CoverageCellState, number>;
	for (const row of visibleRows)
		for (const cell of row.cells) summary[cell.state] += 1;

	return { periods, currentPeriod, rows: visibleRows, summary };
}
