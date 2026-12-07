import crypto from "node:crypto";

/** Prefixo dos tokens MCP (acesso completo via Claude). Tokens do Companion usam só `opm_`. */
export const MCP_TOKEN_PREFIX = "opm_mcp_";

/**
 * Hash a token using SHA-256
 */
export function hashToken(token: string): string {
	return crypto.createHash("sha256").update(token).digest("hex");
}

/**
 * Extract bearer token from Authorization header
 */
export function extractBearerToken(authHeader: string | null): string | null {
	if (!authHeader) return null;
	const match = authHeader.match(/^Bearer\s+(.+)$/i);
	return match ? match[1] : null;
}

/** Gera um token de dispositivo (`opm_…`) — só o hash vai para o banco. */
export function generateDeviceToken(): string {
	return `opm_${crypto.randomBytes(32).toString("base64url")}`;
}
