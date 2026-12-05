import { and, eq, inArray } from "drizzle-orm";
import type { PluggyClient } from "pluggy-sdk";
import { inboxItems, pluggyAccounts, pluggyConnections } from "@/db/schema";
import {
	describePluggyError,
	getPluggyClient,
} from "@/features/pluggy/lib/credentials";
import {
	type InboxDraft,
	isSyncableTransaction,
	resolveSyncWindowStart,
	toInboxDraft,
} from "@/features/pluggy/lib/mapping";
import { ActionError } from "@/shared/lib/actions/action-error";
import { db } from "@/shared/lib/db";
import { formatDecimalForDbRequired } from "@/shared/utils/currency";

export type PluggySyncResult = {
	connectionId: string;
	bankName: string;
	status: string;
	accounts: number;
	fetched: number;
	created: number;
	skipped: number;
};

const CHUNK = 200;

async function upsertAccounts(
	client: PluggyClient,
	ownerUserId: string,
	connectionId: string,
	itemId: string,
) {
	const { results } = await client.fetchAccounts(itemId);
	const existing = await db.query.pluggyAccounts.findMany({
		where: eq(pluggyAccounts.connectionId, connectionId),
	});
	const byPluggyId = new Map(existing.map((row) => [row.pluggyAccountId, row]));

	for (const account of results) {
		const payload = {
			name: account.marketingName?.trim() || account.name,
			type: account.type,
			subtype: account.subtype ?? null,
			number: account.number ?? null,
			balance:
				typeof account.balance === "number"
					? formatDecimalForDbRequired(account.balance)
					: null,
			updatedAt: new Date(),
		};
		const current = byPluggyId.get(account.id);
		if (current) {
			await db
				.update(pluggyAccounts)
				.set(payload)
				.where(eq(pluggyAccounts.id, current.id));
		} else {
			await db.insert(pluggyAccounts).values({
				...payload,
				userId: ownerUserId,
				connectionId,
				pluggyAccountId: account.id,
			});
		}
	}

	return db.query.pluggyAccounts.findMany({
		where: eq(pluggyAccounts.connectionId, connectionId),
	});
}

async function insertNewInboxItems(ownerUserId: string, drafts: InboxDraft[]) {
	if (drafts.length === 0) return 0;

	const known = new Set<string>();
	for (let index = 0; index < drafts.length; index += CHUNK) {
		const ids = drafts.slice(index, index + CHUNK).map((d) => d.externalId);
		const rows = await db.query.inboxItems.findMany({
			columns: { externalId: true },
			where: and(
				eq(inboxItems.userId, ownerUserId),
				inArray(inboxItems.externalId, ids),
			),
		});
		for (const row of rows) if (row.externalId) known.add(row.externalId);
	}

	const fresh = drafts.filter((draft) => !known.has(draft.externalId));
	for (let index = 0; index < fresh.length; index += CHUNK) {
		const values = fresh.slice(index, index + CHUNK).map((draft) => ({
			userId: ownerUserId,
			status: "pending",
			...draft,
		}));
		try {
			await db.insert(inboxItems).values(values);
		} catch (error) {
			// Corrida com outra sincronização (índice único): grava um a um e
			// ignora só os que já existem.
			console.warn("[Pluggy] Lote de pré-lançamentos em conflito:", error);
			for (const value of values) {
				try {
					await db.insert(inboxItems).values(value);
				} catch {
					// já existe
				}
			}
		}
	}
	return fresh.length;
}

/** Busca o item no Pluggy, atualiza contas e gera pré-lançamentos novos. */
export async function syncPluggyConnection(
	ownerUserId: string,
	connectionId: string,
): Promise<PluggySyncResult> {
	const connection = await db.query.pluggyConnections.findFirst({
		where: and(
			eq(pluggyConnections.id, connectionId),
			eq(pluggyConnections.userId, ownerUserId),
		),
	});
	if (!connection) throw new ActionError("Conexão não encontrada.");

	const client = await getPluggyClient(ownerUserId);

	try {
		const item = await client.fetchItem(connection.itemId);
		const accounts = await upsertAccounts(
			client,
			ownerUserId,
			connection.id,
			connection.itemId,
		);

		const dateFrom = resolveSyncWindowStart({
			syncFrom: connection.syncFrom,
			syncedAt: connection.syncedAt,
		});

		const drafts: InboxDraft[] = [];
		let fetched = 0;
		for (const account of accounts.filter((row) => row.syncEnabled)) {
			const transactions = await client.fetchAllTransactions(
				account.pluggyAccountId,
				{ dateFrom },
			);
			fetched += transactions.length;
			for (const transaction of transactions) {
				if (!isSyncableTransaction(transaction)) continue;
				drafts.push(
					toInboxDraft(transaction, {
						accountName: account.name,
						subtype: account.subtype,
						bankName: item.connector?.name ?? connection.bankName,
						accountId: account.accountId,
						cardId: account.cardId,
					}),
				);
			}
		}

		const created = await insertNewInboxItems(ownerUserId, drafts);

		await db
			.update(pluggyConnections)
			.set({
				status: item.status,
				bankName: item.connector?.name ?? connection.bankName,
				bankLogo: item.connector?.imageUrl ?? connection.bankLogo,
				lastError: null,
				syncedAt: new Date(),
				updatedAt: new Date(),
			})
			.where(eq(pluggyConnections.id, connection.id));

		return {
			connectionId: connection.id,
			bankName: item.connector?.name ?? connection.bankName,
			status: item.status,
			accounts: accounts.length,
			fetched,
			created,
			skipped: drafts.length - created,
		};
	} catch (error) {
		if (error instanceof ActionError) throw error;
		const message = describePluggyError(error);
		console.error("[Pluggy] Falha ao sincronizar conexão:", error);
		await db
			.update(pluggyConnections)
			.set({ lastError: message, updatedAt: new Date() })
			.where(eq(pluggyConnections.id, connection.id));
		throw new ActionError(message);
	}
}

/** Registra (ou reaproveita) o item criado no widget e faz a primeira carga. */
export async function registerPluggyItem(
	ownerUserId: string,
	itemId: string,
	syncFrom: string | null,
) {
	const client = await getPluggyClient(ownerUserId);
	let item: Awaited<ReturnType<PluggyClient["fetchItem"]>>;
	try {
		item = await client.fetchItem(itemId);
	} catch (error) {
		console.error("[Pluggy] Item não encontrado:", error);
		throw new ActionError(describePluggyError(error));
	}

	const existing = await db.query.pluggyConnections.findFirst({
		where: eq(pluggyConnections.itemId, itemId),
	});
	if (existing && existing.userId !== ownerUserId) {
		throw new ActionError("Esta conexão pertence a outro usuário.");
	}

	let connectionId = existing?.id;
	if (!connectionId) {
		const [inserted] = await db
			.insert(pluggyConnections)
			.values({
				userId: ownerUserId,
				itemId,
				bankName: item.connector?.name ?? "Banco",
				bankLogo: item.connector?.imageUrl ?? null,
				status: item.status,
				syncFrom: syncFrom ? new Date(`${syncFrom}T00:00:00`) : null,
			})
			.returning({ id: pluggyConnections.id });
		connectionId = inserted.id;
	}

	return syncPluggyConnection(ownerUserId, connectionId);
}
