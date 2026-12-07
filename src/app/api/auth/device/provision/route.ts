import { and, eq, isNull } from "drizzle-orm";
import { connection, NextResponse } from "next/server";
import { z } from "zod";
import { apiTokens } from "@/db/schema";
import { generateDeviceToken, hashToken } from "@/shared/lib/auth/api-token";
import { getOptionalUserSession } from "@/shared/lib/auth/server";
import { db } from "@/shared/lib/db";

/**
 * Provisiona o token da inbox para o app Android a partir da sessão web
 * (cookies do WebView), sem o usuário colar token. Cada aparelho tem um token:
 * provisionar de novo revoga o anterior do mesmo aparelho.
 *
 * Exige o header `X-OpenMonetis-App`, o que força preflight CORS e impede que
 * outro site dispare a criação com os cookies do usuário.
 */
const bodySchema = z.object({
	deviceId: z
		.string()
		.regex(/^[A-Za-z0-9-]{8,64}$/, "Identificador do aparelho inválido"),
	deviceName: z.string().trim().min(1).max(60),
});

const TOKEN_TTL_MS = 365 * 24 * 60 * 60 * 1000;

const rateLimitMap = new Map<string, { count: number; resetAt: number }>();
const RATE_LIMIT = 10;
const RATE_WINDOW = 60 * 1000;

function checkRateLimit(userId: string): boolean {
	const now = Date.now();
	const entry = rateLimitMap.get(userId);
	if (!entry || entry.resetAt < now) {
		rateLimitMap.set(userId, { count: 1, resetAt: now + RATE_WINDOW });
		return true;
	}
	if (entry.count >= RATE_LIMIT) return false;
	entry.count++;
	return true;
}

export async function POST(request: Request) {
	await connection();

	if (request.headers.get("x-openmonetis-app") !== "android") {
		return NextResponse.json({ error: "Requisição inválida" }, { status: 400 });
	}

	const session = await getOptionalUserSession();
	if (!session) {
		return NextResponse.json({ error: "Não autenticado" }, { status: 401 });
	}

	const userId = session.user.id;
	if (!checkRateLimit(userId)) {
		return NextResponse.json(
			{ error: "Limite de requisições excedido", retryAfter: 60 },
			{ status: 429 },
		);
	}

	try {
		const { deviceId, deviceName } = bodySchema.parse(await request.json());
		const name = `App Android · ${deviceName} (${deviceId.slice(0, 8)})`;

		const token = generateDeviceToken();
		const expiresAt = new Date(Date.now() + TOKEN_TTL_MS);

		await db
			.update(apiTokens)
			.set({ revokedAt: new Date() })
			.where(
				and(
					eq(apiTokens.userId, userId),
					eq(apiTokens.name, name),
					isNull(apiTokens.revokedAt),
				),
			);

		const [created] = await db
			.insert(apiTokens)
			.values({
				userId,
				name,
				tokenHash: hashToken(token),
				tokenPrefix: token.substring(0, 10),
				expiresAt,
			})
			.returning({ id: apiTokens.id });

		return NextResponse.json({
			token,
			tokenId: created.id,
			tokenName: name,
			expiresAt: expiresAt.toISOString(),
		});
	} catch (error) {
		if (error instanceof z.ZodError) {
			return NextResponse.json(
				{ error: error.issues[0]?.message ?? "Dados inválidos" },
				{ status: 400 },
			);
		}
		console.error("[API] Error provisioning device token:", error);
		return NextResponse.json({ error: "Algo deu errado" }, { status: 500 });
	}
}
