import { asc, eq } from "drizzle-orm";
import {
	cards,
	financialAccounts,
	pluggyAccounts,
	pluggyConnections,
} from "@/db/schema";
import {
	readStoredPluggySettings,
	toPluggySettingsView,
} from "@/features/pluggy/lib/credentials";
import { resolvePluggyWebhookUrl } from "@/features/pluggy/lib/webhook";
import { db } from "@/shared/lib/db";
import { getFinancialDataOwnerId } from "@/shared/lib/payers/financial-context";

export async function fetchPluggyOverview(viewerUserId: string) {
	const ownerUserId = await getFinancialDataOwnerId(viewerUserId);
	const [stored, connections, accounts, appAccounts, appCards] =
		await Promise.all([
			readStoredPluggySettings(ownerUserId),
			db.query.pluggyConnections.findMany({
				where: eq(pluggyConnections.userId, ownerUserId),
				orderBy: asc(pluggyConnections.createdAt),
			}),
			db.query.pluggyAccounts.findMany({
				where: eq(pluggyAccounts.userId, ownerUserId),
				orderBy: asc(pluggyAccounts.name),
			}),
			db.query.financialAccounts.findMany({
				columns: { id: true, name: true, status: true },
				where: eq(financialAccounts.userId, ownerUserId),
				orderBy: asc(financialAccounts.name),
			}),
			db.query.cards.findMany({
				columns: { id: true, name: true, status: true },
				where: eq(cards.userId, ownerUserId),
				orderBy: asc(cards.name),
			}),
		]);

	return {
		settings: toPluggySettingsView(stored),
		webhookEnabled: Boolean(resolvePluggyWebhookUrl(ownerUserId)),
		connections: connections.map((connection) => ({
			id: connection.id,
			itemId: connection.itemId,
			bankName: connection.bankName,
			bankLogo: connection.bankLogo,
			status: connection.status,
			lastError: connection.lastError,
			syncedAt: connection.syncedAt ? connection.syncedAt.toISOString() : null,
			accounts: accounts
				.filter((account) => account.connectionId === connection.id)
				.map((account) => ({
					id: account.id,
					name: account.name,
					type: account.type,
					subtype: account.subtype,
					number: account.number,
					balance: account.balance != null ? Number(account.balance) : null,
					accountId: account.accountId,
					cardId: account.cardId,
					syncEnabled: account.syncEnabled,
				})),
		})),
		accountOptions: appAccounts.map((row) => ({
			value: row.id,
			label: row.name,
		})),
		cardOptions: appCards.map((row) => ({ value: row.id, label: row.name })),
	};
}

export type PluggyOverview = Awaited<ReturnType<typeof fetchPluggyOverview>>;
