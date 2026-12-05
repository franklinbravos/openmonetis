import { and, count, eq, inArray } from "drizzle-orm";
import { attachments, importBatches, transactions } from "@/db/schema";
import { resolveCardImportPdfPasswordAttempts } from "@/features/cards/lib/resolve-import-pdf-password";
import {
	type DocumentLine,
	parseInstallment,
} from "@/features/mcp/lib/reconcile-match";
import { getMcpFinancialContext } from "@/features/mcp/lib/tool-helpers";
import { IMPORT_BATCH_STATUS } from "@/features/transactions/lib/import-batch-status";
import { ActionError } from "@/shared/lib/actions/action-error";
import { db } from "@/shared/lib/db";
import { normalizeImportedText } from "@/shared/lib/import/helpers";
import { parseImportFileFromBuffer } from "@/shared/lib/import/parse-import-file-buffer";
import { parsePdf } from "@/shared/lib/import/pdf-parser";
import {
	isPdfPasswordError,
	mapPdfLoadError,
} from "@/shared/lib/import/pdf-password";
import type { ImportStatement } from "@/shared/lib/import/types";
import { getS3ObjectBuffer } from "@/shared/lib/storage/presign";

export async function loadOwnedBatch(importBatchId: string) {
	const { dataOwnerUserId } = await getMcpFinancialContext();
	const batch = await db.query.importBatches.findFirst({
		where: and(
			eq(importBatches.id, importBatchId),
			eq(importBatches.userId, dataOwnerUserId),
		),
	});
	if (!batch) throw new ActionError("Arquivo não encontrado no histórico.");
	return { batch, dataOwnerUserId };
}

export type StoredDocument = {
	importBatchId: string;
	fileName: string;
	cardId: string | null;
	accountId: string | null;
	period: string | null;
	statement: ImportStatement;
	lines: DocumentLine[];
};

/**
 * Lê no servidor o arquivo guardado de um lote (fatura/extrato).
 *
 * PDFs protegidos usam a regra de senha salva no cartão (ou a senha
 * informada). Assim o Claude Chat — que não abre PDF com senha — confere
 * qualquer fatura que o app consiga abrir.
 */
export async function readStoredDocument(
	importBatchId: string,
	password?: string | null,
): Promise<StoredDocument> {
	const { batch, dataOwnerUserId } = await loadOwnedBatch(importBatchId);
	if (!batch.attachmentId) {
		throw new ActionError(
			"Este registro não tem o arquivo salvo. Envie o arquivo de novo.",
		);
	}
	const attachment = await db.query.attachments.findFirst({
		columns: { fileKey: true },
		where: and(
			eq(attachments.id, batch.attachmentId),
			eq(attachments.userId, dataOwnerUserId),
		),
	});
	if (!attachment) throw new ActionError("Arquivo não encontrado no storage.");

	const buffer = await getS3ObjectBuffer(attachment.fileKey);
	const fileName = batch.sourceFileName;
	let statement: ImportStatement;

	try {
		if (fileName.toLowerCase().endsWith(".pdf")) {
			const { userId } = await getMcpFinancialContext();
			const candidates =
				!password && batch.cardId
					? await resolveCardImportPdfPasswordAttempts(userId, batch.cardId)
					: [];
			const raw = await parsePdf(
				buffer.buffer.slice(
					buffer.byteOffset,
					buffer.byteOffset + buffer.byteLength,
				) as ArrayBuffer,
				password ?? undefined,
				candidates,
			);
			statement = {
				...raw,
				transactions: raw.transactions.map((t) => ({
					...t,
					description: normalizeImportedText(t.description),
				})),
			};
		} else {
			statement = await parseImportFileFromBuffer(fileName, buffer);
		}
	} catch (error) {
		const mapped = mapPdfLoadError(error, Boolean(password));
		if (isPdfPasswordError(mapped)) {
			throw new ActionError(
				`${mapped.message} Informe a senha em \`password\` ou salve a regra de senha do cartão com set_card_pdf_password.`,
			);
		}
		console.error("[MCP] Falha ao ler arquivo guardado:", error);
		throw new ActionError(
			"Não foi possível ler este arquivo. Confira se é uma fatura/extrato suportado (PDF, OFX, CSV ou XLS).",
		);
	}

	return {
		importBatchId: batch.id,
		fileName,
		cardId: batch.cardId,
		accountId: batch.accountId,
		period: batch.invoicePeriod,
		statement,
		lines: statement.transactions.map((transaction, index) => ({
			index,
			date: transaction.date,
			description: transaction.description,
			// Os parsers nem sempre põem sinal no valor (fatura em PDF vem
			// positiva); o tipo é a fonte da verdade: despesa = negativo.
			amount:
				transaction.transactionType === "expense"
					? -Math.abs(transaction.amount)
					: Math.abs(transaction.amount),
			installment: parseInstallment(transaction.description),
		})),
	};
}

/**
 * Vincula lançamentos ao lote e atualiza o histórico ("Importado · N").
 * Lançamentos vinculados são os que "desfazer importação" remove.
 */
export async function linkTransactionsToBatch(
	importBatchId: string,
	transactionIds: string[],
) {
	const { batch, dataOwnerUserId } = await loadOwnedBatch(importBatchId);
	const ids = [...new Set(transactionIds)];

	if (ids.length > 0) {
		const owned = await db.query.transactions.findMany({
			columns: { id: true },
			where: and(
				inArray(transactions.id, ids),
				eq(transactions.userId, dataOwnerUserId),
			),
		});
		if (owned.length !== ids.length) {
			throw new ActionError("Algum lançamento informado não foi encontrado.");
		}
		await db
			.update(transactions)
			.set({ importBatchId: batch.id })
			.where(
				and(
					inArray(transactions.id, ids),
					eq(transactions.userId, dataOwnerUserId),
				),
			);
	}

	const [row] = await db
		.select({ total: count() })
		.from(transactions)
		.where(
			and(
				eq(transactions.userId, dataOwnerUserId),
				eq(transactions.importBatchId, batch.id),
			),
		);
	const linked = Number(row?.total ?? 0);

	await db
		.update(importBatches)
		.set({
			importedCount: linked,
			status: linked > 0 ? IMPORT_BATCH_STATUS.IMPORTED : batch.status,
		})
		.where(eq(importBatches.id, batch.id));

	return { importBatchId: batch.id, linkedTransactions: linked };
}
