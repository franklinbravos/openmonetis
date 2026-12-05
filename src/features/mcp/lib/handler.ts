import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import { authenticateMcpRequest } from "@/features/mcp/lib/auth";
import { createOpenMonetisMcpServer } from "@/features/mcp/lib/server";
import { version as APP_VERSION } from "@/package.json";
import { runWithApiIdentity } from "@/shared/lib/auth/api-identity";
import { getPublicAppUrl } from "@/shared/lib/request-origin";

function jsonRpcError(status: number, message: string) {
	return Response.json(
		{ jsonrpc: "2.0", error: { code: -32001, message }, id: null },
		{
			status,
			headers:
				status === 401
					? { "WWW-Authenticate": 'Bearer realm="openmonetis-mcp"' }
					: undefined,
		},
	);
}

/**
 * Atende uma requisição MCP (Streamable HTTP, sem sessão).
 *
 * Cada requisição cria um servidor novo — o que mantém o handler stateless e
 * compatível com múltiplas instâncias/serverless. Toda a execução das
 * ferramentas roda dentro de `runWithApiIdentity`, então as Server Actions
 * enxergam o dono do token como usuário logado.
 */
export async function handleMcpRequest(
	request: Request,
	pathToken?: string | null,
): Promise<Response> {
	const auth = await authenticateMcpRequest(request, pathToken);
	if (!auth.ok) return jsonRpcError(auth.status, auth.error);

	const appOrigin = (await getPublicAppUrl()).replace(/\/$/, "") || undefined;

	return runWithApiIdentity(auth.user, async () => {
		const server = createOpenMonetisMcpServer(APP_VERSION, appOrigin);
		const transport = new WebStandardStreamableHTTPServerTransport({
			sessionIdGenerator: undefined,
			enableJsonResponse: true,
		});

		try {
			await server.connect(transport);
			return await transport.handleRequest(request);
		} catch (error) {
			console.error("[MCP] Falha ao processar requisição:", error);
			return jsonRpcError(500, "Algo deu errado");
		}
	});
}
