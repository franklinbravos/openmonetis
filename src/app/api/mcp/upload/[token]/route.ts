import { handleInvoiceUploadPage } from "@/features/mcp/lib/upload-page";

/**
 * Página de upload de fatura/extrato gerada por `create_invoice_upload_link`.
 * O token assinado (30 min) define usuário, cartão/conta e mês — não há sessão.
 */
type RouteContext = { params: Promise<{ token: string }> };

export async function GET(request: Request, context: RouteContext) {
	const { token } = await context.params;
	return handleInvoiceUploadPage(request, token);
}

export async function POST(request: Request, context: RouteContext) {
	const { token } = await context.params;
	return handleInvoiceUploadPage(request, token);
}
