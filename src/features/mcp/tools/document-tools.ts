import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
	listInvoiceFiles,
	resolveInvoiceFileTarget,
	signInvoiceUploadToken,
	storeInvoiceFile,
} from "@/features/mcp/lib/invoice-files";
import {
	getMcpUserId,
	idField,
	periodField,
	runAction,
	runRead,
} from "@/features/mcp/lib/tool-helpers";
import { markPeriodReconciledAction } from "@/features/reconciliation/actions/mark-period";
import { fetchReconciliationTracking } from "@/features/reconciliation/lib/tracking-queries";
import { getPublicAppUrl } from "@/shared/lib/request-origin";
import { getCurrentPeriod } from "@/shared/utils/period";

const UPLOAD_LINK_TTL_MINUTES = 30;

const targetShape = {
	cardId: idField("cartão")
		.optional()
		.describe("Cartão da fatura. Informe cardId OU accountId."),
	accountId: idField("conta")
		.optional()
		.describe("Conta do extrato. Informe cardId OU accountId."),
	period: periodField.describe(
		"Mês da fatura (mês do vencimento) ou do extrato, YYYY-MM.",
	),
};

export function registerDocumentTools(server: McpServer) {
	server.registerTool(
		"list_invoice_files",
		{
			title: "Faturas e extratos guardados",
			description:
				"Lista os arquivos de fatura/extrato guardados no histórico de importações, por cartão, conta e mês.",
			inputSchema: {
				cardId: idField("cartão").optional(),
				accountId: idField("conta").optional(),
				period: periodField.optional(),
			},
			annotations: { readOnlyHint: true },
		},
		(input) => runRead(() => listInvoiceFiles(input)),
	);

	server.registerTool(
		"attach_invoice_file",
		{
			title: "Guardar fatura/extrato (arquivo)",
			description:
				"Guarda o PDF (ou OFX/CSV/XLS) de uma fatura ou extrato no histórico de importações do OpenMonetis, vinculado ao cartão/conta e ao mês. Use quando você tiver os bytes do arquivo (ex.: lido do disco). Se o arquivo só existe na conversa, use create_invoice_upload_link.",
			inputSchema: {
				...targetShape,
				fileName: z.string().trim().min(1).max(200),
				fileBase64: z
					.string()
					.min(1)
					.describe("Conteúdo do arquivo em base64 (até 50MB)."),
				mimeType: z
					.string()
					.optional()
					.describe("Ex.: application/pdf. Padrão: deduzido pela extensão."),
				sourceTotal: z
					.number()
					.positive()
					.optional()
					.describe("Total do documento, para a conferência no histórico."),
				transactionIds: z
					.array(idField("lançamento"))
					.max(2000)
					.optional()
					.describe(
						"Lançamentos que vieram deste documento; ficam vinculados ao lote (permite desfazer a importação).",
					),
			},
		},
		(input) =>
			runAction(async () => {
				const bytes = Buffer.from(input.fileBase64, "base64");
				const stored = await storeInvoiceFile({
					target: input,
					fileName: input.fileName,
					bytes,
					mimeType: input.mimeType,
					sourceTotal: input.sourceTotal,
					transactionIds: input.transactionIds,
				});
				return {
					success: true as const,
					message: "Arquivo guardado no histórico de importações.",
					data: stored,
				};
			}),
	);

	server.registerTool(
		"create_invoice_upload_link",
		{
			title: "Link para enviar fatura/extrato",
			description: `Gera um link temporário (${UPLOAD_LINK_TTL_MINUTES} min) que recebe a fatura/extrato já vinculado ao cartão/conta e mês. No Claude Chat o arquivo anexado não chega às ferramentas, mas fica no ambiente de código (ex.: /mnt/user-data/uploads): envie você mesmo com o comando de \`uploadCommand\` (curl, responde JSON com importBatchId). Se a rede do ambiente bloquear o domínio, peça ao usuário para liberá-lo em Configurações → Capacidades (domínios permitidos da execução de código) ou, em último caso, entregue \`url\` para ele enviar pelo navegador.`,
			inputSchema: {
				...targetShape,
				sourceTotal: z.number().positive().optional(),
			},
		},
		(input) =>
			runAction(async () => {
				const { label } = await resolveInvoiceFileTarget(input);
				const token = signInvoiceUploadToken({
					userId: getMcpUserId(),
					cardId: input.cardId ?? null,
					accountId: input.accountId ?? null,
					period: input.period,
					sourceTotal: input.sourceTotal ?? null,
					label,
					exp: Date.now() + UPLOAD_LINK_TTL_MINUTES * 60 * 1000,
				});
				const uploadUrl = await getPublicAppUrl(`/api/mcp/upload/${token}`);
				return {
					success: true as const,
					message: `Link válido por ${UPLOAD_LINK_TTL_MINUTES} minutos. Envie o arquivo com uploadCommand; se a rede bloquear, entregue url ao usuário.`,
					data: {
						url: uploadUrl,
						uploadCommand: `curl -sS -H 'Accept: application/json' -F 'file=@<caminho do arquivo>' '${uploadUrl}'`,
						target: `${label} · ${input.period}`,
					},
				};
			}),
	);

	server.registerTool(
		"get_reconciliation_tracking",
		{
			title: "Acompanhamento da conciliação",
			description:
				"Grade de cartões e contas por mês (janeiro a dezembro do ano) com o estado de cada um: reconciled (conferido com o banco), divergent (conferido com diferença), imported/stored (arquivo guardado, falta conferir), missing (falta o arquivo), open (fatura não fechou / mês em andamento), empty. Use para saber o que falta conciliar.",
			inputSchema: {
				year: z
					.number()
					.int()
					.min(2000)
					.max(2100)
					.optional()
					.describe("Ano da grade. Padrão: ano atual."),
			},
			annotations: { readOnlyHint: true },
		},
		({ year }) =>
			runRead(async () => {
				const data = await fetchReconciliationTracking(
					getMcpUserId(),
					`${year ?? getCurrentPeriod().slice(0, 4)}-12`,
					12,
				);
				return {
					periods: data.periods,
					summary: data.summary,
					rows: data.rows.map((row) => ({
						id: row.id,
						kind: row.kind,
						name: row.name,
						months: Object.fromEntries(
							row.cells.map((cell) => [
								cell.period,
								{
									state: cell.state,
									files: cell.files.map((file) => file.fileName),
									invoiceCheck: cell.invoiceCheck,
									markedReconciled: cell.markedReconciled,
								},
							]),
						),
					})),
				};
			}),
	);

	server.registerTool(
		"set_reconciliation_status",
		{
			title: "Marcar mês como conciliado",
			description:
				"Marca (ou desmarca) um mês de um cartão ou conta como conciliado com o banco. Use depois de conferir que o saldo/total do app bate com o extrato ou a fatura.",
			inputSchema: {
				targetType: z.enum(["card", "account"]),
				targetId: idField("cartão ou conta"),
				period: periodField,
				reconciled: z.boolean().default(true),
				note: z
					.string()
					.max(200)
					.optional()
					.describe("Ex.: 'Saldo bate com o extrato em 31/10'."),
			},
		},
		(input) => runAction(() => markPeriodReconciledAction(input)),
	);
}
