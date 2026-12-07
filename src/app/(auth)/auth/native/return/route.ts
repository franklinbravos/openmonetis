import { type NextRequest, NextResponse } from "next/server";
import {
	isValidNativeState,
	renderReturnToAppPage,
} from "@/shared/lib/auth/native-app";

const CODE_PATTERN = /^[A-Za-z0-9._-]{1,4096}$/;

/**
 * Página intermediária do login Google do app: devolve state + código (ou erro)
 * ao app por `intent://`. Pode ser recarregada sem invalidar o login.
 */
export async function GET(request: NextRequest) {
	const params = request.nextUrl.searchParams;
	const state = params.get("state");
	const code = params.get("code");
	const error = params.get("error");

	if (!isValidNativeState(state)) {
		return NextResponse.json(
			{ error: "Requisição inválida." },
			{ status: 400 },
		);
	}

	const payload: Record<string, string> = { state };
	if (code && CODE_PATTERN.test(code)) {
		payload.code = code;
	} else {
		payload.error = (error || "oauth_callback_failed").slice(0, 200);
	}

	return new NextResponse(renderReturnToAppPage(payload, !payload.code), {
		headers: {
			"Content-Type": "text/html; charset=utf-8",
			"Cache-Control": "no-store",
			"Referrer-Policy": "no-referrer",
		},
	});
}
