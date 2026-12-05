/**
 * Conversão de transações do Pluggy em pré-lançamentos.
 *
 * Funções puras (sem banco nem SDK) para poderem ser testadas isoladamente.
 */

export type PluggyTransactionLike = {
	id: string;
	date: Date | string;
	description: string;
	descriptionRaw?: string | null;
	type: "DEBIT" | "CREDIT";
	amount: number;
	status?: string;
	operationType?: string | null;
	paymentData?: { paymentMethod?: string | null } | null;
	merchant?: { name?: string | null; businessName?: string | null } | null;
};

export type PluggyAccountLink = {
	accountName: string;
	subtype: string | null;
	bankName: string;
	accountId: string | null;
	cardId: string | null;
};

export type InboxDraft = {
	externalId: string;
	sourceApp: string;
	sourceAppName: string;
	originalTitle: string;
	originalText: string;
	notificationTimestamp: Date;
	parsedName: string;
	parsedAmount: string;
	accountId: string | null;
	cardId: string | null;
	transactionType: "Despesa" | "Receita";
	paymentMethod: string | null;
};

export const PLUGGY_SOURCE_APP = "pluggy";
export const pluggyExternalId = (transactionId: string) =>
	`pluggy:${transactionId}`;

const isCreditCard = (link: PluggyAccountLink) =>
	link.subtype === "CREDIT_CARD" || Boolean(link.cardId);

/** Forma de pagamento do app a partir dos metadados do Pluggy. */
export function resolvePaymentMethod(
	transaction: PluggyTransactionLike,
	link: PluggyAccountLink,
): string | null {
	if (isCreditCard(link)) return "Cartão de crédito";

	const hint = [
		transaction.paymentData?.paymentMethod,
		transaction.operationType,
		transaction.description,
	]
		.filter(Boolean)
		.join(" ")
		.toUpperCase();

	if (/\bPIX\b/.test(hint)) return "Pix";
	if (/BOLETO|TITULO|TÍTULO/.test(hint)) return "Boleto";
	if (/\b(TED|DOC|TEF|TRANSFER)/.test(hint)) return "Transferência bancária";
	if (/CARTAO|CARTÃO|DEBITO|DÉBITO|COMPRA/.test(hint))
		return "Cartão de débito";
	return null;
}

/**
 * Em conta, DEBIT é saída. Em cartão, DEBIT é compra (despesa) e CREDIT é
 * pagamento/estorno — que não vira despesa: entra como receita para o revisor
 * decidir (normalmente descartar, porque o pagamento já é lançado pela conta).
 */
export function toInboxDraft(
	transaction: PluggyTransactionLike,
	link: PluggyAccountLink,
): InboxDraft {
	const outflow = transaction.type === "DEBIT";
	const amount = Math.abs(transaction.amount);
	const name =
		transaction.merchant?.businessName?.trim() ||
		transaction.merchant?.name?.trim() ||
		transaction.description.trim();
	const date =
		transaction.date instanceof Date
			? transaction.date
			: new Date(transaction.date);
	const amountLabel = amount.toLocaleString("pt-BR", {
		style: "currency",
		currency: "BRL",
	});

	return {
		externalId: pluggyExternalId(transaction.id),
		sourceApp: PLUGGY_SOURCE_APP,
		sourceAppName: link.bankName,
		originalTitle: `${link.accountName} · ${outflow ? "Saída" : "Entrada"}`,
		originalText: `${transaction.descriptionRaw?.trim() || transaction.description} · ${amountLabel}`,
		notificationTimestamp: date,
		parsedName: name.slice(0, 500),
		parsedAmount: amount.toFixed(2),
		accountId: isCreditCard(link) ? null : link.accountId,
		cardId: link.cardId,
		transactionType: outflow ? "Despesa" : "Receita",
		paymentMethod: resolvePaymentMethod(transaction, link),
	};
}

/** Pendentes mudam de id ao serem confirmadas no banco: só sincroniza as postadas. */
export function isSyncableTransaction(transaction: PluggyTransactionLike) {
	return transaction.status !== "PENDING";
}

/**
 * Data inicial da busca: a primeira sincronização usa `syncFrom`; as seguintes
 * reabrem 7 dias antes da última para pegar lançamentos que o banco postou
 * com atraso (a deduplicação por id evita repetir).
 */
export function resolveSyncWindowStart(input: {
	syncFrom: Date | string | null;
	syncedAt: Date | string | null;
	today?: Date;
}): string {
	const today = input.today ?? new Date();
	const toDate = (value: Date | string) =>
		value instanceof Date ? value : new Date(value);
	const fallback = new Date(today);
	fallback.setDate(fallback.getDate() - 30);

	const floor = input.syncFrom ? toDate(input.syncFrom) : fallback;
	let start = floor;
	if (input.syncedAt) {
		const overlap = toDate(input.syncedAt);
		overlap.setDate(overlap.getDate() - 7);
		if (overlap > floor) start = overlap;
	}
	return start.toISOString().slice(0, 10);
}
