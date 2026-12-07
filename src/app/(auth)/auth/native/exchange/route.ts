import { type NextRequest, NextResponse } from "next/server";
import { establishSessionForEmail } from "@/shared/lib/auth/google-auth-session";
import { verifyNativeHandoffCode } from "@/shared/lib/auth/native-app";

/**
 * Chamado pelo WebView do app Android (POST de formulário) com o código que
 * voltou da Custom Tab e o verifier PKCE guardado pelo app. Cria a sessão
 * Supabase nos cookies do WebView e segue para o dashboard.
 */
export async function POST(request: NextRequest) {
	const fail = (error: string) =>
		NextResponse.redirect(
			new URL(`/?error=${encodeURIComponent(error)}`, request.url),
			303,
		);

	let code: string | null = null;
	let verifier: string | null = null;
	try {
		const form = await request.formData();
		code = form.get("code")?.toString() ?? null;
		verifier = form.get("verifier")?.toString() ?? null;
	} catch {
		return fail("oauth_callback_failed");
	}

	if (!code || !verifier || verifier.length < 43 || verifier.length > 128) {
		return fail("oauth_callback_failed");
	}

	const handoff = verifyNativeHandoffCode(code, verifier);
	if (!handoff) return fail("oauth_callback_failed");

	const result = await establishSessionForEmail(handoff.email);
	if (!result.ok) return fail("oauth_callback_failed");

	return NextResponse.redirect(new URL("/dashboard", request.url), 303);
}
