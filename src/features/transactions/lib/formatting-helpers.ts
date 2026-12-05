/**
 * Formatting helpers for displaying lancamento data
 */
import {
	currencyFormatter,
	formatCurrency as formatCurrencyValue,
} from "@/shared/utils/currency";
import { formatDateOnly } from "@/shared/utils/date";
import { formatMonthYearLabel } from "@/shared/utils/period";
import { capitalize } from "@/shared/utils/string";

export { currencyFormatter };

/**
 * Formats a date string to localized format
 * @param value - ISO date string or null
 * @returns Formatted date string or "—"
 * @example formatDate("2024-01-15") => "15/01/2024"
 */
export function formatDate(value?: string | null): string {
	if (!value) return "—";
	return (
		formatDateOnly(value, {
			day: "2-digit",
			month: "2-digit",
			year: "numeric",
		}) ?? "—"
	);
}

/**
 * Formats a period (YYYY-MM) to localized month label
 * @param value - Period string (YYYY-MM) or null
 * @returns Formatted period string or "—"
 * @example formatPeriod("2024-01") => "Janeiro 2024"
 */
export function formatPeriod(value?: string | null): string {
	if (!value) return "—";
	try {
		return formatMonthYearLabel(value);
	} catch {
		return value;
	}
}

/**
 * Formats a condition string with proper capitalization
 * @param value - Condition string or null
 * @returns Formatted condition string or "—"
 * @example formatCondition("vista") => "À vista"
 */
export function formatCondition(value?: string | null): string {
	if (!value) return "—";
	if (value.toLowerCase() === "vista") return "À vista";
	return capitalize(value);
}

/**
 * Formats currency value
 * @param value - Numeric value
 * @returns Formatted currency string
 * @example formatCurrency(1234.56) => "R$ 1.234,56"
 */
export function formatCurrency(value: number): string {
	return formatCurrencyValue(value);
}

const PAYER_EMPTY_LABEL = "Sem pessoa";

export function resolvePayerLabel(name?: string | null): string {
	return name?.trim() || PAYER_EMPTY_LABEL;
}

/** Primeiro nome para exibição compacta; mantém o fallback completo ("Sem pessoa"). */
export function getPayerDisplayName(name?: string | null): string {
	const label = resolvePayerLabel(name);
	if (!name?.trim()) return label;
	return label.split(/\s+/)[0] ?? label;
}

/**
 * Rótulo "Venc. …" para boleto, ou `null` quando ele não informaria nada.
 *
 * A lista agrupa os lançamentos por `purchaseDate`, e boleto em aberto grava o
 * vencimento nessa mesma data — o selo repetiria o cabeçalho do dia em que a
 * linha já está. Ele só diz algo quando as duas datas divergem, que é o caso do
 * boleto já pago: a linha vai para o dia do pagamento e o vencimento é outro.
 */
export function resolveBoletoDueDateLabel(
	{
		paymentMethod,
		dueDate,
		purchaseDate,
	}: {
		paymentMethod: string;
		dueDate: string | null | undefined;
		purchaseDate: string | null | undefined;
	},
	formatDate: (value: string) => string,
): string | null {
	if (paymentMethod !== "Boleto" || !dueDate) return null;
	if (dueDate.slice(0, 10) === purchaseDate?.slice(0, 10)) return null;
	return `Venc. ${formatDate(dueDate)}`;
}
