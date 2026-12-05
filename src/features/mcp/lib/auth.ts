import { and, eq, gt, isNull } from "drizzle-orm";
import { apiTokens } from "@/db/schema";
import {
	extractBearerToken,
	hashToken,
	MCP_TOKEN_PREFIX,
} from "@/shared/lib/auth/api-token";
import type { AppUser } from "@/shared/lib/auth/server";
import { db } from "@/shared/lib/db";
import { getSupabaseAdmin } from "@/shared/lib/supabase/admin";

const RATE_LIMIT = 120;
const RATE_WINDOW_MS = 60 * 1000;
const rateLimitMap = new Map<string, { count: number; resetAt: number }>();

function checkRateLimit(tokenId: string): boolean {
	const now = Date.now();
	const current = rateLimitMap.get(tokenId);

	if (!current || current.resetAt < now) {
		rateLimitMap.set(tokenId, { count: 1, resetAt: now + RATE_WINDOW_MS });
		return true;
	}

	if (current.count >= RATE_LIMIT) return false;
	current.count++;
	return true;
}

export type McpAuthResult =
	| { ok: true; user: AppUser }
	| { ok: false; status: 401 | 429; error: string };

function resolveClientIp(request: Request): string | null {
	return (
		request.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ||
		request.headers.get("x-real-ip") ||
		null
	);
}

/**
 * Cache do usuário do token. Sem ele, cada chamada MCP consultava a API de
 * autenticação do Supabase — uma conciliação com centenas de chamadas
 * esgotava o rate limit do Auth (429), o que também derrubava a sessão do
 * usuário no navegador.
 */
const USER_CACHE_TTL_MS = 5 * 60 * 1000;
const userCache = new Map<string, { user: AppUser; expiresAt: number }>();

export async function loadAppUser(userId: string): Promise<AppUser | null> {
	const cached = userCache.get(userId);
	if (cached && cached.expiresAt > Date.now()) return cached.user;

	let result = await getSupabaseAdmin().auth.admin.getUserById(userId);
	// Nova tentativa só em falha transitória de rede — nunca em 429, que só
	// pioraria o limite estourado.
	if (result.error && result.error.status !== 429) {
		await new Promise((resolve) => setTimeout(resolve, 400));
		result = await getSupabaseAdmin().auth.admin.getUserById(userId);
	}
	const { data, error } = result;
	if (error || !data.user) {
		// Rate limit com usuário já conhecido: segue com o cache vencido.
		if (cached && error?.status === 429) return cached.user;
		return null;
	}

	const metadata = data.user.user_metadata ?? {};
	const user: AppUser = {
		id: data.user.id,
		name:
			(typeof metadata.name === "string" && metadata.name) ||
			data.user.email?.split("@")[0] ||
			"Usuário",
		email: data.user.email ?? "",
		image:
			(typeof metadata.avatar_url === "string" && metadata.avatar_url) || null,
		mustChangePassword: Boolean(metadata.must_change_password),
		emailVerified: Boolean(data.user.email_confirmed_at),
	};
	userCache.set(userId, { user, expiresAt: Date.now() + USER_CACHE_TTL_MS });
	return user;
}

/**
 * Autentica uma requisição MCP.
 *
 * Aceita o token no header `Authorization: Bearer opm_mcp_...` ou, para
 * clientes que só aceitam uma URL (conector personalizado do Claude.ai), no
 * próprio caminho `/api/mcp/<token>`.
 */
export async function authenticateMcpRequest(
	request: Request,
	pathToken?: string | null,
): Promise<McpAuthResult> {
	const token =
		extractBearerToken(request.headers.get("Authorization")) ??
		pathToken ??
		null;

	if (!token?.startsWith(MCP_TOKEN_PREFIX)) {
		return { ok: false, status: 401, error: "Token MCP ausente ou inválido." };
	}

	const tokenRecord = await db.query.apiTokens.findFirst({
		where: and(
			eq(apiTokens.tokenHash, hashToken(token)),
			isNull(apiTokens.revokedAt),
			gt(apiTokens.expiresAt, new Date()),
		),
	});

	if (!tokenRecord) {
		return { ok: false, status: 401, error: "Token inválido ou revogado." };
	}

	if (!checkRateLimit(tokenRecord.id)) {
		return {
			ok: false,
			status: 429,
			error: "Limite de requisições excedido. Tente em 1 minuto.",
		};
	}

	const user = await loadAppUser(tokenRecord.userId);
	if (!user) {
		return {
			ok: false,
			status: 401,
			error: "Usuário do token não encontrado.",
		};
	}

	await db
		.update(apiTokens)
		.set({ lastUsedAt: new Date(), lastUsedIp: resolveClientIp(request) })
		.where(eq(apiTokens.id, tokenRecord.id));

	return { ok: true, user };
}
