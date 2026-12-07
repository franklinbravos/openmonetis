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
	buildReturnToAppUrl,
	createNativeHandoffCode,
	parseNativeGoogleState,
} from "@/shared/lib/auth/native-app";

function resolveRedirectUri(request: NextRequest): string {
	const requestUrl = new URL(request.url);
	const fromRequest = `${requestUrl.origin}${requestUrl.pathname}`;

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
			new URL("/?error=oauth_callback_failed", request.url),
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
		const loginUrl = new URL("/", request.url);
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
				new URL("/?error=oauth_callback_failed", request.url),
			),
		);
	}

	const redirectUri = resolveRedirectUri(request);
	const result = await exchangeGoogleAuthCode(code, redirectUri);

	if (!result.ok) {
		const loginUrl = new URL("/", request.url);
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
		NextResponse.redirect(new URL("/dashboard", request.url)),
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
	const back = (params: Record<string, string>) =>
		NextResponse.redirect(buildReturnToAppUrl({ state, ...params }));

	if (oauthError) return back({ error: oauthError });

	const code = new URL(request.url).searchParams.get("code");
	if (!code) return back({ error: "oauth_callback_failed" });

	const result = await exchangeGoogleCodeForProfile(
		code,
		resolveRedirectUri(request),
	);
	if (!result.ok) return back({ error: result.error });

	try {
		await ensureAuthUser(result.profile);
	} catch (error) {
		if (error instanceof Error && error.message === "signup_disabled") {
			return back({ error: "signup_disabled" });
		}
		console.error("Native Google login failed:", error);
		return back({ error: "oauth_callback_failed" });
	}

	return back({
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
