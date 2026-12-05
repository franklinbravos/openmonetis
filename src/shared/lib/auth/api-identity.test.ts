import { describe, expect, it, vi } from "vitest";

const getSupabaseUser = vi.fn(async () => ({
	data: { user: null },
	error: new Error("sem sessão"),
}));

vi.mock("@/shared/lib/supabase/server", () => ({
	createClient: async () => ({ auth: { getUser: getSupabaseUser } }),
}));
vi.mock("@/shared/lib/auth/bootstrap", () => ({
	ensureUserBootstrap: vi.fn(async () => undefined),
}));

const { runWithApiIdentity } = await import("@/shared/lib/auth/api-identity");
const { getOptionalUser, getUserId } = await import("@/shared/lib/auth/server");

const tokenOwner = {
	id: "user-token-owner",
	name: "Dono do token",
	email: "owner@example.com",
	image: null,
	mustChangePassword: false,
	emailVerified: true,
};

describe("identidade de token de API", () => {
	it("faz getUser() devolver o dono do token dentro do contexto", async () => {
		const userId = await runWithApiIdentity(tokenOwner, () => getUserId());
		expect(userId).toBe(tokenOwner.id);
		expect(getSupabaseUser).not.toHaveBeenCalled();
	});

	it("não vaza a identidade para fora do contexto", async () => {
		await runWithApiIdentity(tokenOwner, async () => undefined);
		await expect(getOptionalUser()).resolves.toBeNull();
		expect(getSupabaseUser).toHaveBeenCalled();
	});
});
