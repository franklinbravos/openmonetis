import { and, eq } from "drizzle-orm";
import { cards } from "@/db/schema";
import { getMcpFinancialContext } from "@/features/mcp/lib/tool-helpers";
import { deriveCreditCardPeriod } from "@/features/transactions/lib/form-helpers";
import { ActionError } from "@/shared/lib/actions/action-error";
import { db } from "@/shared/lib/db";

/**
 * Fatura (período) de uma compra no cartão, pela mesma regra do diálogo de
 * lançamento: compra no dia do fechamento ou depois vai para a fatura
 * seguinte. Sem isso o servidor usaria o mês da compra — e uma compra feita
 * depois do fechamento cairia na fatura errada.
 */
export async function resolveCardInvoicePeriod(
	cardId: string,
	purchaseDate: string,
): Promise<string> {
	const { dataOwnerUserId } = await getMcpFinancialContext();
	const card = await db.query.cards.findFirst({
		columns: { closingDay: true, dueDay: true },
		where: and(eq(cards.id, cardId), eq(cards.userId, dataOwnerUserId)),
	});
	if (!card) throw new ActionError("Cartão não encontrado.");
	return deriveCreditCardPeriod(purchaseDate, card.closingDay, card.dueDay);
}

/** Período explícito vence; sem ele, cartão usa a regra de fechamento. */
export async function resolveTransactionPeriodForMcp(input: {
	cardId?: string | null;
	paymentMethod?: string;
	purchaseDate: string;
	period?: string;
}): Promise<string | undefined> {
	if (input.period) return input.period;
	if (input.cardId && input.paymentMethod === "Cartão de crédito") {
		return resolveCardInvoicePeriod(input.cardId, input.purchaseDate);
	}
	return undefined;
}
