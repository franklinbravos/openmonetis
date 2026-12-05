import { eq } from "drizzle-orm";
import { PluggyClient } from "pluggy-sdk";
import { userPreferences } from "@/db/schema";
import { ActionError } from "@/shared/lib/actions/action-error";
import {
	encryptSecret,
	tryDecryptSecret,
} from "@/shared/lib/ai/secret-encryption";
import { db } from "@/shared/lib/db";

export type StoredPluggySettings = {
	clientId: string;
	encryptedClientSecret: string;
	updatedAt: string;
};

/** Visão segura das credenciais: o segredo nunca sai do servidor. */
export type PluggySettingsView = {
	clientId: string | null;
	hasClientSecret: boolean;
	configured: boolean;
	updatedAt: string | null;
};

export async function readStoredPluggySettings(
	ownerUserId: string,
): Promise<StoredPluggySettings | null> {
	const row = await db.query.userPreferences.findFirst({
		columns: { pluggySettings: true },
		where: eq(userPreferences.userId, ownerUserId),
	});
	return row?.pluggySettings ?? null;
}

export function toPluggySettingsView(
	stored: StoredPluggySettings | null,
): PluggySettingsView {
	return {
		clientId: stored?.clientId ?? null,
		hasClientSecret: Boolean(stored?.encryptedClientSecret),
		configured: Boolean(stored?.clientId && stored?.encryptedClientSecret),
		updatedAt: stored?.updatedAt ?? null,
	};
}

export async function writeStoredPluggySettings(
	ownerUserId: string,
	input: { clientId: string; clientSecret?: string | null },
	current: StoredPluggySettings | null,
) {
	const encryptedClientSecret = input.clientSecret
		? encryptSecret(input.clientSecret)
		: current?.encryptedClientSecret;
	if (!encryptedClientSecret) {
		throw new ActionError("Informe o Client Secret.");
	}

	const value: StoredPluggySettings = {
		clientId: input.clientId,
		encryptedClientSecret,
		updatedAt: new Date().toISOString(),
	};

	const existing = await db.query.userPreferences.findFirst({
		columns: { id: true },
		where: eq(userPreferences.userId, ownerUserId),
	});
	if (existing) {
		await db
			.update(userPreferences)
			.set({ pluggySettings: value })
			.where(eq(userPreferences.userId, ownerUserId));
	} else {
		await db
			.insert(userPreferences)
			.values({ userId: ownerUserId, pluggySettings: value });
	}
	return value;
}

export async function clearStoredPluggySettings(ownerUserId: string) {
	await db
		.update(userPreferences)
		.set({ pluggySettings: null })
		.where(eq(userPreferences.userId, ownerUserId));
}

export function buildPluggyClient(clientId: string, clientSecret: string) {
	return new PluggyClient({ clientId, clientSecret });
}

/** Cliente do Pluggy com as credenciais do ambiente (dono dos dados). */
export async function getPluggyClient(ownerUserId: string) {
	const stored = await readStoredPluggySettings(ownerUserId);
	if (!stored?.clientId || !stored.encryptedClientSecret) {
		throw new ActionError(
			"Configure o Client ID e o Client Secret do Pluggy em Ajustes › Open Finance.",
		);
	}
	const clientSecret = tryDecryptSecret(stored.encryptedClientSecret);
	if (!clientSecret) {
		throw new ActionError(
			"Não foi possível ler o Client Secret salvo. Cadastre-o novamente.",
		);
	}
	return buildPluggyClient(stored.clientId, clientSecret);
}

/** Erros do Pluggy viram mensagem acionável sem vazar detalhes internos. */
export function describePluggyError(error: unknown): string {
	const status =
		typeof error === "object" && error !== null && "code" in error
			? Number((error as { code?: unknown }).code)
			: undefined;
	if (status === 401 || status === 403) {
		return "O Pluggy recusou as credenciais. Confira o Client ID e o Client Secret.";
	}
	if (status === 404) return "Conexão não encontrada no Pluggy.";
	if (status === 429)
		return "Limite de requisições do Pluggy atingido. Tente em instantes.";
	return "Não foi possível falar com o Pluggy. Tente novamente.";
}
