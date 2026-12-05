"use server";

import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import {
	cards,
	financialAccounts,
	pluggyAccounts,
	pluggyConnections,
} from "@/db/schema";
import {
	buildPluggyClient,
	clearStoredPluggySettings,
	describePluggyError,
	getPluggyClient,
	readStoredPluggySettings,
	toPluggySettingsView,
	writeStoredPluggySettings,
} from "@/features/pluggy/lib/credentials";
import {
	type PluggySyncResult,
	registerPluggyItem,
	syncPluggyConnection,
} from "@/features/pluggy/lib/sync";
import { resolvePluggyWebhookUrl } from "@/features/pluggy/lib/webhook";
import {
	ActionError,
	type ActionResult,
	handleActionError,
	revalidateForEntity,
} from "@/shared/lib/actions/helpers";
import { getUser } from "@/shared/lib/auth/server";
import { db } from "@/shared/lib/db";
import { assertFinancialEditAccess } from "@/shared/lib/payers/financial-access";
import { uuidSchema } from "@/shared/lib/schemas/common";

const SETTINGS_PATH = "/settings";

function revalidatePluggy(userId: string) {
	revalidatePath(SETTINGS_PATH);
	revalidateForEntity("inbox", userId);
}

const credentialsSchema = z.object({
	clientId: z.string().trim().min(8, "Informe o Client ID.").max(200),
	/** Vazio mantém o segredo já salvo. */
	clientSecret: z.string().trim().max(500).optional(),
});

export async function savePluggyCredentialsAction(
	input: z.input<typeof credentialsSchema>,
): Promise<ActionResult<ReturnType<typeof toPluggySettingsView>>> {
	try {
		const user = await getUser();
		const { dataOwnerUserId } = await assertFinancialEditAccess(user.id);
		const data = credentialsSchema.parse(input);
		const current = await readStoredPluggySettings(dataOwnerUserId);

		// Valida com o Pluggy antes de salvar: credencial errada não entra.
		const secret = data.clientSecret || null;
		if (secret || data.clientId !== current?.clientId) {
			if (!secret) {
				throw new ActionError(
					"Ao trocar o Client ID, informe também o Client Secret.",
				);
			}
			try {
				await buildPluggyClient(data.clientId, secret).createConnectToken();
			} catch (error) {
				throw new ActionError(describePluggyError(error));
			}
		}

		const saved = await writeStoredPluggySettings(
			dataOwnerUserId,
			{ clientId: data.clientId, clientSecret: secret },
			current,
		);
		revalidatePath(SETTINGS_PATH);
		return {
			success: true,
			message: "Credenciais do Pluggy salvas.",
			data: toPluggySettingsView(saved),
		};
	} catch (error) {
		return handleActionError(error) as ActionResult<never>;
	}
}

export async function clearPluggyCredentialsAction(): Promise<ActionResult> {
	try {
		const user = await getUser();
		const { dataOwnerUserId } = await assertFinancialEditAccess(user.id);
		await clearStoredPluggySettings(dataOwnerUserId);
		revalidatePath(SETTINGS_PATH);
		return { success: true, message: "Credenciais do Pluggy removidas." };
	} catch (error) {
		return handleActionError(error);
	}
}

const connectTokenSchema = z.object({
	/** Para reconectar (login expirado), informe o item existente. */
	itemId: z.string().trim().min(1).optional(),
});

export async function createPluggyConnectTokenAction(
	input: z.input<typeof connectTokenSchema> = {},
): Promise<ActionResult<{ accessToken: string; webhookEnabled: boolean }>> {
	try {
		const user = await getUser();
		const { dataOwnerUserId } = await assertFinancialEditAccess(user.id);
		const data = connectTokenSchema.parse(input);
		const client = await getPluggyClient(dataOwnerUserId);
		const webhookUrl = resolvePluggyWebhookUrl(dataOwnerUserId);

		try {
			// Primeiro parâmetro é o itemId; as opções vêm no segundo.
			const { accessToken } = await client.createConnectToken(data.itemId, {
				clientUserId: dataOwnerUserId,
				avoidDuplicates: true,
				...(webhookUrl ? { webhookUrl } : {}),
			});
			return {
				success: true,
				message: "Token de conexão criado.",
				data: { accessToken, webhookEnabled: Boolean(webhookUrl) },
			};
		} catch (error) {
			throw new ActionError(describePluggyError(error));
		}
	} catch (error) {
		return handleActionError(error) as ActionResult<never>;
	}
}

const registerSchema = z.object({
	itemId: z.string().trim().min(1),
	syncFrom: z
		.string()
		.regex(/^\d{4}-\d{2}-\d{2}$/u)
		.nullable()
		.optional(),
});

export async function registerPluggyItemAction(
	input: z.input<typeof registerSchema>,
): Promise<ActionResult<PluggySyncResult>> {
	try {
		const user = await getUser();
		const { dataOwnerUserId } = await assertFinancialEditAccess(user.id);
		const data = registerSchema.parse(input);
		const result = await registerPluggyItem(
			dataOwnerUserId,
			data.itemId,
			data.syncFrom ?? null,
		);
		revalidatePluggy(user.id);
		return {
			success: true,
			message: `${result.bankName} conectado. ${result.created} pré-lançamento(s) novo(s).`,
			data: result,
		};
	} catch (error) {
		return handleActionError(error) as ActionResult<never>;
	}
}

const connectionSchema = z.object({ connectionId: uuidSchema("Conexão") });

export async function syncPluggyConnectionAction(
	input: z.input<typeof connectionSchema>,
): Promise<ActionResult<PluggySyncResult>> {
	try {
		const user = await getUser();
		const { dataOwnerUserId } = await assertFinancialEditAccess(user.id);
		const { connectionId } = connectionSchema.parse(input);
		const result = await syncPluggyConnection(dataOwnerUserId, connectionId);
		revalidatePluggy(user.id);
		return {
			success: true,
			message: `${result.created} pré-lançamento(s) novo(s), ${result.skipped} já existiam.`,
			data: result,
		};
	} catch (error) {
		return handleActionError(error) as ActionResult<never>;
	}
}

export async function deletePluggyConnectionAction(
	input: z.input<typeof connectionSchema>,
): Promise<ActionResult> {
	try {
		const user = await getUser();
		const { dataOwnerUserId } = await assertFinancialEditAccess(user.id);
		const { connectionId } = connectionSchema.parse(input);
		const connection = await db.query.pluggyConnections.findFirst({
			where: and(
				eq(pluggyConnections.id, connectionId),
				eq(pluggyConnections.userId, dataOwnerUserId),
			),
		});
		if (!connection) throw new ActionError("Conexão não encontrada.");

		// Remove no Pluggy também (para de coletar e de cobrar). Se já não
		// existir lá, segue removendo aqui.
		try {
			const client = await getPluggyClient(dataOwnerUserId);
			await client.deleteItem(connection.itemId);
		} catch (error) {
			console.warn("[Pluggy] Item não removido no Pluggy:", error);
		}

		await db
			.delete(pluggyConnections)
			.where(eq(pluggyConnections.id, connection.id));
		revalidatePath(SETTINGS_PATH);
		return {
			success: true,
			message:
				"Conexão removida. Os pré-lançamentos já criados foram mantidos.",
		};
	} catch (error) {
		return handleActionError(error);
	}
}

const accountLinkSchema = z.object({
	id: uuidSchema("Conta do Pluggy"),
	accountId: uuidSchema("Conta").nullable().optional(),
	cardId: uuidSchema("Cartão").nullable().optional(),
	syncEnabled: z.boolean().optional(),
});

export async function updatePluggyAccountAction(
	input: z.input<typeof accountLinkSchema>,
): Promise<ActionResult> {
	try {
		const user = await getUser();
		const { dataOwnerUserId } = await assertFinancialEditAccess(user.id);
		const data = accountLinkSchema.parse(input);
		if (data.accountId && data.cardId) {
			throw new ActionError("Vincule a uma conta OU a um cartão.");
		}

		const row = await db.query.pluggyAccounts.findFirst({
			where: and(
				eq(pluggyAccounts.id, data.id),
				eq(pluggyAccounts.userId, dataOwnerUserId),
			),
		});
		if (!row) throw new ActionError("Conta do Pluggy não encontrada.");

		if (data.accountId) {
			const owned = await db.query.financialAccounts.findFirst({
				columns: { id: true },
				where: and(
					eq(financialAccounts.id, data.accountId),
					eq(financialAccounts.userId, dataOwnerUserId),
				),
			});
			if (!owned) throw new ActionError("Conta não encontrada.");
		}
		if (data.cardId) {
			const owned = await db.query.cards.findFirst({
				columns: { id: true },
				where: and(
					eq(cards.id, data.cardId),
					eq(cards.userId, dataOwnerUserId),
				),
			});
			if (!owned) throw new ActionError("Cartão não encontrado.");
		}

		const linkChanged =
			data.accountId !== undefined || data.cardId !== undefined;
		await db
			.update(pluggyAccounts)
			.set({
				...(linkChanged
					? { accountId: data.accountId ?? null, cardId: data.cardId ?? null }
					: {}),
				...(data.syncEnabled !== undefined
					? { syncEnabled: data.syncEnabled }
					: {}),
				updatedAt: new Date(),
			})
			.where(eq(pluggyAccounts.id, row.id));
		revalidatePath(SETTINGS_PATH);
		return { success: true, message: "Conta atualizada." };
	} catch (error) {
		return handleActionError(error);
	}
}
