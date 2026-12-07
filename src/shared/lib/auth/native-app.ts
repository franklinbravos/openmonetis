import crypto from "node:crypto";

/**
 * Integração com o app Android do OpenMonetis (WebView + captura de notificações).
 *
 * Login com Google: o Google bloqueia OAuth dentro de WebView, então o app abre o
 * fluxo numa Custom Tab (Chrome). O callback não cria sessão no Chrome: devolve ao
 * app, por deep link, um código assinado e curto. O app troca esse código — junto
 * com o `verifier` que só ele conhece (PKCE) — por uma sessão dentro do WebView.
 */

export const NATIVE_APP_PACKAGE = "br.com.openmonetis.app";
export const NATIVE_APP_SCHEME = "openmonetis";
export const NATIVE_GOOGLE_STATE_PREFIX = "native.";

const HANDOFF_TTL_MS = 2 * 60 * 1000;
const BASE64URL_43 = /^[A-Za-z0-9_-]{43}$/;
const STATE_PATTERN = /^[A-Za-z0-9_-]{16,64}$/;

type HandoffPayload = {
	email: string;
	challenge: string;
	exp: number;
};

function getHandoffSecret(): Buffer {
	const secret = process.env.APP_SECRET;
	if (!secret) throw new Error("APP_SECRET is required.");
	return crypto
		.createHash("sha256")
		.update(`openmonetis-native-handoff:${secret}`)
		.digest();
}

function sign(data: string): string {
	return crypto
		.createHmac("sha256", getHandoffSecret())
		.update(data)
		.digest("base64url");
}

export function isValidNativeState(state: string | null): state is string {
	return Boolean(state && STATE_PATTERN.test(state));
}

export function isValidPkceChallenge(
	challenge: string | null,
): challenge is string {
	return Boolean(challenge && BASE64URL_43.test(challenge));
}

/** state enviado ao Google: `native.<state do app>.<challenge>`. */
export function buildNativeGoogleState(
	state: string,
	challenge: string,
): string {
	return `${NATIVE_GOOGLE_STATE_PREFIX}${state}.${challenge}`;
}

export function parseNativeGoogleState(
	value: string | null,
): { state: string; challenge: string } | null {
	if (!value?.startsWith(NATIVE_GOOGLE_STATE_PREFIX)) return null;
	const [state, challenge] = value
		.slice(NATIVE_GOOGLE_STATE_PREFIX.length)
		.split(".");
	if (!isValidNativeState(state ?? null)) return null;
	if (!isValidPkceChallenge(challenge ?? null)) return null;
	return { state, challenge };
}

export function createNativeHandoffCode(
	email: string,
	challenge: string,
): string {
	const payload: HandoffPayload = {
		email,
		challenge,
		exp: Date.now() + HANDOFF_TTL_MS,
	};
	const data = Buffer.from(JSON.stringify(payload)).toString("base64url");
	return `${data}.${sign(data)}`;
}

/** Valida assinatura, validade e o verifier (sha256(verifier) == challenge). */
export function verifyNativeHandoffCode(
	code: string,
	verifier: string,
): { email: string } | null {
	const [data, signature] = code.split(".");
	if (!data || !signature) return null;

	const expected = Buffer.from(sign(data));
	const received = Buffer.from(signature);
	if (
		expected.length !== received.length ||
		!crypto.timingSafeEqual(expected, received)
	) {
		return null;
	}

	let payload: HandoffPayload;
	try {
		payload = JSON.parse(Buffer.from(data, "base64url").toString("utf8"));
	} catch {
		return null;
	}

	if (typeof payload.exp !== "number" || payload.exp < Date.now()) return null;
	if (typeof payload.email !== "string" || !payload.email) return null;

	const computed = crypto
		.createHash("sha256")
		.update(verifier)
		.digest("base64url");
	if (computed !== payload.challenge) return null;

	return { email: payload.email };
}

/**
 * URL que devolve o usuário da Custom Tab ao app. Usa `intent://` com o pacote
 * explícito para que só o app oficial receba o código.
 */
export function buildReturnToAppUrl(params: Record<string, string>): string {
	// (usada pela página /auth/native/return — ver renderReturnToAppPage)
	const query = new URLSearchParams(params).toString();
	return `intent://auth/google?${query}#Intent;scheme=${NATIVE_APP_SCHEME};package=${NATIVE_APP_PACKAGE};end`;
}

/** Caminho da página que devolve ao app (recarregar não reusa o código do Google). */
export function buildNativeReturnPath(params: Record<string, string>): string {
	return `/auth/native/return?${new URLSearchParams(params).toString()}`;
}

function escapeHtml(value: string): string {
	return value
		.replace(/&/g, "&amp;")
		.replace(/</g, "&lt;")
		.replace(/>/g, "&gt;")
		.replace(/"/g, "&quot;")
		.replace(/'/g, "&#39;");
}

/**
 * Página de retorno ao app. Tenta abrir o app sozinha e mostra um botão: o Chrome
 * pode bloquear abrir um app a partir de redirecionamento sem toque do usuário.
 */
export function renderReturnToAppPage(
	params: Record<string, string>,
	failed: boolean,
): string {
	const intentUrl = buildReturnToAppUrl(params);
	const href = escapeHtml(intentUrl);
	const message = failed
		? "Não foi possível entrar com o Google. Volte ao app para tentar de novo."
		: "Login confirmado. Volte ao app para continuar.";

	return `<!DOCTYPE html>
<html lang="pt-BR">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<meta name="robots" content="noindex">
<title>OpenMonetis</title>
<style>
body{margin:0;min-height:100vh;display:flex;align-items:center;justify-content:center;font-family:system-ui,-apple-system,sans-serif;background:#fafcfe;color:#111827}
main{max-width:360px;padding:32px 24px;text-align:center}
p{font-size:17px;line-height:1.5;margin:0 0 24px}
a{display:block;padding:14px 20px;border-radius:12px;background:#3556b1;color:#fff;font-weight:600;text-decoration:none;font-size:17px}
</style>
</head>
<body>
<main>
<p>${escapeHtml(message)}</p>
<a id="voltar" href="${href}">Voltar para o app</a>
</main>
<script>setTimeout(function(){window.location.replace(document.getElementById("voltar").href)},150)</script>
</body>
</html>`;
}
