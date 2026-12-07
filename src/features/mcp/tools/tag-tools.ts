import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
	dateField,
	getMcpFinancialContext,
	getMcpUserId,
	idField,
	runAction,
	runRead,
} from "@/features/mcp/lib/tool-helpers";
import {
	createTagAction,
	deleteTagAction,
	setTransactionTagsAction,
	tagTransactionsAction,
	untagTransactionsAction,
	updateTagAction,
} from "@/features/tags/actions";
import { findTagIdByName } from "@/features/tags/lib/resolve-tags";
import { fetchTagDetail, fetchTagsOverview } from "@/features/tags/queries";
import { ActionError } from "@/shared/lib/actions/action-error";
import { TAG_COLORS, TAG_NAME_MAX_LENGTH } from "@/shared/lib/tags/types";

const tagNameField = z
	.string()
	.trim()
	.min(1)
	.max(TAG_NAME_MAX_LENGTH)
	.describe('Nome da tag (ex.: "Viagem Fortaleza").');

const colorField = z
	.enum(TAG_COLORS)
	.nullable()
	.optional()
	.describe("Cor da tag (chart-1 a chart-5) ou null para sem cor.");

const transactionIdsField = z
	.array(idField("lançamento"))
	.min(1)
	.max(500)
	.describe("IDs dos lançamentos (de list_transactions).");

const tagRefsShape = {
	tagIds: z.array(idField("tag")).max(10).optional(),
	tagNames: z
		.array(tagNameField)
		.max(10)
		.optional()
		.describe("Tags pelo nome, sem diferenciar maiúsculas."),
};

export function registerTagTools(server: McpServer) {
	server.registerTool(
		"list_tags",
		{
			title: "Listar tags",
			description:
				"Tags da família com quantidade de lançamentos, total de despesas e receitas e o período (primeira e última data). Tags agrupam lançamentos de categorias diferentes num mesmo assunto (viagem, reforma, evento) sem mudar a categoria.",
			inputSchema: {
				includeArchived: z
					.boolean()
					.default(true)
					.describe("false = só as tags ativas."),
			},
			annotations: { readOnlyHint: true },
		},
		({ includeArchived }) =>
			runRead(async () => {
				const tags = await fetchTagsOverview(getMcpUserId());
				return {
					tags: includeArchived ? tags : tags.filter((t) => !t.archived),
				};
			}),
	);

	server.registerTool(
		"get_tag_summary",
		{
			title: "Resumo de uma tag",
			description:
				"Quanto custou uma tag: totais, despesas por categoria e por mês e a lista de lançamentos marcados. Informe tagId ou tagName; dateFrom/dateTo restringem pela data de compra.",
			inputSchema: {
				tagId: idField("tag").optional(),
				tagName: tagNameField.optional(),
				dateFrom: dateField.optional(),
				dateTo: dateField.optional(),
			},
			annotations: { readOnlyHint: true },
		},
		({ tagId, tagName, dateFrom, dateTo }) =>
			runRead(async () => {
				const { dataOwnerUserId } = await getMcpFinancialContext();
				const id =
					tagId ??
					(tagName ? await findTagIdByName(dataOwnerUserId, tagName) : null);
				if (!id) {
					throw new ActionError(
						tagName
							? `Tag "${tagName}" não encontrada.`
							: "Informe tagId ou tagName.",
					);
				}
				const detail = await fetchTagDetail(getMcpUserId(), id, {
					dateFrom,
					dateTo,
				});
				if (!detail) throw new ActionError("Tag não encontrada.");
				return detail;
			}),
	);

	server.registerTool(
		"create_tag",
		{
			title: "Criar tag",
			description:
				"Cria uma tag. Antes, veja em list_tags se já existe uma parecida. Para criar e já marcar lançamentos, use tag_transactions com tagNames.",
			inputSchema: {
				name: tagNameField,
				color: colorField,
				note: z.string().max(500).optional().describe("Anotação livre."),
			},
		},
		(input) => runAction(() => createTagAction(input)),
	);

	server.registerTool(
		"update_tag",
		{
			title: "Editar tag",
			description:
				"Renomeia, troca a cor, a anotação ou arquiva/reativa uma tag. Tag arquivada some das sugestões, mas os lançamentos continuam marcados.",
			inputSchema: {
				id: idField("tag"),
				name: tagNameField.optional(),
				color: colorField,
				note: z.string().max(500).nullable().optional(),
				archived: z.boolean().optional(),
			},
		},
		({ note, ...input }) =>
			runAction(() =>
				updateTagAction({
					...input,
					...(note !== undefined ? { note: note ?? "" } : {}),
				}),
			),
	);

	server.registerTool(
		"delete_tag",
		{
			title: "Excluir tag",
			description:
				"Exclui a tag. Os lançamentos continuam existindo, só perdem a marcação. Prefira arquivar (update_tag archived=true) se a tag ainda servir de histórico. Confirme com o usuário antes.",
			inputSchema: { id: idField("tag") },
			annotations: { destructiveHint: true },
		},
		(input) => runAction(() => deleteTagAction(input)),
	);

	server.registerTool(
		"tag_transactions",
		{
			title: "Marcar lançamentos com tags",
			description:
				"Acrescenta tags a vários lançamentos, sem tirar as que já têm. Aceita tagIds ou tagNames; nomes que não existem viram tags novas (createMissing=false para impedir). Cada lançamento aceita até 10 tags.",
			inputSchema: {
				transactionIds: transactionIdsField,
				...tagRefsShape,
				createMissing: z.boolean().default(true),
			},
		},
		(input) => runAction(() => tagTransactionsAction(input)),
	);

	server.registerTool(
		"untag_transactions",
		{
			title: "Tirar tags de lançamentos",
			description:
				"Remove as tags informadas (por ID ou nome) dos lançamentos. As demais tags ficam.",
			inputSchema: {
				transactionIds: transactionIdsField,
				...tagRefsShape,
			},
		},
		(input) => runAction(() => untagTransactionsAction(input)),
	);

	server.registerTool(
		"set_transaction_tags",
		{
			title: "Definir as tags de lançamentos",
			description:
				"Deixa cada lançamento exatamente com estas tags (substitui as atuais; lista vazia tira todas).",
			inputSchema: {
				transactionIds: transactionIdsField,
				tagIds: z.array(idField("tag")).max(10),
			},
		},
		(input) => runAction(() => setTransactionTagsAction(input)),
	);
}
