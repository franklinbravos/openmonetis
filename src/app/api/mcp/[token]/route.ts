import { handleMcpRequest } from "@/features/mcp/lib/handler";

/**
 * Variante com o token no caminho (`/api/mcp/opm_mcp_...`) para clientes que
 * só aceitam uma URL, como o conector personalizado do Claude.ai. Trate essa
 * URL como uma senha.
 */
type RouteContext = { params: Promise<{ token: string }> };

async function handle(request: Request, context: RouteContext) {
	const { token } = await context.params;
	return handleMcpRequest(request, token);
}

export const POST = handle;
export const GET = handle;
export const DELETE = handle;
