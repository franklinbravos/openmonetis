import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { categories, notes, payers } from "@/db/schema";
import {
	createBudgetAction,
	deleteBudgetAction,
	duplicatePreviousMonthBudgetsAction,
	updateBudgetAction,
} from "@/features/budgets/actions";
import { fetchBudgetsForUser } from "@/features/budgets/queries";
import {
	createCategoryAction,
	deleteCategoryAction,
	migrateCategoryTransactionsAction,
	updateCategoryAction,
	updateCategoryTransactionCategoryAction,
} from "@/features/categories/actions";
import { fetchDashboardCategoryOverview } from "@/features/dashboard/categories/category-overview-queries";
import { fetchDashboardCurrentPeriodOverview } from "@/features/dashboard/overview/current-period-overview-queries";
import { fetchDashboardPeriodOverview } from "@/features/dashboard/overview/period-overview-queries";
import {
	deleteInboxItemAction,
	discardInboxItemAction,
	markInboxAsProcessedAction,
	restoreDiscardedInboxItemAction,
} from "@/features/inbox/actions";
import { fetchInboxItemsPage } from "@/features/inbox/queries";
import { resolveTransactionPeriodForMcp } from "@/features/mcp/lib/card-period";
import {
	getMcpFinancialContext,
	idField,
	mergeDefined,
	periodField,
	runAction,
	runRead,
} from "@/features/mcp/lib/tool-helpers";
import {
	archiveNoteAction,
	createNoteAction,
	deleteNoteAction,
	updateNoteAction,
} from "@/features/notes/actions";
import { fetchAllNotesForUser } from "@/features/notes/queries";
import {
	createPayerAction,
	deletePayerAction,
	updatePayerAction,
} from "@/features/payers/actions";
import { createTransactionAction } from "@/features/transactions/actions/single-actions";
import {
	PAYMENT_METHODS,
	TRANSACTION_CONDITIONS,
	TRANSACTION_TYPES,
} from "@/features/transactions/lib/constants";
import { getApiIdentitySession } from "@/shared/lib/auth/api-identity";
import { CATEGORY_TYPES } from "@/shared/lib/categories/constants";
import { db } from "@/shared/lib/db";
import { PAYER_STATUS_OPTIONS } from "@/shared/lib/payers/constants";
import { getTodayInfo, toDateOnlyString } from "@/shared/utils/date";

const taskInput = z.object({
	id: z
		.string()
		.optional()
		.describe("ID da tarefa (mantenha ao editar uma existente)."),
	text: z.string().trim().min(1),
	completed: z.boolean().default(false),
});

function normalizeTasks(tasks: z.infer<typeof taskInput>[] | undefined) {
	return (tasks ?? []).map((task) => ({
		id: task.id ?? crypto.randomUUID(),
		text: task.text,
		completed: task.completed,
	}));
}

function viewerUserId() {
	const session = getApiIdentitySession();
	if (!session) throw new Error("Sessão MCP não encontrada.");
	return session.user.id;
}

export function registerPlanningTools(server: McpServer) {
	// ── Visão geral ────────────────────────────────────────────────────────
	server.registerTool(
		"get_period_summary",
		{
			title: "Resumo do mês",
			description:
				"Visão do dashboard para um período: receitas, despesas, balanço e previsto (com comparação ao mês anterior), gastos e receitas por categoria, progresso dos orçamentos, contas a pagar, maiores despesas, estabelecimentos e formas de pagamento.",
			inputSchema: {
				period: periodField.optional().describe("Padrão: mês atual."),
			},
			annotations: { readOnlyHint: true },
		},
		({ period }) =>
			runRead(async () => {
				const { userId } = await getMcpFinancialContext();
				const target = period ?? getTodayInfo().period;
				const [overview, current, categoryOverview] = await Promise.all([
					fetchDashboardPeriodOverview(userId, target),
					fetchDashboardCurrentPeriodOverview(userId, target),
					fetchDashboardCategoryOverview(userId, target),
				]);
				return {
					period: target,
					metrics: overview.metrics,
					incomeExpenseHistory: overview.incomeExpenseBalanceData,
					expensesByCategory: categoryOverview.expensesByCategoryData,
					incomeByCategory: categoryOverview.incomeByCategoryData,
					budgetsProgress: categoryOverview.goalsProgressData,
					bills: current.billsSnapshot,
					paymentStatus: current.paymentStatusData,
					paymentMethods: current.paymentMethodsData,
					paymentConditions: current.paymentConditionsData,
					recurringExpenses: current.recurringExpensesData,
					installmentExpenses: current.installmentExpensesData,
					topEstablishments: current.topEstablishmentsData,
					topExpenses: current.topExpensesAll,
				};
			}),
	);

	// ── Categorias ─────────────────────────────────────────────────────────
	server.registerTool(
		"create_category",
		{
			title: "Criar categoria",
			description:
				"Cria uma categoria de receita ou despesa (opcionalmente como subcategoria).",
			inputSchema: {
				name: z.string().trim().min(1),
				type: z.enum(CATEGORY_TYPES),
				icon: z
					.string()
					.max(100)
					.optional()
					.describe("Nome de ícone Remix (ex.: RiShoppingCartLine)."),
				parentId: idField("categoria pai").optional(),
			},
		},
		(input) =>
			runAction(() =>
				createCategoryAction({
					...input,
					icon: input.icon ?? null,
					parentId: input.parentId ?? null,
				}),
			),
	);

	server.registerTool(
		"update_category",
		{
			title: "Editar categoria",
			description:
				"Edita nome, tipo, ícone ou categoria pai. Informe só o que muda (parentId null = tornar principal).",
			inputSchema: {
				id: idField("categoria"),
				name: z.string().trim().min(1).optional(),
				type: z.enum(CATEGORY_TYPES).optional(),
				icon: z.string().max(100).nullable().optional(),
				parentId: idField("categoria pai").nullable().optional(),
			},
		},
		(input) =>
			runAction(async () => {
				const { dataOwnerUserId } = await getMcpFinancialContext();
				const current = await db.query.categories.findFirst({
					where: and(
						eq(categories.id, input.id),
						eq(categories.userId, dataOwnerUserId),
					),
				});
				if (!current)
					return { success: false, error: "Categoria não encontrada." };
				return updateCategoryAction({
					id: input.id,
					name: input.name ?? current.name,
					type: (input.type ?? current.type) as (typeof CATEGORY_TYPES)[number],
					icon: input.icon === undefined ? current.icon : input.icon,
					parentId:
						input.parentId === undefined ? current.parentId : input.parentId,
				});
			}),
	);

	server.registerTool(
		"delete_category",
		{
			title: "Excluir categoria",
			description:
				"Exclui uma categoria. Confirme com o usuário antes; mova os lançamentos com move_category_transactions se necessário.",
			inputSchema: { id: idField("categoria") },
			annotations: { destructiveHint: true },
		},
		({ id }) => runAction(() => deleteCategoryAction({ id })),
	);

	server.registerTool(
		"set_transaction_category",
		{
			title: "Recategorizar lançamento",
			description: "Altera só a categoria de um lançamento.",
			inputSchema: {
				transactionId: idField("lançamento"),
				categoryId: idField("categoria"),
			},
		},
		(input) => runAction(() => updateCategoryTransactionCategoryAction(input)),
	);

	server.registerTool(
		"move_category_transactions",
		{
			title: "Mover lançamentos de categoria",
			description:
				"Move os lançamentos de uma categoria para outra (todos ou apenas os IDs informados).",
			inputSchema: {
				fromCategoryId: idField("categoria de origem"),
				toCategoryId: idField("categoria de destino"),
				transactionIds: z.array(idField("lançamento")).optional(),
			},
		},
		(input) => runAction(() => migrateCategoryTransactionsAction(input)),
	);

	// ── Orçamentos ─────────────────────────────────────────────────────────
	server.registerTool(
		"list_budgets",
		{
			title: "Orçamentos do mês",
			description:
				"Lista os orçamentos por categoria com limite e quanto já foi gasto.",
			inputSchema: {
				period: periodField.optional().describe("Padrão: mês atual."),
			},
			annotations: { readOnlyHint: true },
		},
		({ period }) =>
			runRead(async () => {
				const { userId } = await getMcpFinancialContext();
				const { budgets } = await fetchBudgetsForUser(
					userId,
					period ?? getTodayInfo().period,
				);
				return budgets;
			}),
	);

	server.registerTool(
		"create_budget",
		{
			title: "Criar orçamento",
			description:
				"Define o limite de gasto de uma categoria de despesa em um mês.",
			inputSchema: {
				categoryId: idField("categoria"),
				period: periodField.optional().describe("Padrão: mês atual."),
				amount: z.number().min(0),
			},
		},
		(input) =>
			runAction(() =>
				createBudgetAction({
					categoryId: input.categoryId,
					period: input.period ?? getTodayInfo().period,
					amount: input.amount.toFixed(2),
				}),
			),
	);

	server.registerTool(
		"update_budget",
		{
			title: "Editar orçamento",
			description:
				"Altera o limite (e opcionalmente categoria/período) de um orçamento.",
			inputSchema: {
				id: idField("orçamento"),
				amount: z.number().min(0),
				categoryId: idField("categoria"),
				period: periodField,
			},
		},
		(input) =>
			runAction(() =>
				updateBudgetAction({ ...input, amount: input.amount.toFixed(2) }),
			),
	);

	server.registerTool(
		"delete_budget",
		{
			title: "Excluir orçamento",
			description: "Remove um orçamento.",
			inputSchema: { id: idField("orçamento") },
			annotations: { destructiveHint: true },
		},
		({ id }) => runAction(() => deleteBudgetAction({ id })),
	);

	server.registerTool(
		"copy_budgets_from_previous_month",
		{
			title: "Copiar orçamentos do mês anterior",
			description:
				"Duplica para o período informado os orçamentos do mês anterior (erro se o mês anterior não tiver orçamentos).",
			inputSchema: { period: periodField },
		},
		(input) => runAction(() => duplicatePreviousMonthBudgetsAction(input)),
	);

	// ── Pessoas ────────────────────────────────────────────────────────────
	server.registerTool(
		"create_payer",
		{
			title: "Criar pessoa",
			description:
				"Cadastra uma pessoa (membro da família) para dividir e atribuir lançamentos.",
			inputSchema: {
				name: z.string().trim().min(1),
				email: z.string().email(),
				status: z.enum(PAYER_STATUS_OPTIONS).default("Ativo"),
				isAutoSend: z
					.boolean()
					.default(false)
					.describe("Enviar resumo mensal por e-mail."),
				note: z.string().max(500).optional(),
			},
		},
		(input) =>
			runAction(() =>
				createPayerAction({ ...input, note: input.note ?? null }),
			),
	);

	server.registerTool(
		"update_payer",
		{
			title: "Editar pessoa",
			description: "Edita uma pessoa. Informe só os campos que mudam.",
			inputSchema: {
				id: idField("pessoa"),
				name: z.string().trim().min(1).optional(),
				email: z.string().email().optional(),
				status: z.enum(PAYER_STATUS_OPTIONS).optional(),
				isAutoSend: z.boolean().optional(),
				note: z.string().max(500).nullable().optional(),
			},
		},
		(input) =>
			runAction(async () => {
				const { dataOwnerUserId } = await getMcpFinancialContext();
				const current = await db.query.payers.findFirst({
					where: and(
						eq(payers.id, input.id),
						eq(payers.userId, dataOwnerUserId),
					),
				});
				if (!current)
					return { success: false, error: "Pessoa não encontrada." };
				const merged = mergeDefined(
					{
						name: current.name,
						email: current.email ?? "",
						status: current.status,
						isAutoSend: current.isAutoSend,
						note: current.note,
						avatarUrl: current.avatarUrl ?? undefined,
					},
					{
						name: input.name,
						email: input.email,
						status: input.status,
						isAutoSend: input.isAutoSend,
						note: input.note,
					},
				);
				return updatePayerAction({ id: input.id, ...merged });
			}),
	);

	server.registerTool(
		"delete_payer",
		{
			title: "Excluir pessoa",
			description:
				"Exclui uma pessoa e os lançamentos atribuídos a ela. Irreversível — confirme antes.",
			inputSchema: { id: idField("pessoa") },
			annotations: { destructiveHint: true },
		},
		({ id }) => runAction(() => deletePayerAction({ id })),
	);

	// ── Anotações ──────────────────────────────────────────────────────────
	server.registerTool(
		"list_notes",
		{
			title: "Anotações e tarefas",
			description:
				"Lista anotações e listas de tarefas (ativas e, se pedido, arquivadas).",
			inputSchema: { includeArchived: z.boolean().default(false) },
			annotations: { readOnlyHint: true },
		},
		({ includeArchived }) =>
			runRead(async () => {
				const { userId } = await getMcpFinancialContext();
				const { activeNotes, archivedNotes } =
					await fetchAllNotesForUser(userId);
				const strip = (list: typeof activeNotes) =>
					list.map(({ attachments, ...note }) => ({
						...note,
						attachmentCount: attachments.length,
					}));
				return includeArchived
					? { active: strip(activeNotes), archived: strip(archivedNotes) }
					: { active: strip(activeNotes) };
			}),
	);

	server.registerTool(
		"create_note",
		{
			title: "Criar anotação",
			description:
				"Cria uma nota (type=nota, exige description) ou lista de tarefas (type=tarefa, exige tasks). Título até 30 caracteres; conteúdo até 350.",
			inputSchema: {
				title: z.string().trim().min(1).max(30),
				type: z.enum(["nota", "tarefa"]).default("nota"),
				description: z.string().max(350).optional(),
				tasks: z.array(taskInput).optional(),
			},
		},
		(input) =>
			runAction(() =>
				createNoteAction({
					title: input.title,
					type: input.type,
					description: input.description ?? "",
					tasks: normalizeTasks(input.tasks),
				}),
			),
	);

	server.registerTool(
		"update_note",
		{
			title: "Editar anotação",
			description:
				"Edita uma anotação. Para tarefas, envie a lista completa atualizada (mantendo os ids) — por exemplo para marcar uma tarefa como concluída.",
			inputSchema: {
				id: idField("anotação"),
				title: z.string().trim().min(1).max(30).optional(),
				description: z.string().max(350).optional(),
				tasks: z.array(taskInput).optional(),
			},
		},
		(input) =>
			runAction(async () => {
				const current = await db.query.notes.findFirst({
					where: and(eq(notes.id, input.id), eq(notes.userId, viewerUserId())),
				});
				if (!current)
					return { success: false, error: "Anotação não encontrada." };
				const currentTasks = current.tasks ? JSON.parse(current.tasks) : [];
				return updateNoteAction({
					id: input.id,
					title: input.title ?? current.title ?? "",
					type: current.type === "tarefa" ? "tarefa" : "nota",
					description: input.description ?? current.description ?? "",
					tasks: input.tasks ? normalizeTasks(input.tasks) : currentTasks,
				});
			}),
	);

	server.registerTool(
		"archive_note",
		{
			title: "Arquivar anotação",
			description: "Arquiva (archived=true) ou desarquiva uma anotação.",
			inputSchema: {
				id: idField("anotação"),
				archived: z.boolean().default(true),
			},
		},
		(input) => runAction(() => archiveNoteAction(input)),
	);

	server.registerTool(
		"delete_note",
		{
			title: "Excluir anotação",
			description: "Exclui uma anotação definitivamente.",
			inputSchema: { id: idField("anotação") },
			annotations: { destructiveHint: true },
		},
		({ id }) => runAction(() => deleteNoteAction({ id })),
	);

	// ── Pré-lançamentos (inbox) ─────────────────────────────────────────────
	server.registerTool(
		"list_inbox",
		{
			title: "Pré-lançamentos",
			description:
				"Lista as notificações bancárias capturadas pelo Companion que aguardam revisão (pending), já processadas ou descartadas.",
			inputSchema: {
				status: z
					.enum(["pending", "processed", "discarded"])
					.default("pending"),
				page: z.number().int().min(1).default(1),
				pageSize: z.number().int().min(1).max(100).default(30),
			},
			annotations: { readOnlyHint: true },
		},
		(input) =>
			runRead(() =>
				fetchInboxItemsPage(viewerUserId(), input.status, {
					page: input.page,
					pageSize: input.pageSize,
				}),
			),
	);

	server.registerTool(
		"process_inbox_item",
		{
			title: "Lançar pré-lançamento",
			description:
				"Transforma um pré-lançamento em lançamento (mesmos campos de create_transaction) e o marca como processado.",
			inputSchema: {
				inboxItemId: idField("pré-lançamento"),
				name: z.string().trim().min(1),
				amount: z.number().min(0),
				transactionType: z.enum(TRANSACTION_TYPES).default("Despesa"),
				paymentMethod: z.enum(PAYMENT_METHODS),
				condition: z.enum(TRANSACTION_CONDITIONS).default("À vista"),
				categoryId: idField("categoria"),
				accountId: idField("conta").optional(),
				cardId: idField("cartão").optional(),
				payerId: idField("pessoa").optional(),
				purchaseDate: z
					.string()
					.regex(/^\d{4}-\d{2}-\d{2}$/u)
					.optional(),
				installmentCount: z.number().int().min(2).max(60).optional(),
				isSettled: z.boolean().optional(),
				note: z.string().max(500).optional(),
			},
		},
		({ inboxItemId, ...input }) =>
			runAction(async () => {
				const { adminPayerId } = await getMcpFinancialContext();
				const purchaseDate =
					input.purchaseDate ??
					(toDateOnlyString(getTodayInfo().date) as string);
				const created = await createTransactionAction({
					...input,
					purchaseDate,
					period: await resolveTransactionPeriodForMcp({
						...input,
						purchaseDate,
					}),
					payerId: input.payerId ?? adminPayerId,
					note: input.note ?? null,
					isSplit: false,
				});
				if (!created.success) return created;
				const marked = await markInboxAsProcessedAction({ inboxItemId });
				if (!marked.success) return marked;
				return {
					success: true,
					message: "Lançamento criado e pré-lançamento processado.",
					data: created.data,
				};
			}),
	);

	server.registerTool(
		"discard_inbox_item",
		{
			title: "Descartar/restaurar pré-lançamento",
			description:
				"Descarta (ou restaura, com restore=true) um pré-lançamento.",
			inputSchema: {
				inboxItemId: idField("pré-lançamento"),
				restore: z.boolean().default(false),
			},
		},
		({ inboxItemId, restore }) =>
			runAction(() =>
				restore
					? restoreDiscardedInboxItemAction({ inboxItemId })
					: discardInboxItemAction({ inboxItemId }),
			),
	);

	server.registerTool(
		"delete_inbox_item",
		{
			title: "Excluir pré-lançamento",
			description:
				"Exclui definitivamente um pré-lançamento já processado ou descartado. Para um pendente, descarte primeiro (discard_inbox_item).",
			inputSchema: { inboxItemId: idField("pré-lançamento") },
			annotations: { destructiveHint: true },
		},
		({ inboxItemId }) =>
			runAction(() => deleteInboxItemAction({ inboxItemId })),
	);
}
