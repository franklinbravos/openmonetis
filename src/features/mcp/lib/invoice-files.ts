import crypto from "node:crypto";
import { and, desc, eq, inArray } from "drizzle-orm";
import {
	cards,
	financialAccounts,
	importBatches,
	transactions,
} from "@/db/schema";
import { getMcpFinancialContext } from "@/features/mcp/lib/tool-helpers";
import { registerImportUploadAction } from "@/features/transactions/actions/import-batch-history-action";
import { uploadImportSourceFileDirectAction } from "@/features/transactions/actions/import-source-action";
import { ActionError } from "@/shared/lib/actions/action-error";
import { MAX_FILE_SIZE } from "@/shared/lib/attachments/config";
import { db } from "@/shared/lib/db";
import {
	isAllowedImportSourceMimeType,
	resolveImportFileMimeType,
} from "@/shared/lib/import/source-mime";

export type InvoiceFileTarget = {
	cardId?: string | null;
	accountId?: string | null;
	period: string;
};

/** Valida que cartão/conta pertencem ao ambiente e devolve o nome para exibir. */
export async function resolveInvoiceFileTarget(target: InvoiceFileTarget) {
	if (Boolean(target.cardId) === Boolean(target.accountId)) {
		throw new ActionError("Informe um cartão (fatura) ou uma conta (extrato).");
	}
	const { dataOwnerUserId } = await getMcpFinancialContext();

	if (target.cardId) {
		const card = await db.query.cards.findFirst({
			columns: { id: true, name: true },
			where: and(
				eq(cards.id, target.cardId),
				eq(cards.userId, dataOwnerUserId),
			),
		});
		if (!card) throw new ActionError("Cartão não encontrado.");
		return { label: `Fatura ${card.name}`, dataOwnerUserId };
	}

	const account = await db.query.financialAccounts.findFirst({
		columns: { id: true, name: true },
		where: and(
			eq(financialAccounts.id, target.accountId as string),
			eq(financialAccounts.userId, dataOwnerUserId),
		),
	});
	if (!account) throw new ActionError("Conta não encontrada.");
	return { label: `Extrato ${account.name}`, dataOwnerUserId };
}

/**
 * Guarda uma fatura/extrato no histórico de importações: cria o lote (cartão
 * ou conta + mês), sobe o arquivo para o storage e o vincula — o mesmo
 * caminho da tela de importação, então aparece em Importações › Histórico com
 * download. Opcionalmente vincula lançamentos já existentes ao lote.
 *
 * Precisa rodar dentro de `runWithApiIdentity` (as actions usam `getUser()`).
 */
export async function storeInvoiceFile(input: {
	target: InvoiceFileTarget;
	fileName: string;
	bytes: Uint8Array;
	mimeType?: string | null;
	sourceTotal?: number | null;
	transactionIds?: string[];
}) {
	const { dataOwnerUserId } = await resolveInvoiceFileTarget(input.target);

	if (input.bytes.byteLength <= 0 || input.bytes.byteLength > MAX_FILE_SIZE) {
		throw new ActionError("Arquivo deve ter entre 1 byte e 50MB.");
	}

	// Cópia em ArrayBuffer próprio: o tipo de `File` não aceita SharedArrayBuffer.
	const blobPart = new Uint8Array(input.bytes).buffer as ArrayBuffer;
	const file = new File([blobPart], input.fileName, {
		type: input.mimeType ?? "",
	});
	const mimeType =
		input.mimeType && isAllowedImportSourceMimeType(input.mimeType)
			? input.mimeType
			: resolveImportFileMimeType(file);
	if (!isAllowedImportSourceMimeType(mimeType)) {
		throw new ActionError("Formato não suportado. Envie PDF, OFX, CSV ou XLS.");
	}

	const registered = await registerImportUploadAction({
		sourceFileName: input.fileName,
		sourceFileSize: input.bytes.byteLength,
		cardId: input.target.cardId ?? null,
		accountId: input.target.accountId ?? null,
		invoicePeriod: input.target.period,
		sourceInvoiceTotal:
			input.sourceTotal && input.sourceTotal > 0 ? input.sourceTotal : null,
		sourceInvoiceTotalKind:
			input.sourceTotal && input.sourceTotal > 0 ? "pdf_summary" : null,
	});
	if (!registered.success) throw new ActionError(registered.error);
	const importBatchId = registered.importBatchId;

	// Vincula lançamentos já cadastrados ao lote (permite "desfazer importação").
	let linkedCount = 0;
	const ids = [...new Set(input.transactionIds ?? [])];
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
			.set({ importBatchId })
			.where(
				and(
					inArray(transactions.id, ids),
					eq(transactions.userId, dataOwnerUserId),
				),
			);
		linkedCount = owned.length;
	}

	const formData = new FormData();
	formData.set(
		"file",
		new File([blobPart], input.fileName, { type: mimeType }),
	);
	formData.set("importBatchId", importBatchId);
	formData.set("sourceFileName", input.fileName);
	formData.set("importedCount", String(linkedCount));
	formData.set("skippedCount", "0");
	if (input.target.cardId) formData.set("cardId", input.target.cardId);
	if (input.target.accountId) formData.set("accountId", input.target.accountId);
	formData.set("invoicePeriod", input.target.period);

	const uploaded = await uploadImportSourceFileDirectAction(formData);
	if (!uploaded.success) {
		throw new ActionError(uploaded.error ?? "Falha ao enviar o arquivo.");
	}

	return {
		importBatchId,
		fileName: input.fileName,
		fileSize: input.bytes.byteLength,
		linkedTransactions: linkedCount,
	};
}

export async function listInvoiceFiles(filter: {
	cardId?: string;
	accountId?: string;
	period?: string;
}) {
	const { dataOwnerUserId } = await getMcpFinancialContext();
	const conditions = [eq(importBatches.userId, dataOwnerUserId)];
	if (filter.cardId) conditions.push(eq(importBatches.cardId, filter.cardId));
	if (filter.accountId) {
		conditions.push(eq(importBatches.accountId, filter.accountId));
	}
	if (filter.period) {
		conditions.push(eq(importBatches.invoicePeriod, filter.period));
	}

	const rows = await db.query.importBatches.findMany({
		columns: {
			id: true,
			sourceFileName: true,
			sourceFileSize: true,
			cardId: true,
			accountId: true,
			invoicePeriod: true,
			status: true,
			importedCount: true,
			sourceInvoiceTotal: true,
			attachmentId: true,
			createdAt: true,
		},
		where: and(...conditions),
		orderBy: desc(importBatches.createdAt),
		limit: 100,
	});

	return rows.map((row) => ({
		...row,
		hasFile: Boolean(row.attachmentId),
		sourceInvoiceTotal:
			row.sourceInvoiceTotal != null ? Number(row.sourceInvoiceTotal) : null,
	}));
}

// ── Link de upload assinado (para clientes sem acesso ao arquivo) ─────────

export type InvoiceUploadTokenPayload = {
	userId: string;
	cardId: string | null;
	accountId: string | null;
	period: string;
	sourceTotal: number | null;
	label: string;
	exp: number;
};

function getSecret(): string {
	const secret = process.env.APP_SECRET;
	if (!secret) throw new Error("APP_SECRET is required.");
	return secret;
}

const b64url = (value: Buffer | string) =>
	Buffer.from(value)
		.toString("base64")
		.replace(/\+/g, "-")
		.replace(/\//g, "_")
		.replace(/=/g, "");

function sign(encoded: string) {
	return b64url(
		crypto
			.createHmac("sha256", `mcp-invoice-upload:${getSecret()}`)
			.update(encoded)
			.digest(),
	);
}

export function signInvoiceUploadToken(payload: InvoiceUploadTokenPayload) {
	const encoded = b64url(JSON.stringify(payload));
	return `${encoded}.${sign(encoded)}`;
}

export function verifyInvoiceUploadToken(
	token: string,
): InvoiceUploadTokenPayload | null {
	const [encoded, signature] = token.split(".");
	if (!encoded || !signature) return null;
	const expected = sign(encoded);
	if (
		expected.length !== signature.length ||
		!crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature))
	) {
		return null;
	}
	try {
		const payload = JSON.parse(
			Buffer.from(
				encoded.replace(/-/g, "+").replace(/_/g, "/"),
				"base64",
			).toString("utf8"),
		) as InvoiceUploadTokenPayload;
		if (!payload.userId || payload.exp < Date.now()) return null;
		return payload;
	} catch {
		return null;
	}
}
