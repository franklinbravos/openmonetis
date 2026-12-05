import { loadAppUser } from "@/features/mcp/lib/auth";
import {
	storeInvoiceFile,
	verifyInvoiceUploadToken,
} from "@/features/mcp/lib/invoice-files";
import { ActionError } from "@/shared/lib/actions/action-error";
import { runWithApiIdentity } from "@/shared/lib/auth/api-identity";

const escapeHtml = (value: string) =>
	value
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");

function formatPeriod(period: string) {
	const [year, month] = period.split("-");
	const names = [
		"jan",
		"fev",
		"mar",
		"abr",
		"mai",
		"jun",
		"jul",
		"ago",
		"set",
		"out",
		"nov",
		"dez",
	];
	return `${names[Number(month) - 1] ?? month}/${year}`;
}

/**
 * HTML avulso servido pela rota de upload, fora do tema do app (sem Tailwind
 * nem tokens), por isso as cores são literais.
 * design-token: ALLOWED
 */
function page(title: string, body: string, status = 200) {
	const html = `<!doctype html>
<html lang="pt-BR"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<meta name="robots" content="noindex"><title>${escapeHtml(title)} · OpenMonetis</title>
<style>
:root{color-scheme:light dark;--bg:#f6f7fb;--card:#fff;--fg:#1b1f2a;--muted:#5d6475;--primary:#3556b1;--border:#dde1ea;--ok:#1f7a4d;--err:#b42318}
@media (prefers-color-scheme:dark){:root{--bg:#0f1115;--card:#171a21;--fg:#e8eaf0;--muted:#9aa1b2;--primary:#7d97e0;--border:#2a2f3a;--ok:#4cc38a;--err:#f2867a}}
*{box-sizing:border-box}body{margin:0;min-height:100vh;display:grid;place-items:center;background:var(--bg);color:var(--fg);font:15px/1.5 system-ui,-apple-system,Segoe UI,sans-serif;padding:16px}
main{width:100%;max-width:440px;background:var(--card);border:1px solid var(--border);border-radius:14px;padding:24px}
h1{font-size:18px;margin:0 0 4px}p{margin:0 0 16px;color:var(--muted)}
.drop{display:block;border:2px dashed var(--border);border-radius:10px;padding:24px;text-align:center;cursor:pointer;margin-bottom:16px}
.drop:hover{border-color:var(--primary)}input[type=file]{width:100%}
button{width:100%;border:0;border-radius:8px;padding:12px;background:var(--primary);color:#fff;font-weight:600;font-size:15px;cursor:pointer}
button:disabled{opacity:.6;cursor:wait}.ok{color:var(--ok)}.err{color:var(--err)}
</style></head><body><main>${body}</main></body></html>`;
	return new Response(html, {
		status,
		headers: {
			"Content-Type": "text/html; charset=utf-8",
			"Cache-Control": "no-store",
			"Referrer-Policy": "no-referrer",
			"X-Frame-Options": "DENY",
			"Content-Security-Policy":
				"default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; base-uri 'none'; frame-ancestors 'none'",
		},
	});
}

/**
 * Quem chama é um programa (curl no ambiente de código do Claude Chat), não o
 * navegador: responde em JSON. O navegador sempre pede text/html.
 */
function wantsJson(request: Request): boolean {
	const accept = request.headers.get("accept") ?? "";
	return accept.includes("application/json") || !accept.includes("text/html");
}

function json(body: Record<string, unknown>, status = 200) {
	return Response.json(body, {
		status,
		headers: { "Cache-Control": "no-store", "Referrer-Policy": "no-referrer" },
	});
}

const DEFAULT_FILE_NAME = "fatura.pdf";

/** Lê o arquivo do multipart (campo `file`) ou do corpo cru da requisição. */
async function readUploadedFile(
	request: Request,
): Promise<{ name: string; type: string | null; bytes: Uint8Array }> {
	const contentType = request.headers.get("content-type") ?? "";
	if (contentType.includes("multipart/form-data")) {
		const form = await request.formData();
		const file = form.get("file");
		if (!(file instanceof File) || file.size === 0) {
			throw new ActionError("Selecione um arquivo.");
		}
		return {
			name: file.name || DEFAULT_FILE_NAME,
			type: file.type || null,
			bytes: new Uint8Array(await file.arrayBuffer()),
		};
	}

	const url = new URL(request.url);
	const name =
		url.searchParams.get("fileName")?.trim() ||
		request.headers.get("x-file-name")?.trim() ||
		DEFAULT_FILE_NAME;
	const bytes = new Uint8Array(await request.arrayBuffer());
	if (bytes.byteLength === 0) throw new ActionError("Arquivo vazio.");
	return {
		name,
		type:
			contentType && !contentType.includes("application/octet-stream")
				? contentType.split(";")[0].trim()
				: null,
		bytes,
	};
}

export async function handleInvoiceUploadPage(request: Request, token: string) {
	const payload = verifyInvoiceUploadToken(token);
	const json_ = request.method !== "GET" && wantsJson(request);
	if (!payload) {
		if (json_) {
			return json(
				{
					ok: false,
					error:
						"Link inválido ou expirado. Gere outro com create_invoice_upload_link.",
				},
				410,
			);
		}
		return page(
			"Link expirado",
			`<h1 class="err">Link inválido ou expirado</h1><p>Peça ao Claude um novo link para enviar o arquivo.</p>`,
			410,
		);
	}

	const target = `${escapeHtml(payload.label)} · ${formatPeriod(payload.period)}`;

	if (request.method === "GET") {
		return page(
			"Enviar fatura",
			`<h1>Enviar arquivo</h1><p>${target}</p>
<form method="post" enctype="multipart/form-data" onsubmit="this.querySelector('button').disabled=true">
<label class="drop">Selecione o PDF (ou OFX/CSV/XLS)<br><br><input type="file" name="file" accept=".pdf,.ofx,.csv,.xls,.xlsx" required></label>
<button type="submit">Guardar no OpenMonetis</button></form>`,
		);
	}

	try {
		const file = await readUploadedFile(request);
		const user = await loadAppUser(payload.userId);
		if (!user) throw new ActionError("Usuário não encontrado.");

		const stored = await runWithApiIdentity(user, async () =>
			storeInvoiceFile({
				target: payload,
				fileName: file.name,
				bytes: file.bytes,
				mimeType: file.type,
				sourceTotal: payload.sourceTotal,
			}),
		);

		if (json_) {
			return json({
				ok: true,
				importBatchId: stored.importBatchId,
				fileName: stored.fileName,
				target: `${payload.label} · ${payload.period}`,
			});
		}

		return page(
			"Arquivo guardado",
			`<h1 class="ok">Arquivo guardado ✓</h1><p>${target}</p><p>${escapeHtml(stored.fileName)} já está no histórico de importações. Pode fechar esta página e voltar à conversa.</p>`,
		);
	} catch (error) {
		const message =
			error instanceof ActionError
				? error.message
				: "Algo deu errado. Tente novamente.";
		if (!(error instanceof ActionError)) {
			console.error("[MCP upload] Falha ao guardar arquivo:", error);
		}
		if (json_) return json({ ok: false, error: message }, 400);
		return page(
			"Erro no envio",
			`<h1 class="err">Não foi possível guardar</h1><p>${escapeHtml(message)}</p><p><a href="">Tentar de novo</a></p>`,
			400,
		);
	}
}
