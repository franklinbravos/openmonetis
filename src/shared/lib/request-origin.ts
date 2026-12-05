import { headers } from "next/headers";
import { getAppUrl } from "@/shared/lib/app-url";

function isLoopbackHost(host: string): boolean {
	const hostname = host.replace(/:\d+$/, "").replace(/^\[|\]$/g, "");
	return (
		hostname === "localhost" ||
		hostname === "127.0.0.1" ||
		hostname === "::1" ||
		hostname === "0.0.0.0"
	);
}

/**
 * URL pública do app vista pela requisição atual (host e protocolo do proxy).
 *
 * Para links que outra máquina vai abrir (servidor MCP, link de upload): o
 * APP_URL pode ter ficado com o endereço de desenvolvimento, e o host da
 * requisição é o que o usuário de fato acessou. Fora de uma requisição, ou
 * quando o acesso é local, volta para o APP_URL.
 */
export async function getPublicAppUrl(path = ""): Promise<string> {
	try {
		const requestHeaders = await headers();
		const host =
			requestHeaders.get("x-forwarded-host")?.split(",")[0]?.trim() ||
			requestHeaders.get("host")?.trim();
		if (host && !isLoopbackHost(host)) {
			const proto =
				requestHeaders.get("x-forwarded-proto")?.split(",")[0]?.trim() ||
				"https";
			const suffix = path ? (path.startsWith("/") ? path : `/${path}`) : "";
			return `${proto}://${host}${suffix}`;
		}
	} catch {
		// Fora do contexto de uma requisição: usa o APP_URL.
	}
	return getAppUrl(path);
}
