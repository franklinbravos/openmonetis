import crypto from "node:crypto";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import {
	buildNativeGoogleState,
	buildReturnToAppUrl,
	createNativeHandoffCode,
	parseNativeGoogleState,
	renderReturnToAppPage,
	verifyNativeHandoffCode,
} from "@/shared/lib/auth/native-app";

const verifier = "v".repeat(43);
const challenge = crypto
	.createHash("sha256")
	.update(verifier)
	.digest("base64url");
const state = "abcdefghijklmnop";

describe("native-app handoff", () => {
	beforeEach(() => {
		vi.stubEnv("APP_SECRET", "segredo-de-teste");
	});

	afterEach(() => {
		vi.useRealTimers();
		vi.unstubAllEnvs();
	});

	it("aceita o código com o verifier correto", () => {
		const code = createNativeHandoffCode("ana@example.com", challenge);
		expect(verifyNativeHandoffCode(code, verifier)).toEqual({
			email: "ana@example.com",
		});
	});

	it("recusa verifier errado", () => {
		const code = createNativeHandoffCode("ana@example.com", challenge);
		expect(verifyNativeHandoffCode(code, "x".repeat(43))).toBeNull();
	});

	it("recusa código adulterado", () => {
		const code = createNativeHandoffCode("ana@example.com", challenge);
		const [, signature] = code.split(".");
		const forged = Buffer.from(
			JSON.stringify({
				email: "eve@example.com",
				challenge,
				exp: Date.now() + 60_000,
			}),
		).toString("base64url");
		expect(
			verifyNativeHandoffCode(`${forged}.${signature}`, verifier),
		).toBeNull();
	});

	it("recusa código expirado", () => {
		vi.useFakeTimers();
		const code = createNativeHandoffCode("ana@example.com", challenge);
		vi.advanceTimersByTime(3 * 60 * 1000);
		expect(verifyNativeHandoffCode(code, verifier)).toBeNull();
	});

	it("recusa código assinado com outro segredo", () => {
		const code = createNativeHandoffCode("ana@example.com", challenge);
		vi.stubEnv("APP_SECRET", "outro-segredo");
		expect(verifyNativeHandoffCode(code, verifier)).toBeNull();
	});

	it("faz ida e volta do state enviado ao Google", () => {
		const googleState = buildNativeGoogleState(state, challenge);
		expect(parseNativeGoogleState(googleState)).toEqual({ state, challenge });
		expect(parseNativeGoogleState("web-state")).toBeNull();
		expect(parseNativeGoogleState(`native.${state}.curto`)).toBeNull();
	});

	it("monta o intent só para o pacote do app", () => {
		const url = buildReturnToAppUrl({ state, code: "a.b" });
		expect(url).toContain("package=br.com.openmonetis.app");
		expect(url.startsWith("intent://auth/google?state=")).toBe(true);
	});

	it("página de retorno escapa o erro e aponta para o app", () => {
		const html = renderReturnToAppPage(
			{ state, error: '<script>alert(1)</script>"' },
			true,
		);
		expect(html).not.toContain("<script>alert(1)");
		expect(html).toContain("package=br.com.openmonetis.app");
		expect(html).toContain("Voltar para o app");
	});
});
