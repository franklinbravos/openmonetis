import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import { z } from "zod";
import { ActionError } from "@/shared/lib/actions/action-error";
import { getApiIdentitySession } from "@/shared/lib/auth/api-identity";
import { FinancialAccessError } from "@/shared/lib/payers/financial-access";
import { resolveFinancialDataContext } from "@/shared/lib/payers/financial-context";
import { toDateOnlyString } from "@/shared/utils/date";

type ActionLikeResult<T> =
	| { success: true; message?: string; data?: T }
	| { success: false; error: string };

export const periodField = z
	.string()
	.regex(/^\d{4}-(0[1-9]|1[0-2])$/u, "Use o formato YYYY-MM.")
	.describe("Período no formato YYYY-MM (ex.: 2026-11).");

export const dateField = z
	.string()
	.regex(/^\d{4}-\d{2}-\d{2}$/u, "Use o formato YYYY-MM-DD.")
	.describe("Data no formato YYYY-MM-DD.");

export const idField = (entity: string) =>
	z.string().uuid(`${entity} inválido.`).describe(`ID (uuid) de ${entity}.`);

/** Serializa datas como YYYY-MM-DD/ISO e numéricos do banco como número. */
function toSerializable(value: unknown): unknown {
	return JSON.parse(
		JSON.stringify(value, (_key, raw) => (raw === undefined ? null : raw)),
	);
}

export function jsonResult(data: unknown): CallToolResult {
	return {
		content: [
			{ type: "text", text: JSON.stringify(toSerializable(data), null, 2) },
		],
	};
}

export function toolError(message: string): CallToolResult {
	return { isError: true, content: [{ type: "text", text: message }] };
}

function describeError(error: unknown): string {
	if (error instanceof z.ZodError) {
		return error.issues[0]?.message ?? "Dados inválidos.";
	}
	if (error instanceof ActionError || error instanceof FinancialAccessError) {
		return error.message;
	}
	console.error("[MCP] Erro ao executar ferramenta:", error);
	return "Algo deu errado. Tente novamente.";
}

/** Executa uma leitura e devolve o resultado como JSON. */
export async function runRead(
	fn: () => Promise<unknown>,
): Promise<CallToolResult> {
	try {
		return jsonResult(await fn());
	} catch (error) {
		return toolError(describeError(error));
	}
}

/** Executa uma Server Action e traduz o `ActionResult` para o MCP. */
export async function runAction<T>(
	fn: () => Promise<ActionLikeResult<T>>,
): Promise<CallToolResult> {
	try {
		const result = await fn();
		if (!result.success) return toolError(result.error);
		return jsonResult({
			ok: true,
			message: result.message ?? "Operação concluída.",
			...(result.data !== undefined ? { data: result.data } : {}),
		});
	} catch (error) {
		return toolError(describeError(error));
	}
}

/** Usuário dono do token desta requisição. */
export function getMcpUserId(): string {
	const session = getApiIdentitySession();
	if (!session) throw new ActionError("Sessão MCP não encontrada.");
	return session.user.id;
}

/** Contexto familiar: quem é o dono dos dados e qual é a pessoa admin. */
export async function getMcpFinancialContext() {
	const userId = getMcpUserId();
	const context = await resolveFinancialDataContext(userId);
	if (!context.canReadFinancial) {
		throw new ActionError(
			"Sem acesso aos dados financeiros. Conclua o cadastro inicial no app.",
		);
	}
	return { userId, ...context };
}

export function toMoney(value: unknown): number {
	const parsed = typeof value === "number" ? value : Number(value ?? 0);
	return Number.isFinite(parsed) ? Math.round(parsed * 100) / 100 : 0;
}

export function toDateOnly(value: unknown): string | null {
	if (value instanceof Date || typeof value === "string") {
		return toDateOnlyString(value);
	}
	return null;
}

/** Aplica apenas os campos informados (undefined = manter o valor atual). */
export function mergeDefined<T extends Record<string, unknown>>(
	current: T,
	patch: Partial<T>,
): T {
	const next = { ...current };
	for (const [key, value] of Object.entries(patch)) {
		if (value !== undefined) (next as Record<string, unknown>)[key] = value;
	}
	return next;
}
