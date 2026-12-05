import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
	getMcpUserId,
	idField,
	runAction,
	runRead,
} from "@/features/mcp/lib/tool-helpers";
import {
	syncPluggyConnectionAction,
	updatePluggyAccountAction,
} from "@/features/pluggy/actions";
import { fetchPluggyOverview } from "@/features/pluggy/queries";

export function registerOpenFinanceTools(server: McpServer) {
	server.registerTool(
		"list_bank_connections",
		{
			title: "Bancos conectados (Open Finance)",
			description:
				"Lista os bancos conectados pelo Pluggy, com status, última sincronização e as contas/cartões de cada um (e a conta ou cartão do app a que estão vinculados). Conectar um banco novo é feito pelo usuário em Ajustes › Open Finance.",
			annotations: { readOnlyHint: true },
		},
		() =>
			runRead(async () => {
				const overview = await fetchPluggyOverview(getMcpUserId());
				return {
					configured: overview.settings.configured,
					autoSync: overview.webhookEnabled,
					connections: overview.connections,
				};
			}),
	);

	server.registerTool(
		"sync_bank_connection",
		{
			title: "Sincronizar banco",
			description:
				"Busca no banco (via Pluggy) as transações novas e as cria como pré-lançamentos para revisão. Depois use list_inbox e process_inbox_item.",
			inputSchema: { connectionId: idField("conexão") },
		},
		({ connectionId }) =>
			runAction(() => syncPluggyConnectionAction({ connectionId })),
	);

	server.registerTool(
		"link_bank_account",
		{
			title: "Vincular conta do banco",
			description:
				"Vincula uma conta/cartão do Pluggy a uma conta ou cartão do app (pré-preenche a revisão dos pré-lançamentos) e liga/desliga a importação dela.",
			inputSchema: {
				pluggyAccountId: idField(
					"conta do Pluggy (id de list_bank_connections)",
				),
				accountId: idField("conta do app").nullable().optional(),
				cardId: idField("cartão do app").nullable().optional(),
				syncEnabled: z.boolean().optional(),
			},
		},
		(input) =>
			runAction(() =>
				updatePluggyAccountAction({
					id: input.pluggyAccountId,
					accountId: input.accountId,
					cardId: input.cardId,
					syncEnabled: input.syncEnabled,
				}),
			),
	);
}
