import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";
import {
	addLoanEntryAction,
	createLoanAction,
	deleteLoanAction,
	registerLoanPaymentAction,
	removeLoanMovementAction,
	updateLoanAction,
} from "@/features/loans/actions";
import { fetchLoansOverview } from "@/features/loans/queries";
import {
	dateField,
	idField,
	runAction,
	runRead,
} from "@/features/mcp/lib/tool-helpers";
import { getApiIdentitySession } from "@/shared/lib/auth/api-identity";

function viewerUserId() {
	const session = getApiIdentitySession();
	if (!session) throw new Error("Sessão MCP não encontrada.");
	return session.user.id;
}

const amountField = z
	.number()
	.positive()
	.describe("Valor em reais (positivo).");

export function registerLoanTools(server: McpServer) {
	server.registerTool(
		"list_loans",
		{
			title: "Listar empréstimos",
			description:
				'Empréstimos que a família pegou com pessoas: credor, quanto entrou, quanto já foi pago, saldo devedor e os movimentos (entradas e baixas, com o lançamento de cada um). Traz também os lançamentos em "Empréstimo" ainda sem empréstimo (incomeCandidates) e as contas para dar baixa.',
			inputSchema: {},
			annotations: { readOnlyHint: true },
		},
		() => runRead(() => fetchLoansOverview(viewerUserId())),
	);

	server.registerTool(
		"create_loan",
		{
			title: "Criar empréstimo",
			description:
				'Cadastra um empréstimo de um credor. Vincule as entradas que já existem como lançamentos em "Empréstimo" (incomeTransactionIds, de list_loans.incomeCandidates) — não crie lançamento novo para elas. Use manualEntries só para dinheiro que não passou pelas contas (ex.: a pessoa pagou uma conta por você).',
			inputSchema: {
				lender: z.string().min(1).describe("Quem emprestou."),
				description: z.string().optional(),
				note: z.string().optional(),
				incomeTransactionIds: z.array(idField("lançamento")).optional(),
				manualEntries: z
					.array(
						z.object({
							amount: amountField,
							date: dateField,
							note: z.string().optional(),
						}),
					)
					.optional(),
			},
		},
		(input) => runAction(() => createLoanAction(input)),
	);

	server.registerTool(
		"update_loan",
		{
			title: "Editar empréstimo",
			description: "Altera credor, descrição ou anotação de um empréstimo.",
			inputSchema: {
				id: idField("empréstimo"),
				lender: z.string().min(1).optional(),
				description: z.string().nullable().optional(),
				note: z.string().nullable().optional(),
			},
		},
		(input) => runAction(() => updateLoanAction(input)),
	);

	server.registerTool(
		"delete_loan",
		{
			title: "Remover empréstimo",
			description:
				"Remove o empréstimo e seus movimentos. Os lançamentos nas contas são mantidos.",
			inputSchema: { id: idField("empréstimo") },
			annotations: { destructiveHint: true },
		},
		(input) => runAction(() => deleteLoanAction(input)),
	);

	server.registerTool(
		"add_loan_entry",
		{
			title: "Nova entrada no empréstimo",
			description:
				'Soma dinheiro recebido ao empréstimo: informe transactionId (lançamento existente em "Empréstimo") OU amount+date para uma entrada sem lançamento.',
			inputSchema: {
				loanId: idField("empréstimo"),
				transactionId: idField("lançamento").optional(),
				amount: amountField.optional(),
				date: dateField.optional(),
				note: z.string().optional(),
			},
		},
		({ loanId, transactionId, amount, date, note }) =>
			runAction(() =>
				transactionId
					? addLoanEntryAction({ loanId, transactionId })
					: addLoanEntryAction({
							loanId,
							amount: amount ?? 0,
							date: date ?? "",
							note: note ?? null,
						}),
			),
	);

	server.registerTool(
		"register_loan_payment",
		{
			title: "Dar baixa no empréstimo",
			description:
				'Registra um pagamento ao credor e abate o saldo devedor. Se o pagamento já está nas contas (ex.: Pix importado do extrato), informe transactionId para só vincular. Senão, informe amount+date+accountId: cria a saída na conta com a categoria "Pagamento de empréstimo". Só registre com evidência (extrato/comprovante).',
			inputSchema: {
				loanId: idField("empréstimo"),
				transactionId: idField("lançamento").optional(),
				amount: amountField.optional(),
				date: dateField.optional(),
				accountId: idField("conta").optional(),
				note: z.string().optional(),
			},
		},
		({ loanId, transactionId, amount, date, accountId, note }) =>
			runAction(() =>
				transactionId
					? registerLoanPaymentAction({ loanId, transactionId })
					: registerLoanPaymentAction({
							loanId,
							amount: amount ?? 0,
							date: date ?? "",
							accountId: accountId ?? "",
							note: note ?? null,
						}),
			),
	);

	server.registerTool(
		"remove_loan_movement",
		{
			title: "Remover movimento do empréstimo",
			description:
				"Desfaz uma entrada ou baixa. deleteTransaction=true também apaga o lançamento da baixa; por padrão o lançamento fica.",
			inputSchema: {
				movementId: idField("movimento"),
				deleteTransaction: z.boolean().optional(),
			},
			annotations: { destructiveHint: true },
		},
		(input) => runAction(() => removeLoanMovementAction(input)),
	);
}
