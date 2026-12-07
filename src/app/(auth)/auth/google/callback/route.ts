import { type NextRequest, NextResponse } from "next/server";
import { ensureAuthUser } from "@/shared/lib/auth/google-auth-session";
import {
	GOOGLE_OAUTH_REDIRECT_URI_COOKIE,
	getGoogleOAuthCallbackPath,
} from "@/shared/lib/auth/google-callback-url";
import { isGoogleOAuthConfigured } from "@/shared/lib/auth/google-env";
import {
	exchangeGoogleAuthCode,
	exchangeGoogleCodeForProfile,
} from "@/shared/lib/auth/google-exchange";
import {
	buildNativeReturnPath,
	createNativeHandoffCode,
	parseNativeGoogleState,
} from "@/shared/lib/auth/native-app";
import { getPublicAppUrl } from "@/shared/lib/request-origin";

async function resolveRedirectUri(request: NextRequest): Promise<string> {
	// Atrás do proxy, request.url pode vir com o endereço interno (0.0.0.0:3000)
	const fromRequest = await getPublicAppUrl(getGoogleOAuthCallbackPath());

	const cookieValue = request.cookies.get(
		GOOGLE_OAUTH_REDIRECT_URI_COOKIE,
	)?.value;
	if (cookieValue) {
		try {
			return decodeURIComponent(cookieValue);
		} catch {
			return fromRequest;
		}
	}

	return fromRequest;
}

export async function GET(request: NextRequest) {
	if (!isGoogleOAuthConfigured()) {
		return NextResponse.redirect(
			await getPublicAppUrl("/?error=oauth_callback_failed"),
		);
	}

	const requestUrl = new URL(request.url);
	const oauthError = requestUrl.searchParams.get("error");
	const nativeState = parseNativeGoogleState(
		requestUrl.searchParams.get("state"),
	);

	if (nativeState) {
		return clearRedirectCookie(
			await handleNativeCallback(request, nativeState, oauthError),
		);
	}

	if (oauthError) {
		const loginUrl = new URL(await getPublicAppUrl("/"));
		loginUrl.searchParams.set("error", oauthError);
		const description = requestUrl.searchParams.get("error_description");
		if (description) {
			loginUrl.searchParams.set("error_description", description);
		}
		return clearRedirectCookie(NextResponse.redirect(loginUrl));
	}

	const code = requestUrl.searchParams.get("code");
	if (!code) {
		return clearRedirectCookie(
			NextResponse.redirect(
				await getPublicAppUrl("/?error=oauth_callback_failed"),
			),
		);
	}

	const redirectUri = await resolveRedirectUri(request);
	const result = await exchangeGoogleAuthCode(code, redirectUri);

	if (!result.ok) {
		const loginUrl = new URL(await getPublicAppUrl("/"));
		loginUrl.searchParams.set("error", result.error);
		return clearRedirectCookie(NextResponse.redirect(loginUrl));
	}

	const expectedPath = getGoogleOAuthCallbackPath();
	if (!requestUrl.pathname.endsWith(expectedPath)) {
		console.warn(
			`Google OAuth callback em path inesperado: ${requestUrl.pathname}`,
		);
	}

	return clearRedirectCookie(
		NextResponse.redirect(await getPublicAppUrl("/dashboard")),
	);
}

/**
 * Login pelo app Android: não cria sessão na Custom Tab. Garante o usuário e
 * devolve ao app um código curto, assinado e preso ao challenge PKCE do app.
 */
async function handleNativeCallback(
	request: NextRequest,
	{ state, challenge }: { state: string; challenge: string },
	oauthError: string | null,
): Promise<NextResponse> {
	// 303 para uma página própria: recarregar não reenvia o código do Google
	// (que só vale uma vez) e o botão garante o toque que o Chrome exige.
	const back = async (params: Record<string, string>) =>
		NextResponse.redirect(
			await getPublicAppUrl(buildNativeReturnPath({ state, ...params })),
			303,
		);

	if (oauthError) return await back({ error: oauthError });

	const code = new URL(request.url).searchParams.get("code");
	if (!code) return await back({ error: "oauth_callback_failed" });

	const result = await exchangeGoogleCodeForProfile(
		code,
		await resolveRedirectUri(request),
	);
	if (!result.ok) return await back({ error: result.error });

	try {
		await ensureAuthUser(result.profile);
	} catch (error) {
		if (error instanceof Error && error.message === "signup_disabled") {
			return await back({ error: "signup_disabled" });
		}
		console.error("Native Google login failed:", error);
		return await back({ error: "oauth_callback_failed" });
	}

	return await back({
		code: createNativeHandoffCode(result.profile.email, challenge),
	});
}

function clearRedirectCookie(response: NextResponse): NextResponse {
	response.cookies.set(GOOGLE_OAUTH_REDIRECT_URI_COOKIE, "", {
		path: "/",
		maxAge: 0,
	});
	return response;
}
