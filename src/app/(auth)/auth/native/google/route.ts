import { type NextRequest, NextResponse } from "next/server";
import {
	GOOGLE_OAUTH_REDIRECT_URI_COOKIE,
	getGoogleOAuthCallbackUrl,
} from "@/shared/lib/auth/google-callback-url";
import {
	getGoogleClientId,
	isGoogleOAuthConfigured,
} from "@/shared/lib/auth/google-env";
import {
	buildNativeGoogleState,
	isValidNativeState,
	isValidPkceChallenge,
} from "@/shared/lib/auth/native-app";
import { getPublicAppUrl } from "@/shared/lib/request-origin";

/**
 * Início do login com Google pelo app Android (aberto numa Custom Tab).
 * Recebe o state e o challenge PKCE gerados pelo app e segue para o Google.
 * O retorno cai em /auth/google/callback, que reconhece o state `native.`.
 */
export async function GET(request: NextRequest) {
	const clientId = getGoogleClientId();
	if (!isGoogleOAuthConfigured() || !clientId) {
		return NextResponse.json(
			{ error: "Login com Google não está configurado." },
			{ status: 503 },
		);
	}

	const params = request.nextUrl.searchParams;
	const state = params.get("state");
	const challenge = params.get("challenge");

	if (!isValidNativeState(state) || !isValidPkceChallenge(challenge)) {
		return NextResponse.json(
			{ error: "Requisição inválida." },
			{ status: 400 },
		);
	}

	// Host público da requisição (proxy), não o APP_URL: em produção o APP_URL
	// pode ter ficado com o endereço de desenvolvimento (localhost).
	const redirectUri = getGoogleOAuthCallbackUrl(await getPublicAppUrl());

	const googleUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
	googleUrl.searchParams.set("client_id", clientId);
	googleUrl.searchParams.set("redirect_uri", redirectUri);
	googleUrl.searchParams.set("response_type", "code");
	googleUrl.searchParams.set("scope", "openid email profile");
	googleUrl.searchParams.set("prompt", "select_account");
	googleUrl.searchParams.set("state", buildNativeGoogleState(state, challenge));

	const response = NextResponse.redirect(googleUrl);
	response.cookies.set(
		GOOGLE_OAUTH_REDIRECT_URI_COOKIE,
		redirectUri, // o Next já codifica o valor do cookie
		{ path: "/", maxAge: 600, sameSite: "lax", httpOnly: true },
	);
	return response;
}
