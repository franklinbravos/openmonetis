"use server";

import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import { transactionLinks, transactions } from "@/db/schema";
import {
	TRANSACTION_LINK_KINDS,
	validateLinkAllocations,
} from "@/features/transactions/lib/transaction-links";
import {
	loadTransactionLinks,
	type TransactionLinksData,
} from "@/features/transactions/lib/transaction-links-queries";
import { getUser } from "@/shared/lib/auth/server";
import { db } from "@/shared/lib/db";
import {
	assertFinancialEditAccess,
	assertFinancialReadAccess,
	FinancialAccessError,
} from "@/shared/lib/payers/financial-access";
import type { ActionResult } from "@/shared/lib/types/actions";
import { formatDecimalForDbRequired } from "@/shared/utils/currency";
import { revalidate } from "./core";

const uuid = (label: string) =>
	z.string({ message: `${label} inválido.` }).uuid(`${label} inválido.`);

const linkSchema = z.object({
	sourceTransactionId: uuid("Lançamento de origem"),
	kind: z.enum(TRANSACTION_LINK_KINDS),
	note: z.string().trim().max(500).optional().nullable(),
	targets: z
		.array(
			z.object({
				transactionId: uuid("Lançamento de destino"),
				amount: z.coerce.number().positive().optional(),
			}),
		)
		.min(1, "Informe ao menos um lançamento.")
		.max(50),
});

export type LinkTransactionsInput = z.input<typeof linkSchema>;

function toErrorResult(error: unknown): { success: false; error: string } {
	if (error instanceof FinancialAccessError) {
		return { success: false, error: error.message };
	}
	if (error instanceof z.ZodError) {
		return {
			success: false,
			error: error.issues[0]?.message ?? "Dados inválidos.",
		};
	}
	console.error("[transaction-links]", error);
	return { success: false, error: "Algo deu errado" };
}

async function sumLinked(
	ownerId: string,
	column: "source" | "target",
	transactionIds: string[],
): Promise<Map<string, number>> {
	const totals = new Map<string, number>();
	if (transactionIds.length === 0) return totals;
	const field =
		column === "source"
			? transactionLinks.sourceTransactionId
			: transactionLinks.targetTransactionId;
	const rows = await db
		.select({
			sourceId: transactionLinks.sourceTransactionId,
			targetId: transactionLinks.targetTransactionId,
			amount: transactionLinks.amount,
		})
		.from(transactionLinks)
		.where(
			and(eq(transactionLinks.userId, ownerId), inArray(field, transactionIds)),
		);
	for (const row of rows) {
		const key = column === "source" ? row.sourceId : row.targetId;
		totals.set(key, (totals.get(key) ?? 0) + Number(row.amount));
	}
	return totals;
}

/**
 * Liga um recebimento/pagamento (origem) aos lançamentos que ele quita.
 * Sem `amount`, o destino recebe o que ainda está livre nele (limitado ao que
 * sobra na origem, na ordem enviada).
 */
export async function linkTransactionsAction(
	input: LinkTransactionsInput,
): Promise<ActionResult<{ linkIds: string[] }>> {
	try {
		const user = await getUser();
		const { dataOwnerUserId } = await assertFinancialEditAccess(user.id);
		const data = linkSchema.parse(input);

		const targetIds = data.targets.map((t) => t.transactionId);
		const allIds = [data.sourceTransactionId, ...targetIds];
		const rows = await db
			.select({
				id: transactions.id,
				name: transactions.name,
				amount: transactions.amount,
			})
			.from(transactions)
			.where(
				and(
					eq(transactions.userId, dataOwnerUserId),
					inArray(transactions.id, allIds),
				),
			);
		const byId = new Map(rows.map((row) => [row.id, row]));
		const sourceRow = byId.get(data.sourceTransactionId);
		if (!sourceRow) {
			return { success: false, error: "Lançamento de origem não encontrado." };
		}
		if (targetIds.some((id) => !byId.has(id))) {
			return { success: false, error: "Lançamento de destino não encontrado." };
		}

		const existing = await db
			.select({ targetId: transactionLinks.targetTransactionId })
			.from(transactionLinks)
			.where(
				and(
					eq(transactionLinks.userId, dataOwnerUserId),
					eq(transactionLinks.sourceTransactionId, data.sourceTransactionId),
					inArray(transactionLinks.targetTransactionId, targetIds),
				),
			);
		if (existing.length > 0) {
			const name = byId.get(existing[0].targetId)?.name ?? "";
			return {
				success: false,
				error: `"${name}" já está vinculado a este lançamento. Desvincule antes para mudar o valor.`,
			};
		}

		const [sourceLinked, targetLinked] = await Promise.all([
			sumLinked(dataOwnerUserId, "source", [data.sourceTransactionId]),
			sumLinked(dataOwnerUserId, "target", targetIds),
		]);

		const source = {
			id: sourceRow.id,
			name: sourceRow.name,
			amount: Number(sourceRow.amount),
			alreadyLinked: sourceLinked.get(sourceRow.id) ?? 0,
		};
		const targets = targetIds.map((id) => {
			const row = byId.get(id);
			return {
				id,
				name: row?.name ?? "",
				amount: Number(row?.amount ?? 0),
				alreadyLinked: targetLinked.get(id) ?? 0,
			};
		});

		let sourceFree = Math.abs(source.amount) - source.alreadyLinked;
		const allocations = data.targets.map((t) => {
			const target = targets.find((x) => x.id === t.transactionId);
			const targetFree = target
				? Math.abs(target.amount) - target.alreadyLinked
				: 0;
			const amount =
				t.amount ?? Math.round(Math.min(targetFree, sourceFree) * 100) / 100;
			sourceFree -= amount;
			return { targetId: t.transactionId, amount };
		});

		const error = validateLinkAllocations(source, targets, allocations);
		if (error) return { success: false, error };

		const inserted = await db
			.insert(transactionLinks)
			.values(
				allocations.map((allocation) => ({
					userId: dataOwnerUserId,
					sourceTransactionId: data.sourceTransactionId,
					targetTransactionId: allocation.targetId,
					amount: formatDecimalForDbRequired(allocation.amount),
					kind: data.kind,
					note: data.note || null,
				})),
			)
			.returning({ id: transactionLinks.id });

		revalidate(user.id);
		return {
			success: true,
			message:
				allocations.length === 1
					? "Lançamentos vinculados."
					: `${allocations.length} lançamentos vinculados.`,
			data: { linkIds: inserted.map((row) => row.id) },
		};
	} catch (error) {
		return toErrorResult(error);
	}
}

export async function unlinkTransactionsAction(input: {
	linkIds: string[];
}): Promise<ActionResult<{ removed: number }>> {
	try {
		const user = await getUser();
		const { dataOwnerUserId } = await assertFinancialEditAccess(user.id);
		const { linkIds } = z
			.object({ linkIds: z.array(uuid("Vínculo")).min(1).max(100) })
			.parse(input);

		const removed = await db
			.delete(transactionLinks)
			.where(
				and(
					eq(transactionLinks.userId, dataOwnerUserId),
					inArray(transactionLinks.id, linkIds),
				),
			)
			.returning({ id: transactionLinks.id });

		if (removed.length === 0) {
			return { success: false, error: "Vínculo não encontrado." };
		}

		revalidate(user.id);
		return {
			success: true,
			message: "Vínculo removido.",
			data: { removed: removed.length },
		};
	} catch (error) {
		return toErrorResult(error);
	}
}

/** Vínculos de um lançamento, nos dois sentidos, com o outro lado resumido. */
export async function fetchTransactionLinksAction(
	transactionId: string,
): Promise<TransactionLinksData> {
	const empty: TransactionLinksData = { settles: [], settledBy: [] };
	try {
		const user = await getUser();
		const { dataOwnerUserId } = await assertFinancialReadAccess(user.id);
		const id = uuid("Lançamento").parse(transactionId);
		return await loadTransactionLinks(dataOwnerUserId, id);
	} catch (error) {
		console.error("fetchTransactionLinksAction", error);
		return empty;
	}
}
