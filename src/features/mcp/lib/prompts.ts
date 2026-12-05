import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { z } from "zod";

/**
 * Roteiros prontos (prompts MCP): no Claude aparecem como atalhos que já
 * trazem o passo a passo da conferência, o mesmo feito à mão com o usuário.
 */
const INVOICE_FLOW = `Confira a fatura do cartão com o OpenMonetis e lance o que faltar.

1. get_profile e get_reference_data para os IDs. Identifique o cartão e o mês da fatura (mês do VENCIMENTO, YYYY-MM).
2. Arquivo: se eu anexei o PDF aqui, gere create_invoice_upload_link para esse cartão/mês e me entregue o link; quando eu disser que enviei, pegue o importBatchId mais recente em list_invoice_files. (Se você tiver os bytes do arquivo, use attach_invoice_file.)
3. reconcile_invoice_file com o importBatchId. Se pedir senha, pergunte se pode salvar a regra com set_card_pdf_password ou use password só nesta leitura.
4. Mostre: total do banco × total do app; o que casou; diferenças de valor; o que falta (com a categoria sugerida); o que sobra no app.
5. Peça minha aprovação e as categorias que faltarem. Só então:
   - import_invoice_file_lines para os itens faltantes (parcelas viram série a partir da parcela atual);
   - update_transactions para corrigir valores/categorias divergentes;
   - se a fatura estiver paga no app, reabra antes (set_invoice_payment_status pendente) e pague de novo depois.
6. Pagamento: confira no extrato da conta de onde saiu; registre com set_invoice_payment_status (pago, data e conta) ou register_invoice_payments para pagamentos parciais/antecipados.
7. Rode reconcile_invoice_file de novo e confirme que fechou ao centavo.`;

const STATEMENT_FLOW = `Confira o extrato da conta com o OpenMonetis e lance o que faltar.

1. get_profile e get_reference_data. Identifique a conta e o período do extrato.
2. Arquivo: create_invoice_upload_link (com accountId e o mês final do extrato) se eu anexei aqui; depois list_invoice_files para o importBatchId. (Com os bytes, attach_invoice_file.)
3. reconcile_invoice_file: compare o saldo final do banco com o saldo do app e liste faltas, sobras e diferenças.
4. Classifique o que falta antes de lançar:
   - Pix/TED para contas próprias e aplicações/resgates → transfer_between_accounts (não é despesa nem receita);
   - pagamento de fatura de cartão → set_invoice_payment_status / register_invoice_payments do cartão certo (confira o valor com a fatura);
   - lançamentos recorrentes já previstos e em aberto → set_transaction_settled (com a data do banco), ajustando o valor se mudou;
   - o resto → import_invoice_file_lines com categoria (sugestões do reconcile ou suggest_categories).
5. Peça minha aprovação antes de gravar e pergunte o que não souber classificar.
6. Rode reconcile_invoice_file de novo e confira o saldo.`;

export function registerPrompts(server: McpServer) {
	server.registerPrompt(
		"conferir_fatura",
		{
			title: "Conferir fatura do cartão",
			description:
				"Confere uma fatura (PDF) com o app, mostra divergências e lança o que faltar após aprovação.",
			argsSchema: {
				cartao: z
					.string()
					.optional()
					.describe("Nome do cartão (ex.: Inter, Nubank)."),
				mes: z.string().optional().describe("Mês da fatura, ex.: 2026-11."),
			},
		},
		({ cartao, mes }) => ({
			messages: [
				{
					role: "user",
					content: {
						type: "text",
						text: `${INVOICE_FLOW}${cartao || mes ? `\n\nCartão: ${cartao ?? "?"} · Mês: ${mes ?? "?"}` : ""}`,
					},
				},
			],
		}),
	);

	server.registerPrompt(
		"conferir_extrato",
		{
			title: "Conferir extrato da conta",
			description:
				"Confere um extrato bancário com o app (saldo e itens), classifica transferências e pagamentos de fatura e lança o que faltar.",
			argsSchema: {
				conta: z.string().optional().describe("Nome da conta (ex.: Inter PJ)."),
			},
		},
		({ conta }) => ({
			messages: [
				{
					role: "user",
					content: {
						type: "text",
						text: `${STATEMENT_FLOW}${conta ? `\n\nConta: ${conta}` : ""}`,
					},
				},
			],
		}),
	);

	server.registerPrompt(
		"resumo_do_mes",
		{
			title: "Resumo do mês",
			description: "Resumo financeiro do mês com destaques e alertas.",
			argsSchema: {
				mes: z.string().optional().describe("YYYY-MM (padrão: atual)."),
			},
		},
		({ mes }) => ({
			messages: [
				{
					role: "user",
					content: {
						type: "text",
						text: `Use get_period_summary${mes ? ` para ${mes}` : ""}, list_invoices e list_budgets. Me dê receitas, despesas e saldo comparados ao mês anterior, as 5 categorias que mais pesaram, orçamentos estourados, faturas a vencer e pré-lançamentos pendentes (list_inbox). Termine com 3 ações práticas.`,
					},
				},
			],
		}),
	);
}
