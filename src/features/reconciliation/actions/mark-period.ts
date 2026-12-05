"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { cards, financialAccounts, reconciliationSessions } from "@/db/schema";
import {
	MANUAL_RECONCILIATION_SOURCE,
	RECONCILIATION_MODES,
	RECONCILIATION_STATUSES,
} from "@/features/reconciliation/lib/constants";
import { ActionError, handleActionError } from "@/shared/lib/actions/helpers";
import { getUserId } from "@/shared/lib/auth/server";
import { db } from "@/shared/lib/db";
import { assertFinancialEditAccess } from "@/shared/lib/payers/financial-access";
import { periodSchema, uuidSchema } from "@/shared/lib/schemas/common";
import type { ActionResult } from "@/shared/lib/types/actions";

const markSchema = z.object({
	targetType: z.enum(["card", "account"]),
	targetId: uuidSchema("Cartão/conta"),
	period: periodSchema,
	reconciled: z.boolean(),
	note: z.string().trim().max(200).optional(),
});

export type MarkPeriodReconciledInput = z.input<typeof markSchema>;

/**
 * Marca (ou desmarca) um mês de um cartão/conta como conciliado com o banco.
 * Reaproveita a tabela de sessões de conciliação: a marca é uma sessão
 * "aplicada" de origem manual, sem linhas.
 */
export async function markPeriodReconciledAction(
	input: MarkPeriodReconciledInput,
): Promise<ActionResult> {
	try {
		const userId = await getUserId();
		const { dataOwnerUserId } = await assertFinancialEditAccess(userId);
		const data = markSchema.parse(input);

		const target =
			data.targetType === "card"
				? await db.query.cards.findFirst({
						columns: { id: true },
						where: and(
							eq(cards.id, data.targetId),
							eq(cards.userId, dataOwnerUserId),
						),
					})
				: await db.query.financialAccounts.findFirst({
						columns: { id: true },
						where: and(
							eq(financialAccounts.id, data.targetId),
							eq(financialAccounts.userId, dataOwnerUserId),
						),
					});
		if (!target) throw new ActionError("Cartão ou conta não encontrado.");

		const sameTarget = and(
			eq(reconciliationSessions.userId, dataOwnerUserId),
			eq(reconciliationSessions.targetType, data.targetType),
			eq(reconciliationSessions.targetId, data.targetId),
			eq(reconciliationSessions.period, data.period),
			eq(reconciliationSessions.sourceType, MANUAL_RECONCILIATION_SOURCE),
			eq(reconciliationSessions.status, RECONCILIATION_STATUSES.APPLIED),
		);

		// Sempre remove a marca anterior: desmarcar, ou trocar a anotação.
		await db
			.update(reconciliationSessions)
			.set({
				status: RECONCILIATION_STATUSES.CANCELLED,
				updatedAt: new Date(),
			})
			.where(sameTarget);

		if (data.reconciled) {
			await db.insert(reconciliationSessions).values({
				userId: dataOwnerUserId,
				mode:
					data.targetType === "card"
						? RECONCILIATION_MODES.CARD_CLOSE
						: RECONCILIATION_MODES.ACCOUNT_CLOSE,
				targetType: data.targetType,
				targetId: data.targetId,
				period: data.period,
				sourceFileName: data.note || "Conferência manual",
				sourceType: MANUAL_RECONCILIATION_SOURCE,
				statementTotal: "0",
				difference: "0",
				status: RECONCILIATION_STATUSES.APPLIED,
				lineCount: 0,
			});
		}

		revalidatePath("/reconciliation");
		return {
			success: true,
			message: data.reconciled
				? "Mês marcado como conciliado."
				: "Marcação de conciliado removida.",
		};
	} catch (error) {
		return handleActionError(error);
	}
}
