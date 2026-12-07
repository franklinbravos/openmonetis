import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { registerPrompts } from "@/features/mcp/lib/prompts";
import { registerAccountCardTools } from "@/features/mcp/tools/account-card-tools";
import { registerContextTools } from "@/features/mcp/tools/context-tools";
import { registerDocumentTools } from "@/features/mcp/tools/document-tools";
import { registerLoanTools } from "@/features/mcp/tools/loan-tools";
import { registerPlanningTools } from "@/features/mcp/tools/planning-tools";
import { registerReconciliationTools } from "@/features/mcp/tools/reconciliation-tools";
import { registerTagTools } from "@/features/mcp/tools/tag-tools";
import { registerTransactionTools } from "@/features/mcp/tools/transaction-tools";

const SERVER_INSTRUCTIONS = `OpenMonetis — finanças pessoais/familiares (BRL).
- Comece com get_profile (data de hoje e período atual) e get_reference_data (IDs de contas, cartões, categorias e pessoas).
- Períodos usam YYYY-MM; datas YYYY-MM-DD; valores em reais, sempre positivos (o tipo define despesa/receita). Fatura de cartão = mês do vencimento.
- Cartão de crédito exige cardId; demais formas de pagamento exigem accountId. Toda despesa/receita precisa de categoryId.
- Resumos: get_period_summary; itens: list_transactions; vários ajustes de uma vez: update_transactions.
- Ferramentas com "delete" são irreversíveis: confirme com o usuário antes de chamar. Antes de gravar em lote, mostre o plano e peça aprovação.
- Faturas e extratos: arquivo anexado na conversa não chega às ferramentas, mas fica no ambiente de código. Gere create_invoice_upload_link e envie o arquivo você mesmo rodando o uploadCommand (curl) no ambiente de código; a resposta JSON traz o importBatchId. Se a rede bloquear o domínio, peça ao usuário para liberar o domínio do OpenMonetis nos domínios permitidos da execução de código, ou entregue o url para ele enviar pelo navegador. Com os bytes do arquivo (ex.: Claude Code), use attach_invoice_file.
- Conferência: reconcile_invoice_file (lê o arquivo no servidor, inclusive PDF com senha via set_card_pdf_password) → mostre divergências → import_invoice_file_lines para o que falta → update_transactions para corrigir → reconcile de novo até fechar. Os prompts conferir_fatura e conferir_extrato têm o roteiro completo.
- Em extrato: Pix para contas próprias e aplicações/resgates são transferências (transfer_between_accounts); pagamentos de fatura vão por set_invoice_payment_status/register_invoice_payments.
- Reembolsos e pagamentos que quitam outros lançamentos (Pix de alguém devolvendo uma compra, um Pix que cobre várias despesas): link_transactions com o recebimento como origem e as despesas como destinos, com o valor de cada uma. Não registre esse vínculo só em texto na anotação.
- Nome do extrato diferente do nome no app (o banco escreve a razão social ou o pagador): mantenha o nome amigável no lançamento e grave o texto do banco com save_statement_aliases — a importação passa a trazer a linha com o nome do app e a casar pelo nome. Não renomeie o lançamento com o texto do banco.
- Tags: agrupam lançamentos de categorias diferentes num mesmo assunto (viagem, reforma, evento) sem mudar a categoria. list_tags → tag_transactions (por nome cria a tag que falta) → get_tag_summary para dizer quanto custou. list_transactions filtra por tagIds/tagNames e devolve as tags de cada lançamento.
- Empréstimos de pessoas: list_loans → create_loan vinculando os lançamentos em "Empréstimo" → register_loan_payment para cada pagamento de volta (vincule o lançamento do extrato quando existir).`;

/**
 * Logo exibido pelo cliente MCP (ex.: lista de conectores do Claude). Precisa
 * de URL absoluta e pública — os ícones da marca ficam fora do login.
 */
function buildServerIcons(appOrigin?: string) {
	if (!appOrigin) return undefined;
	return [
		{
			src: `${appOrigin}/images/web-app-manifest-512x512.png`,
			mimeType: "image/png",
			sizes: ["512x512"],
		},
		{
			src: `${appOrigin}/images/web-app-manifest-192x192.png`,
			mimeType: "image/png",
			sizes: ["192x192"],
		},
		{ src: `${appOrigin}/icon.svg`, mimeType: "image/svg+xml", sizes: ["any"] },
	];
}

export function createOpenMonetisMcpServer(
	version: string,
	appOrigin?: string,
) {
	const server = new McpServer(
		{
			name: "openmonetis",
			title: "OpenMonetis",
			version,
			description: "Finanças pessoais e da família no OpenMonetis.",
			websiteUrl: appOrigin,
			icons: buildServerIcons(appOrigin),
		},
		{ instructions: SERVER_INSTRUCTIONS },
	);

	registerContextTools(server);
	registerPlanningTools(server);
	registerTransactionTools(server);
	registerAccountCardTools(server);
	registerDocumentTools(server);
	registerReconciliationTools(server);
	registerLoanTools(server);
	registerTagTools(server);
	registerPrompts(server);

	return server;
}
