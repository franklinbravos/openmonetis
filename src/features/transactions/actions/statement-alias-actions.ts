"use server";

import { z } from "zod";
import { getUser } from "@/shared/lib/auth/server";
import {
	deleteStatementAliases,
	listStatementAliases,
	upsertStatementAliases,
} from "@/shared/lib/import/statement-aliases";
import {
	assertFinancialEditAccess,
	assertFinancialReadAccess,
	FinancialAccessError,
} from "@/shared/lib/payers/financial-access";
import type { ActionResult } from "@/shared/lib/types/actions";

function toErrorResult(error: unknown): { success: false; error: string } {
	if (error instanceof FinancialAccessError) {
		return { success: false, error: error.message };
	}
	if (error instanceof z.ZodError) {
		return {
			success: false,
			error: error.issues[0]?.message ?? "Dados inválidos.",
		};
	}
	console.error("[statement-aliases]", error);
	return { success: false, error: "Algo deu errado" };
}

export async function listStatementAliasesAction() {
	const user = await getUser();
	const { dataOwnerUserId } = await assertFinancialReadAccess(user.id);
	return listStatementAliases(dataOwnerUserId);
}

const saveSchema = z.object({
	aliases: z
		.array(
			z.object({
				statementDescription: z.string().trim().min(1).max(300),
				targetName: z.string().trim().min(1).max(200),
				targetCategoryId: z.string().uuid().nullable().optional(),
			}),
		)
		.min(1)
		.max(100),
});

export async function saveStatementAliasesAction(
	input: z.input<typeof saveSchema>,
): Promise<ActionResult<{ saved: number }>> {
	try {
		const user = await getUser();
		const { dataOwnerUserId } = await assertFinancialEditAccess(user.id);
		const { aliases } = saveSchema.parse(input);
		const saved = await upsertStatementAliases(
			dataOwnerUserId,
			aliases.map((alias) => ({ ...alias, source: "manual" as const })),
		);
		if (saved === 0) {
			return {
				success: false,
				error:
					"O nome do app é igual ao texto do extrato: não há apelido a gravar.",
			};
		}
		return {
			success: true,
			message: saved === 1 ? "Apelido salvo." : `${saved} apelidos salvos.`,
			data: { saved },
		};
	} catch (error) {
		return toErrorResult(error);
	}
}

export async function deleteStatementAliasesAction(input: {
	statementDescriptions: string[];
}): Promise<ActionResult<{ removed: number }>> {
	try {
		const user = await getUser();
		const { dataOwnerUserId } = await assertFinancialEditAccess(user.id);
		const { statementDescriptions } = z
			.object({
				statementDescriptions: z
					.array(z.string().trim().min(1))
					.min(1)
					.max(100),
			})
			.parse(input);
		const removed = await deleteStatementAliases(
			dataOwnerUserId,
			statementDescriptions,
		);
		if (removed === 0)
			return { success: false, error: "Apelido não encontrado." };
		return {
			success: true,
			message: "Apelido removido.",
			data: { removed },
		};
	} catch (error) {
		return toErrorResult(error);
	}
}
