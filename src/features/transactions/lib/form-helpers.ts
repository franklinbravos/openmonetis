import type { TransactionItem } from "@/features/transactions/components/types";
import { ACCOUNT_AUTO_INVOICE_NOTE_PREFIX } from "@/shared/lib/accounts/constants";
import { readLastTransactionDate } from "@/shared/lib/transaction-last-date";
import {
	compareDateOnly,
	getBusinessDateString,
	getTodayDateString,
} from "@/shared/utils/date";
import { derivePeriodFromDate, getNextPeriod } from "@/shared/utils/period";
import {
	type InstallmentAmountMode,
	PAYMENT_METHODS,
	TRANSACTION_CONDITIONS,
	TRANSACTION_TYPES,
} from "./constants";

/**
 * Derives the fatura period for a credit card purchase based on closing day
 * and due day. The period represents the month the fatura is due (vencimento).
 *
 * Steps:
 * 1. If purchase day >= closing day → the purchase missed this month's closing,
 *    so it enters the NEXT month's billing cycle (+1 month from purchase).
 * 2. Then, if dueDay < closingDay, the due date falls in the month AFTER the
 *    closing month (e.g., closes 22nd, due 1st → closes Mar/22, due Apr/1),
 *    so we add another +1 month.
 *
 * @example
 * // Card closes day 22, due day 1 (dueDay < closingDay → +1 extra)
 * deriveCreditCardPeriod("2026-02-25", "22", "1")  // "2026-04" (missed Feb closing → Mar cycle → due Apr)
 * deriveCreditCardPeriod("2026-02-15", "22", "1")  // "2026-03" (in Feb cycle → due Mar)
 *
 * // Card closes day 5, due day 15 (dueDay >= closingDay → no extra)
 * deriveCreditCardPeriod("2026-02-10", "5", "15")  // "2026-03" (missed Feb closing → Mar cycle → due Mar)
 * deriveCreditCardPeriod("2026-02-05", "5", "15")  // "2026-03" (closing day itself already goes to next cycle)
 * deriveCreditCardPeriod("2026-02-03", "5", "15")  // "2026-02" (in Feb cycle → due Feb)
 */
export function deriveCreditCardPeriod(
	purchaseDate: string,
	closingDay: string | null | undefined,
	dueDay?: string | null | undefined,
): string {
	const basePeriod = derivePeriodFromDate(purchaseDate);
	if (!closingDay) return basePeriod;

	const closingDayNum = Number.parseInt(closingDay, 10);
	if (Number.isNaN(closingDayNum)) return basePeriod;

	const dayPart = purchaseDate.split("-")[2];
	const purchaseDayNum = Number.parseInt(dayPart ?? "1", 10);

	// Start with the purchase month as the billing cycle
	let period = basePeriod;

	// If purchase is on/after closing day, it enters the next billing cycle
	if (purchaseDayNum >= closingDayNum) {
		period = getNextPeriod(period);
	}

	// If due day < closing day, the due date falls in the month after closing
	// (e.g., closes 22nd, due 1st → closing in March means due in April)
	const dueDayNum = Number.parseInt(dueDay ?? "", 10);
	if (!Number.isNaN(dueDayNum) && dueDayNum < closingDayNum) {
		period = getNextPeriod(period);
	}

	return period;
}

/**
 * Período da fatura quitada por um pagamento no extrato de conta.
 *
 * Não reutiliza {@link deriveCreditCardPeriod}: compra depois do fechamento
 * entra na fatura *seguinte*; pagamento depois do fechamento quita a fatura
 * *corrente* (vencimento neste mês), ou a do mês seguinte quando o
 * vencimento cai no início do mês posterior ao fechamento (dueDay < closingDay).
 *
 * @example
 * deriveInvoicePaymentPeriod("2026-08-10", "5", "15")  // "2026-08"
 * deriveInvoicePaymentPeriod("2026-03-25", "22", "1")  // "2026-04"
 */
export function deriveInvoicePaymentPeriod(
	paymentDate: string,
	closingDay: string | null | undefined,
	dueDay?: string | null | undefined,
): string {
	const basePeriod = derivePeriodFromDate(paymentDate);
	if (!closingDay) return basePeriod;

	const closingDayNum = Number.parseInt(closingDay, 10);
	if (Number.isNaN(closingDayNum)) return basePeriod;

	const paymentDayNum = Number.parseInt(paymentDate.split("-")[2] ?? "1", 10);
	const dueDayNum = Number.parseInt(dueDay ?? "", 10);

	let period = basePeriod;

	if (
		!Number.isNaN(dueDayNum) &&
		dueDayNum < closingDayNum &&
		paymentDayNum >= closingDayNum
	) {
		period = getNextPeriod(basePeriod);
	}

	return period;
}

function getPaymentReferenceDate(
	paymentMethod: string,
	purchaseDate: string,
	dueDate: string,
): string {
	if (paymentMethod === "Boleto" && dueDate) {
		return dueDate;
	}

	return purchaseDate;
}

/** Exibe data de pagamento no formulário de boleto quitado. */
export function shouldShowBoletoPaymentDate(
	paymentMethod: string,
	isSettled: boolean | null,
): boolean {
	return paymentMethod === "Boleto" && Boolean(isSettled);
}

function toTransactionDateOnlyString(
	value: string | Date | null | undefined,
): string | null {
	if (!value) return null;
	if (value instanceof Date) {
		if (Number.isNaN(value.getTime())) return null;
		return value.toISOString().slice(0, 10);
	}
	if (typeof value === "string" && value.length >= 10) {
		return value.slice(0, 10);
	}
	return null;
}

/** Data em que o lançamento em conta foi quitado (quando aplicável). */
export function resolveTransactionPaymentDate(input: {
	paymentMethod: string;
	isSettled: boolean | null | undefined;
	purchaseDate: string | Date | null | undefined;
	boletoPaymentDate?: string | Date | null | undefined;
}): string | null {
	if (input.paymentMethod === "Cartão de crédito" || !input.isSettled) {
		return null;
	}

	if (input.paymentMethod === "Boleto") {
		return (
			toTransactionDateOnlyString(input.boletoPaymentDate) ??
			toTransactionDateOnlyString(input.purchaseDate)
		);
	}

	return toTransactionDateOnlyString(input.purchaseDate);
}

/**
 * Lançamentos antigos podem ter sido pagos sem `dueDate` gravado.
 * Para quitados em conta, assume vencimento = data de pagamento.
 */
export function resolveTransactionDueDate(input: {
	dueDate?: string | Date | null | undefined;
	paymentMethod: string;
	isSettled: boolean | null | undefined;
	purchaseDate: string | Date | null | undefined;
	boletoPaymentDate?: string | Date | null | undefined;
}): string | null {
	const dueDate = toTransactionDateOnlyString(input.dueDate);
	if (dueDate) {
		return dueDate;
	}

	return resolveTransactionPaymentDate(input);
}

/**
 * Data gravada em `purchaseDate` para boletos: pagamento quando quitado,
 * vencimento quando ainda em aberto.
 */
export function resolvePurchaseDateForSubmit(
	state: Pick<
		TransactionFormState,
		| "paymentMethod"
		| "purchaseDate"
		| "dueDate"
		| "boletoPaymentDate"
		| "isSettled"
	>,
): string {
	if (state.paymentMethod === "Cartão de crédito") {
		return state.purchaseDate;
	}

	if (state.paymentMethod === "Boleto") {
		if (state.isSettled && state.boletoPaymentDate) {
			return state.boletoPaymentDate;
		}
		if (state.dueDate) {
			return state.dueDate;
		}
		return state.purchaseDate;
	}

	if (state.isSettled && state.purchaseDate) {
		return state.purchaseDate;
	}

	if (state.dueDate) {
		return state.dueDate;
	}

	return state.purchaseDate;
}

/** Pago por padrão só quando a data de referência é hoje ou passado. */
export function getDefaultIsSettled(
	paymentMethod: string,
	purchaseDate: string,
	dueDate = "",
): boolean {
	if (paymentMethod === "Cartão de crédito") {
		return false;
	}

	const referenceDate = getPaymentReferenceDate(
		paymentMethod,
		purchaseDate,
		dueDate,
	);
	if (!referenceDate) {
		return true;
	}

	return compareDateOnly(referenceDate, getBusinessDateString()) <= 0;
}

/**
 * Form state type for lancamento dialog
 */
export type TransactionFormState = {
	purchaseDate: string;
	period: string;
	name: string;
	transactionType: string;
	amount: string;
	condition: string;
	paymentMethod: string;
	payerId: string | undefined;
	secondaryPayerId: string | undefined;
	splitShares: Array<{ payerId: string; amount: string }>;
	isSplit: boolean;
	primarySplitAmount: string;
	secondarySplitAmount: string;
	accountId: string | undefined;
	cardId: string | undefined;
	categoryId: string | undefined;
	installmentCount: string;
	startInstallment: string;
	recurrenceCount: string;
	installmentAmountMode: InstallmentAmountMode;
	dueDate: string;
	boletoPaymentDate: string;
	note: string;
	/** IDs das tags do lançamento. */
	tagIds: string[];
	isSettled: boolean | null;
};

/**
 * Initial state overrides for lancamento form
 */
type TransactionFormOverrides = {
	defaultCardId?: string | null;
	defaultAccountId?: string | null;
	defaultPaymentMethod?: string | null;
	defaultPurchaseDate?: string | null;
	defaultName?: string | null;
	defaultAmount?: string | null;
	defaultTransactionType?: "Despesa" | "Receita";
	isImporting?: boolean;
};

/**
 * Builds initial form state from lancamento data and defaults
 */
export function buildTransactionInitialState(
	transaction?: TransactionItem,
	defaultPayerId?: string | null,
	preferredPeriod?: string,
	overrides?: TransactionFormOverrides,
): TransactionFormState {
	const purchaseDate = transaction?.purchaseDate
		? transaction.purchaseDate.slice(0, 10)
		: (overrides?.defaultPurchaseDate ?? readLastTransactionDate());

	const paymentMethod =
		transaction?.paymentMethod ??
		overrides?.defaultPaymentMethod ??
		PAYMENT_METHODS[0];

	const derivedPeriod = derivePeriodFromDate(purchaseDate);
	const fallbackPeriod =
		preferredPeriod && /^\d{4}-\d{2}$/.test(preferredPeriod)
			? preferredPeriod
			: derivedPeriod;

	// Quando importando, usar valores padrão do usuário logado ao invés dos valores do lançamento original
	const isImporting = overrides?.isImporting ?? false;
	const fallbackPayerId = isImporting
		? (defaultPayerId ?? null)
		: (transaction?.payerId ?? defaultPayerId ?? null);

	const settledBoleto =
		paymentMethod === "Boleto" && (transaction?.isSettled ?? false);
	const boletoPaymentDate =
		transaction?.boletoPaymentDate?.slice(0, 10) ??
		(settledBoleto
			? (transaction?.purchaseDate?.slice(0, 10) ?? getTodayDateString())
			: "");

	// Calcular o valor correto para importação de parcelados
	let amountValue = overrides?.defaultAmount ?? "";
	if (!amountValue && typeof transaction?.amount === "number") {
		let baseAmount = Math.abs(transaction.amount);

		// Se está importando e é parcelado, usar o valor total (parcela * quantidade)
		if (
			isImporting &&
			transaction.condition === "Parcelado" &&
			transaction.installmentCount
		) {
			baseAmount = baseAmount * transaction.installmentCount;
		}

		amountValue = (Math.round(baseAmount * 100) / 100).toFixed(2);
	}

	const resolvedDueDate =
		resolveTransactionDueDate({
			dueDate: transaction?.dueDate,
			paymentMethod,
			isSettled: transaction?.isSettled,
			purchaseDate: transaction?.purchaseDate ?? purchaseDate,
			boletoPaymentDate: transaction?.boletoPaymentDate ?? boletoPaymentDate,
		}) ?? "";

	return {
		purchaseDate,
		period:
			transaction?.period && /^\d{4}-\d{2}$/.test(transaction.period)
				? transaction.period
				: fallbackPeriod,
		name: transaction?.name ?? overrides?.defaultName ?? "",
		transactionType:
			transaction?.transactionType ??
			overrides?.defaultTransactionType ??
			TRANSACTION_TYPES[0],
		amount: amountValue,
		condition: transaction?.condition ?? TRANSACTION_CONDITIONS[0],
		paymentMethod,
		payerId: fallbackPayerId ?? undefined,
		secondaryPayerId: undefined,
		splitShares: [],
		isSplit: false,

		primarySplitAmount: "",
		secondarySplitAmount: "",
		accountId:
			paymentMethod === "Cartão de crédito"
				? undefined
				: isImporting
					? undefined
					: (transaction?.accountId ??
						overrides?.defaultAccountId ??
						undefined),
		cardId:
			paymentMethod === "Cartão de crédito"
				? isImporting
					? (overrides?.defaultCardId ?? undefined)
					: (transaction?.cardId ?? overrides?.defaultCardId ?? undefined)
				: undefined,
		categoryId: isImporting
			? undefined
			: (transaction?.categoryId ?? undefined),
		installmentCount: transaction?.installmentCount
			? String(transaction.installmentCount)
			: "",
		startInstallment:
			isImporting &&
			transaction?.condition === "Parcelado" &&
			transaction.currentInstallment
				? String(transaction.currentInstallment)
				: "1",
		recurrenceCount: transaction?.recurrenceCount
			? String(transaction.recurrenceCount)
			: "",
		installmentAmountMode: "total",
		dueDate: resolvedDueDate,
		boletoPaymentDate,
		note: transaction?.note ?? "",
		tagIds: transaction?.tags?.map((tag) => tag.id) ?? [],
		isSettled:
			paymentMethod === "Cartão de crédito"
				? null
				: transaction?.isSettled !== null &&
						transaction?.isSettled !== undefined
					? transaction.isSettled
					: getDefaultIsSettled(paymentMethod, purchaseDate, resolvedDueDate),
	};
}

/** Lançamentos à vista únicos elegíveis para virar série (recorrência ou parcelas). */
export function canConvertTransactionToSeries(
	transaction: TransactionItem | undefined,
): boolean {
	if (!transaction || transaction.readonly) {
		return false;
	}

	if (transaction.condition !== "À vista") {
		return false;
	}

	if (transaction.seriesId) {
		return false;
	}

	if (transaction.splitGroupId || transaction.isDivided) {
		return false;
	}

	if (transaction.note?.startsWith(ACCOUNT_AUTO_INVOICE_NOTE_PREFIX)) {
		return false;
	}

	return true;
}

/**
 * Preenche o formulário para edição em série (escopo "all"), exibindo valor total
 * e controles de parcelamento/recorrência como no cadastro.
 */
export function enrichFormStateForSeriesBulkEdit(
	state: TransactionFormState,
	transaction: TransactionItem,
): TransactionFormState {
	const perInstallment = Math.abs(
		Number.parseFloat(String(transaction.amount)),
	);

	if (
		transaction.condition === "Parcelado" &&
		transaction.installmentCount &&
		transaction.installmentCount > 1 &&
		!Number.isNaN(perInstallment)
	) {
		const total =
			Math.round(perInstallment * transaction.installmentCount * 100) / 100;

		return {
			...state,
			condition: "Parcelado",
			installmentCount: String(transaction.installmentCount),
			installmentAmountMode: "total",
			startInstallment: String(transaction.currentInstallment ?? 1),
			amount: total.toFixed(2),
		};
	}

	if (transaction.condition === "Recorrente") {
		return {
			...state,
			condition: "Recorrente",
			recurrenceCount: transaction.recurrenceCount
				? String(transaction.recurrenceCount)
				: state.recurrenceCount,
		};
	}

	return state;
}

/**
 * Applies field dependencies when form state changes
 * This function encapsulates the business logic for field interdependencies
 */
export function applyFieldDependencies(
	key: keyof TransactionFormState,
	value: TransactionFormState[keyof TransactionFormState],
	currentState: TransactionFormState,
	cardInfo?: { closingDay: string | null; dueDay: string | null } | null,
): Partial<TransactionFormState> {
	const updates: Partial<TransactionFormState> = {};

	// Auto-derive period from purchaseDate
	if (key === "purchaseDate" && typeof value === "string" && value) {
		const method = currentState.paymentMethod;
		if (method === "Cartão de crédito") {
			updates.period = deriveCreditCardPeriod(
				value,
				cardInfo?.closingDay,
				cardInfo?.dueDay,
			);
		} else if (method !== "Boleto") {
			updates.period = derivePeriodFromDate(value);
		}

		if (method !== "Cartão de crédito") {
			updates.isSettled = getDefaultIsSettled(
				method,
				value,
				currentState.dueDate,
			);
		}
	}

	// Auto-derive period from dueDate when payment method is boleto
	if (key === "dueDate" && typeof value === "string" && value) {
		if (currentState.paymentMethod === "Boleto") {
			updates.period = derivePeriodFromDate(value);
			updates.isSettled = getDefaultIsSettled(
				"Boleto",
				currentState.purchaseDate,
				value,
			);
			if (!currentState.isSettled) {
				updates.purchaseDate = value;
			}
		} else if (currentState.paymentMethod !== "Cartão de crédito") {
			if (!currentState.isSettled) {
				updates.purchaseDate = value;
				updates.period = derivePeriodFromDate(value);
			}
		}
	}

	if (
		key === "boletoPaymentDate" &&
		typeof value === "string" &&
		value &&
		currentState.paymentMethod === "Boleto"
	) {
		updates.purchaseDate = value;
	}

	// Auto-derive period when cardId changes (credit card selected)
	if (key === "cardId" && currentState.paymentMethod === "Cartão de crédito") {
		if (typeof value === "string" && value && currentState.purchaseDate) {
			updates.period = deriveCreditCardPeriod(
				currentState.purchaseDate,
				cardInfo?.closingDay,
				cardInfo?.dueDay,
			);
		}
	}

	// When condition changes, clear irrelevant fields
	if (key === "condition" && typeof value === "string") {
		if (value !== "Parcelado") {
			updates.installmentCount = "";
			updates.startInstallment = "1";
			updates.installmentAmountMode = "total";
		}
		if (value !== "Recorrente") {
			updates.recurrenceCount = "";
		}
	}

	if (key === "installmentCount" && typeof value === "string" && value) {
		const nextCount = Number.parseInt(value, 10);
		const currentStart = Number.parseInt(currentState.startInstallment, 10);
		if (
			!Number.isNaN(nextCount) &&
			!Number.isNaN(currentStart) &&
			currentStart > nextCount
		) {
			updates.startInstallment = String(nextCount);
		}
	}

	// When payment method changes, adjust related fields
	if (key === "paymentMethod" && typeof value === "string") {
		if (value === "Cartão de crédito") {
			updates.accountId = undefined;
			updates.isSettled = null;
		} else {
			updates.cardId = undefined;
			updates.isSettled = getDefaultIsSettled(
				value,
				currentState.purchaseDate,
				currentState.dueDate,
			);
		}

		// Re-derive period based on new payment method
		if (value === "Cartão de crédito") {
			if (
				currentState.purchaseDate &&
				currentState.cardId &&
				cardInfo?.closingDay
			) {
				updates.period = deriveCreditCardPeriod(
					currentState.purchaseDate,
					cardInfo.closingDay,
					cardInfo.dueDay,
				);
			} else if (currentState.purchaseDate) {
				updates.period = derivePeriodFromDate(currentState.purchaseDate);
			}
		} else if (value === "Boleto" && currentState.dueDate) {
			updates.period = derivePeriodFromDate(currentState.dueDate);
		} else if (currentState.purchaseDate) {
			updates.period = derivePeriodFromDate(currentState.purchaseDate);
		}

		// Clear boleto payment date when leaving boleto; keep due date for contas.
		if (value !== "Boleto") {
			updates.boletoPaymentDate = "";
		} else if (
			currentState.isSettled ||
			(updates.isSettled !== null && updates.isSettled !== undefined)
		) {
			const settled = updates.isSettled ?? currentState.isSettled;
			if (settled) {
				const paymentDate =
					currentState.boletoPaymentDate ||
					currentState.purchaseDate ||
					getTodayDateString();
				updates.boletoPaymentDate = paymentDate;
				updates.purchaseDate = paymentDate;
			}
		}
	}

	// When split is disabled, clear secondary pagador and split fields
	if (key === "isSplit" && value === false) {
		updates.secondaryPayerId = undefined;
		updates.splitShares = [];
		updates.primarySplitAmount = "";
		updates.secondarySplitAmount = "";
	}

	// When split is enabled and amount exists, calculate initial split amounts
	if (key === "isSplit" && value === true) {
		const totalAmount = Number.parseFloat(currentState.amount) || 0;
		const payerIds = getSelectedPayerIds(currentState);

		if (payerIds.length >= 2 && totalAmount > 0) {
			const amounts = getEqualSplitAmounts(payerIds.length, totalAmount);
			updates.primarySplitAmount = amounts[0] ?? "0.00";
			updates.splitShares = payerIds.slice(1).map((payerId, index) => ({
				payerId,
				amount: amounts[index + 1] ?? "0.00",
			}));
		} else if (totalAmount > 0) {
			updates.primarySplitAmount = totalAmount.toFixed(2);
			updates.secondarySplitAmount = "";
		}
	}

	// When amount changes and split is enabled, recalculate split amounts
	if (key === "amount" && typeof value === "string" && currentState.isSplit) {
		const totalAmount = Number.parseFloat(value) || 0;
		if (totalAmount > 0) {
			const otherTotal = currentState.splitShares.reduce(
				(total, share) => total + (Number.parseFloat(share.amount) || 0),
				0,
			);
			updates.primarySplitAmount = Math.max(
				0,
				totalAmount - otherTotal,
			).toFixed(2);
		} else {
			updates.primarySplitAmount = "";
			updates.splitShares = currentState.splitShares.map((share) => ({
				...share,
				amount: "",
			}));
		}
	}

	// When primary pagador changes, clear secondary if it matches
	if (key === "payerId" && typeof value === "string") {
		const secondaryValue = currentState.secondaryPayerId;
		if (secondaryValue && secondaryValue === value) {
			updates.secondaryPayerId = undefined;
		}
		if (currentState.splitShares.some((share) => share.payerId === value)) {
			const nextShares = currentState.splitShares.filter(
				(share) => share.payerId !== value,
			);
			updates.splitShares = nextShares;
			if (currentState.isSplit) {
				const totalAmount = Number.parseFloat(currentState.amount) || 0;
				const otherTotal = nextShares.reduce(
					(total, share) => total + (Number.parseFloat(share.amount) || 0),
					0,
				);
				updates.primarySplitAmount = Math.max(
					0,
					totalAmount - otherTotal,
				).toFixed(2);
			}
		}
	}

	// When isSettled changes and payment method is Boleto
	if (key === "isSettled" && currentState.paymentMethod === "Boleto") {
		if (value === true) {
			const paymentDate =
				currentState.boletoPaymentDate ||
				currentState.purchaseDate ||
				getTodayDateString();
			updates.boletoPaymentDate = paymentDate;
			updates.purchaseDate = paymentDate;
		} else if (value === false) {
			updates.boletoPaymentDate = "";
			if (currentState.dueDate) {
				updates.purchaseDate = currentState.dueDate;
			}
		}
	}

	return updates;
}

export function getEqualSplitAmounts(count: number, totalAmount: number) {
	if (count <= 0 || totalAmount <= 0) return [];

	const centsTotal = Math.round(totalAmount * 100);
	const baseCents = Math.floor(centsTotal / count);
	let remainder = centsTotal - baseCents * count;

	return Array.from({ length: count }, () => {
		const cents = baseCents + (remainder > 0 ? 1 : 0);
		remainder -= 1;
		return (cents / 100).toFixed(2);
	});
}

export function getSelectedPayerIds(state: TransactionFormState): string[] {
	const ids: string[] = [];

	if (state.payerId) {
		ids.push(state.payerId);
	}

	for (const share of state.splitShares) {
		if (share.payerId && !ids.includes(share.payerId)) {
			ids.push(share.payerId);
		}
	}

	return ids;
}

export function applyPayerSelection(
	selectedIds: string[],
	currentState: TransactionFormState,
): Partial<TransactionFormState> {
	const uniqueIds = [...new Set(selectedIds.filter(Boolean))];
	const payerId = uniqueIds[0];
	const isSplit = uniqueIds.length > 1;
	const totalAmount = Number.parseFloat(currentState.amount) || 0;

	if (!isSplit) {
		return {
			payerId,
			isSplit: false,
			splitShares: [],
			primarySplitAmount: "",
			secondarySplitAmount: "",
			secondaryPayerId: undefined,
		};
	}

	const existingAmounts = new Map<string, string>();
	if (currentState.payerId) {
		existingAmounts.set(currentState.payerId, currentState.primarySplitAmount);
	}
	for (const share of currentState.splitShares) {
		existingAmounts.set(share.payerId, share.amount);
	}

	const amounts =
		totalAmount > 0
			? getEqualSplitAmounts(uniqueIds.length, totalAmount)
			: uniqueIds.map(() => "");

	return {
		payerId,
		isSplit: true,
		primarySplitAmount: amounts[0] ?? existingAmounts.get(payerId ?? "") ?? "",
		splitShares: uniqueIds.slice(1).map((id, index) => ({
			payerId: id,
			amount: amounts[index + 1] ?? existingAmounts.get(id) ?? "",
		})),
		secondarySplitAmount: "",
		secondaryPayerId: undefined,
	};
}

export function normalizeSplitStateForSubmit(
	state: TransactionFormState,
	totalAmount: number,
): TransactionFormState {
	if (!state.isSplit) {
		return state;
	}

	const payerIds = getSelectedPayerIds(state);
	if (payerIds.length < 2) {
		return {
			...state,
			isSplit: false,
			splitShares: [],
			primarySplitAmount: "",
			secondarySplitAmount: "",
		};
	}

	const currentTotal =
		(Number.parseFloat(state.primarySplitAmount) || 0) +
		state.splitShares.reduce(
			(sum, share) => sum + (Number.parseFloat(share.amount) || 0),
			0,
		);

	const needsAutoSplit =
		totalAmount <= 0 ||
		currentTotal <= 0 ||
		Math.abs(currentTotal - totalAmount) > 0.01;

	if (!needsAutoSplit) {
		return state;
	}

	const amounts = getEqualSplitAmounts(payerIds.length, totalAmount);

	return {
		...state,
		payerId: payerIds[0],
		isSplit: true,
		primarySplitAmount: amounts[0] ?? "0.00",
		splitShares: payerIds.slice(1).map((payerId, index) => ({
			payerId,
			amount: amounts[index + 1] ?? "0.00",
		})),
		secondarySplitAmount: "",
	};
}
