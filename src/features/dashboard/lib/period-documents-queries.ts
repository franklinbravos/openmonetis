import { eq } from "drizzle-orm";
import { cards, financialAccounts, importBatches } from "@/db/schema";
import { db } from "@/shared/lib/db";
import { resolveBatchCoveredPeriods } from "@/shared/lib/import/document-coverage";
import { getFinancialDataOwnerId } from "@/shared/lib/payers/financial-context";

export type PeriodDocument = {
	batchId: string;
	kind: "invoice" | "statement";
	ownerName: string;
	fileName: string;
	fileSize: number | null;
	imported: boolean;
	createdAt: string;
};

/**
 * Faturas e extratos guardados no histórico de importações que cobrem o mês:
 * fatura pelo mês da fatura, extrato por todos os meses do seu intervalo.
 * Arquivos enviados mais de uma vez aparecem uma vez só (o mais recente).
 */
export async function fetchPeriodDocuments(
	userId: string,
	period: string,
): Promise<PeriodDocument[]> {
	const dataOwnerUserId = await getFinancialDataOwnerId(userId);
	const [batches, cardRows, accountRows] = await Promise.all([
		db.query.importBatches.findMany({
			columns: {
				id: true,
				sourceFileName: true,
				sourceFileSize: true,
				status: true,
				invoicePeriod: true,
				cardId: true,
				accountId: true,
				attachmentId: true,
				createdAt: true,
			},
			where: eq(importBatches.userId, dataOwnerUserId),
		}),
		db.query.cards.findMany({
			columns: { id: true, name: true },
			where: eq(cards.userId, dataOwnerUserId),
		}),
		db.query.financialAccounts.findMany({
			columns: { id: true, name: true },
			where: eq(financialAccounts.userId, dataOwnerUserId),
		}),
	]);

	const nameById = new Map<string, string>([
		...cardRows.map((card) => [card.id, card.name] as const),
		...accountRows.map((account) => [account.id, account.name] as const),
	]);

	const byFile = new Map<string, PeriodDocument>();
	for (const batch of batches) {
		const ownerId = batch.cardId ?? batch.accountId;
		if (!batch.attachmentId || !ownerId) continue;
		if (!resolveBatchCoveredPeriods(batch).includes(period)) continue;

		const createdAt =
			batch.createdAt instanceof Date
				? batch.createdAt.toISOString()
				: String(batch.createdAt);
		const key = `${ownerId}|${batch.sourceFileName}`;
		const existing = byFile.get(key);
		const imported = batch.status === "imported";
		// Prefere o lote importado; entre iguais, o envio mais recente.
		const better =
			!existing ||
			(imported && !existing.imported) ||
			(imported === existing.imported && createdAt > existing.createdAt);
		if (!better) continue;
		byFile.set(key, {
			batchId: batch.id,
			kind: batch.cardId ? "invoice" : "statement",
			ownerName: nameById.get(ownerId) ?? "—",
			fileName: batch.sourceFileName,
			fileSize: batch.sourceFileSize ?? null,
			imported,
			createdAt,
		});
	}

	return [...byFile.values()].sort(
		(a, b) =>
			a.kind.localeCompare(b.kind) || a.ownerName.localeCompare(b.ownerName),
	);
}
