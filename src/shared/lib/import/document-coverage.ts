import { addMonthsToPeriod, comparePeriods } from "@/shared/utils/period";

/**
 * Conferência de documentos: para cada cartão/conta e mês, se o arquivo da
 * fatura ou do extrato está guardado no histórico de importações.
 *
 * - `reconciled`: conferido com o banco (total da fatura bate com o arquivo,
 *   ou mês marcado como conciliado)
 * - `divergent`: conferido e com diferença entre app e banco
 * - `imported`: arquivo guardado e lançamentos importados a partir dele
 * - `stored`: arquivo guardado, sem lançamentos vinculados (só upload)
 * - `missing`: há movimento no app naquele mês, mas nenhum arquivo
 * - `open`: fatura ainda não fechou / mês do extrato ainda em andamento
 * - `empty`: sem movimento e sem arquivo
 */
export type CoverageCellState =
	| "reconciled"
	| "divergent"
	| "imported"
	| "stored"
	| "missing"
	| "open"
	| "empty";

export type CoverageBatch = {
	id: string;
	sourceFileName: string;
	status: string;
	invoicePeriod: string | null;
	cardId: string | null;
	accountId: string | null;
	createdAt: Date | string;
};

/** Janela de meses terminando em `endPeriod` (inclusive), do mais antigo ao mais novo. */
export function buildCoveragePeriods(endPeriod: string, count: number) {
	return Array.from({ length: count }, (_, index) =>
		addMonthsToPeriod(endPeriod, index - (count - 1)),
	);
}

const PT_MONTHS: Record<string, number> = {
	JAN: 1,
	FEV: 2,
	MAR: 3,
	ABR: 4,
	MAI: 5,
	JUN: 6,
	JUL: 7,
	AGO: 8,
	SET: 9,
	OUT: 10,
	NOV: 11,
	DEZ: 12,
};

const toPeriod = (year: number, month: number) =>
	`${year}-${String(month).padStart(2, "0")}`;

/**
 * Lê o intervalo de datas do nome do arquivo de extrato, nos formatos dos
 * bancos: `Extrato-23-08-2026-a-20-11-2026` (Inter) e
 * `NU_..._01JUL2026_31JUL2026` (Nubank). Sem as duas datas, devolve null.
 */
export function parseStatementRangeFromFileName(
	fileName: string,
): { start: string; end: string } | null {
	const numeric = [
		...fileName.matchAll(/(\d{2})[-_./](\d{2})[-_./](\d{4})/g),
	].map((match) => toPeriod(Number(match[3]), Number(match[2])));

	const textual = [
		...fileName.toUpperCase().matchAll(/(\d{2})([A-Z]{3})(\d{4})/g),
	]
		.filter((match) => PT_MONTHS[match[2] ?? ""])
		.map((match) => toPeriod(Number(match[3]), PT_MONTHS[match[2] ?? ""] ?? 1));

	const dates = numeric.length >= 2 ? numeric : textual;
	if (dates.length < 2) return null;

	const [start, end] = [dates[0] as string, dates[dates.length - 1] as string];
	if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(start)) return null;
	if (!/^\d{4}-(0[1-9]|1[0-2])$/.test(end)) return null;
	return comparePeriods(start, end) <= 0
		? { start, end }
		: { start: end, end: start };
}

/**
 * Meses que um arquivo cobre. Fatura de cartão: o mês da fatura (vencimento).
 * Extrato de conta: o intervalo do nome do arquivo quando houver — um extrato
 * de 23/08 a 20/11 cobre ago, set, out e nov, não só o mês em que foi
 * registrado —, senão o mês registrado no lote.
 */
export function resolveBatchCoveredPeriods(batch: CoverageBatch): string[] {
	if (batch.accountId && !batch.cardId) {
		const range = parseStatementRangeFromFileName(batch.sourceFileName);
		if (range) {
			const periods: string[] = [];
			let cursor = range.start;
			while (comparePeriods(cursor, range.end) <= 0 && periods.length < 24) {
				periods.push(cursor);
				cursor = addMonthsToPeriod(cursor, 1);
			}
			return periods;
		}
	}
	return batch.invoicePeriod ? [batch.invoicePeriod] : [];
}

/**
 * Data (YYYY-MM-DD) em que fecha a fatura de um período (mês do vencimento).
 * Se o vencimento é antes do fechamento no calendário (ex.: fecha 22, vence
 * 1º), o fechamento acontece no mês anterior ao vencimento.
 */
export function resolveInvoiceClosingDate(
	period: string,
	closingDay: string | number | null,
	dueDay: string | number | null,
): string | null {
	const closing = Number.parseInt(String(closingDay ?? ""), 10);
	if (Number.isNaN(closing)) return null;
	const due = Number.parseInt(String(dueDay ?? ""), 10);
	const closingPeriod =
		!Number.isNaN(due) && due < closing
			? addMonthsToPeriod(period, -1)
			: period;
	const [year, month] = closingPeriod.split("-").map(Number) as [
		number,
		number,
	];
	const lastDay = new Date(year, month, 0).getDate();
	return `${closingPeriod}-${String(Math.min(closing, lastDay)).padStart(2, "0")}`;
}

export type ReconciliationVerdict = "reconciled" | "divergent" | null;

export function resolveCoverageCellState(input: {
	batches: CoverageBatch[];
	hasActivity: boolean;
	/** Fatura ainda não fechou, ou mês do extrato ainda em curso. */
	isOpen: boolean;
	/** Resultado da conferência com o banco, quando houver. */
	reconciliation?: ReconciliationVerdict;
}): CoverageCellState {
	if (input.reconciliation) return input.reconciliation;
	if (input.batches.some((batch) => batch.status === "imported")) {
		return "imported";
	}
	if (input.batches.length > 0) return "stored";
	if (input.isOpen) return "open";
	return input.hasActivity ? "missing" : "empty";
}

/** Diferença em reais abaixo da qual app e banco são considerados iguais. */
export const RECONCILIATION_TOLERANCE = 0.005;

/**
 * Veredito de uma fatura de cartão: compara o total do app com o total que
 * veio no arquivo do banco. Sem total no arquivo, não há como afirmar nada.
 */
export function resolveInvoiceVerdict(
	appTotal: number,
	sourceTotal: number | null,
): ReconciliationVerdict {
	if (sourceTotal == null) return null;
	return Math.abs(Math.abs(appTotal) - Math.abs(sourceTotal)) <
		RECONCILIATION_TOLERANCE
		? "reconciled"
		: "divergent";
}
