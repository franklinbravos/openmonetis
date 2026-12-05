import { handleMcpRequest } from "@/features/mcp/lib/handler";

/**
 * Servidor MCP do OpenMonetis (Streamable HTTP).
 * Autenticação: `Authorization: Bearer opm_mcp_...` (token criado em Ajustes).
 */
export async function POST(request: Request) {
	return handleMcpRequest(request);
}

export async function GET(request: Request) {
	return handleMcpRequest(request);
}

export async function DELETE(request: Request) {
	return handleMcpRequest(request);
}
