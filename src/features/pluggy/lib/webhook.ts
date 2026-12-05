import crypto from "node:crypto";
import { getAppUrl } from "@/shared/lib/app-url";

/**
 * O Pluggy não assina as chamadas de webhook. A URL carrega um token que
 * identifica o dono e é assinado com APP_SECRET — sem ele, a rota não aceita
 * nada. O token não expira: é revogado trocando o APP_SECRET ou recriando a
 * conexão.
 */
function sign(ownerUserId: string) {
	const secret = process.env.APP_SECRET;
	if (!secret) throw new Error("APP_SECRET is required.");
	return crypto
		.createHmac("sha256", `pluggy-webhook:${secret}`)
		.update(ownerUserId)
		.digest("base64url");
}

export function buildPluggyWebhookToken(ownerUserId: string) {
	return `${Buffer.from(ownerUserId).toString("base64url")}.${sign(ownerUserId)}`;
}

export function verifyPluggyWebhookToken(token: string): string | null {
	const [encoded, signature] = token.split(".");
	if (!encoded || !signature) return null;
	let ownerUserId: string;
	try {
		ownerUserId = Buffer.from(encoded, "base64url").toString("utf8");
	} catch {
		return null;
	}
	const expected = sign(ownerUserId);
	if (
		expected.length !== signature.length ||
		!crypto.timingSafeEqual(Buffer.from(expected), Buffer.from(signature))
	) {
		return null;
	}
	return ownerUserId;
}

/**
 * URL pública do webhook, ou null quando o app roda em endereço que o Pluggy
 * não alcança (localhost/HTTP) — aí a sincronização fica só pelo botão.
 */
export function resolvePluggyWebhookUrl(ownerUserId: string): string | null {
	const url = getAppUrl(
		`/api/pluggy/webhook/${buildPluggyWebhookToken(ownerUserId)}`,
	);
	try {
		const parsed = new URL(url);
		const local = ["localhost", "127.0.0.1", "[::1]", "0.0.0.0"].includes(
			parsed.hostname,
		);
		return parsed.protocol === "https:" && !local ? url : null;
	} catch {
		return null;
	}
}
