import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import { describe, expect, it, vi } from "vitest";

vi.mock("@/shared/lib/db", () => ({ db: {} }));
vi.mock("@/shared/lib/supabase/admin", () => ({ getSupabaseAdmin: vi.fn() }));

const { createOpenMonetisMcpServer } = await import(
	"@/features/mcp/lib/server"
);
const { authenticateMcpRequest } = await import("@/features/mcp/lib/auth");

async function connectClient() {
	const server = createOpenMonetisMcpServer("0.0.0-test");
	const [clientTransport, serverTransport] =
		InMemoryTransport.createLinkedPair();
	const client = new Client({ name: "test", version: "1.0.0" });
	await Promise.all([
		server.connect(serverTransport),
		client.connect(clientTransport),
	]);
	return client;
}

describe("servidor MCP", () => {
	it("expõe as ferramentas de todos os domínios com schema válido", async () => {
		const client = await connectClient();
		const { tools } = await client.listTools();
		const names = tools.map((tool) => tool.name);

		for (const expected of [
			"get_profile",
			"get_reference_data",
			"get_period_summary",
			"list_transactions",
			"create_transaction",
			"update_transaction",
			"delete_transaction",
			"list_accounts",
			"create_card",
			"list_invoices",
			"set_invoice_payment_status",
			"list_budgets",
			"create_category",
			"create_payer",
			"create_note",
			"process_inbox_item",
			"update_transactions",
			"read_invoice_file",
			"reconcile_invoice_file",
			"import_invoice_file_lines",
			"suggest_categories",
			"link_transactions_to_invoice_file",
			"set_card_pdf_password",
			"list_bank_connections",
			"create_invoice_upload_link",
		]) {
			expect(names).toContain(expected);
		}

		for (const tool of tools) {
			expect(tool.description, tool.name).toBeTruthy();
			expect(tool.inputSchema.type, tool.name).toBe("object");
		}

		const create = tools.find((tool) => tool.name === "create_transaction");
		expect(create?.inputSchema.required).toEqual(
			expect.arrayContaining(["name", "amount", "paymentMethod", "categoryId"]),
		);

		const destructive = tools.filter((tool) => tool.name.startsWith("delete_"));
		for (const tool of destructive) {
			expect(tool.annotations?.destructiveHint, tool.name).toBe(true);
		}
	});

	it("expõe os roteiros de conferência como prompts", async () => {
		const client = await connectClient();
		const { prompts } = await client.listPrompts();
		expect(prompts.map((p) => p.name)).toEqual(
			expect.arrayContaining([
				"conferir_fatura",
				"conferir_extrato",
				"resumo_do_mes",
			]),
		);
		const prompt = await client.getPrompt({
			name: "conferir_fatura",
			arguments: { cartao: "Inter", mes: "2026-11" },
		});
		const text = (prompt.messages[0].content as { text: string }).text;
		expect(text).toContain("reconcile_invoice_file");
		expect(text).toContain("Cartão: Inter");
	});

	it("recusa token ausente ou de outro tipo (Companion)", async () => {
		const withoutToken = await authenticateMcpRequest(
			new Request("http://localhost/api/mcp", { method: "POST" }),
		);
		expect(withoutToken).toMatchObject({ ok: false, status: 401 });

		const companionToken = await authenticateMcpRequest(
			new Request("http://localhost/api/mcp", {
				method: "POST",
				headers: { Authorization: "Bearer opm_companiontoken" },
			}),
		);
		expect(companionToken).toMatchObject({ ok: false, status: 401 });
	});
});
