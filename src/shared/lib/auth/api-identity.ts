import { AsyncLocalStorage } from "node:async_hooks";
import type { AppUser } from "@/shared/lib/auth/server";

type ApiIdentitySession = { user: AppUser };

/**
 * Identidade de um cliente autenticado por token de API (ex.: servidor MCP).
 *
 * As Server Actions descobrem o usuário via `getUser()`, que lê a sessão do
 * Supabase pelos cookies. Um cliente de API não tem cookie — então, dentro de
 * `runWithApiIdentity`, `getUser()` devolve o dono do token. Assim o MCP
 * reaproveita as mesmas actions (validação, permissões familiares,
 * revalidação) em vez de duplicar regra de negócio.
 *
 * O escopo é a cadeia assíncrona da requisição: nada vaza para outras
 * requisições nem para o restante do processo.
 */
const apiIdentityStorage = new AsyncLocalStorage<ApiIdentitySession>();

export function runWithApiIdentity<T>(user: AppUser, fn: () => T): T {
	return apiIdentityStorage.run({ user }, fn);
}

export function getApiIdentitySession(): ApiIdentitySession | null {
	return apiIdentityStorage.getStore() ?? null;
}
