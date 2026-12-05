"use server";

import { and, eq, inArray } from "drizzle-orm";
import { z } from "zod";
import {
	categories,
	financialAccounts,
	loanMovements,
	loans,
	transactions,
} from "@/db/schema";
import { computeLoanBalance } from "@/features/loans/lib/loan-balance";
import {
	fetchLinkedTransactionIds,
	LOAN_PAYMENT_CATEGORY,
} from "@/features/loans/queries";
import {
	createTransactionAction,
	deleteTransactionAction,
} from "@/features/transactions/actions/single-actions";
import {
	ActionError,
	type ActionResult,
	handleActionError,
	revalidateForEntity,
} from "@/shared/lib/actions/helpers";
import { getUser } from "@/shared/lib/auth/server";
import { db } from "@/shared/lib/db";
import { assertFinancialEditAccess } from "@/shared/lib/payers/financial-access";
import { getAdminPayerId } from "@/shared/lib/payers/get-admin-id";
import { uuidSchema } from "@/shared/lib/schemas/common";
import { formatDecimalForDbRequired } from "@/shared/utils/currency";
import { parseLocalDateString } from "@/shared/utils/date";

const dateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/u, "Data inválida.");
const amountSchema = z.coerce
	.number({ message: "Informe o valor." })
	.positive("O valor deve ser maior que zero.");
const noteSchema = z.string().trim().max(500).nullable().optional();

async function context() {
	const user = await getUser();
	const { dataOwnerUserId } = await assertFinancialEditAccess(user.id);
	return { user, ownerUserId: dataOwnerUserId };
}

async function loadLoan(ownerUserId: string, loanId: string) {
	const loan = await db.query.loans.findFirst({
		where: and(eq(loans.id, loanId), eq(loans.userId, ownerUserId)),
	});
	if (!loan) throw new ActionError("Empréstimo não encontrado.");
	return loan;
}

/** Recalcula e grava o status (aberto/quitado) a partir dos movimentos. */
async function refreshLoanStatus(loanId: string) {
	const movements = await db.query.loanMovements.findMany({
		columns: { kind: true, amount: true },
		where: eq(loanMovements.loanId, loanId),
	});
	const balance = computeLoanBalance(
		movements.map((m) => ({ kind: m.kind, amount: Number(m.amount) })),
	);
	await db
		.update(loans)
		.set({
			status: balance.settled ? "quitado" : "aberto",
			updatedAt: new Date(),
		})
		.where(eq(loans.id, loanId));
	return balance;
}

/** Lançamentos de entrada: do dono, ainda não usados por outro empréstimo. */
async function loadIncomeTransactions(ownerUserId: string, ids: string[]) {
	if (ids.length === 0) return [];
	const [rows, linked] = await Promise.all([
		db.query.transactions.findMany({
			columns: { id: true, amount: true, purchaseDate: true },
			where: and(
				inArray(transactions.id, ids),
				eq(transactions.userId, ownerUserId),
			),
		}),
		fetchLinkedTransactionIds(ownerUserId),
	]);
	if (rows.length !== ids.length) {
		throw new ActionError("Algum lançamento informado não foi encontrado.");
	}
	if (rows.some((row) => linked.has(row.id))) {
		throw new ActionError(
			"Algum lançamento já está vinculado a um empréstimo.",
		);
	}
	return rows;
}

const entrySchema = z.object({
	amount: amountSchema,
	date: dateSchema,
	note: noteSchema,
});

const createSchema = z.object({
	lender: z.string().trim().min(1, "Informe quem emprestou.").max(120),
	description: z.string().trim().max(200).nullable().optional(),
	note: noteSchema,
	/** Lançamentos em "Empréstimo" que trouxeram o dinheiro. */
	incomeTransactionIds: z.array(uuidSchema("Lançamento")).optional(),
	/** Entradas sem lançamento (ex.: alguém pagou uma conta por você). */
	manualEntries: z.array(entrySchema).optional(),
});

export async function createLoanAction(
	input: z.input<typeof createSchema>,
): Promise<ActionResult<{ id: string }>> {
	try {
		const { user, ownerUserId } = await context();
		const data = createSchema.parse(input);
		const income = await loadIncomeTransactions(
			ownerUserId,
			data.incomeTransactionIds ?? [],
		);

		const [loan] = await db
			.insert(loans)
			.values({
				userId: ownerUserId,
				lender: data.lender,
				description: data.description ?? null,
				note: data.note ?? null,
			})
			.returning({ id: loans.id });

		const movements = [
			...income.map((t) => ({
				userId: ownerUserId,
				loanId: loan.id,
				kind: "entrada",
				amount: formatDecimalForDbRequired(Math.abs(Number(t.amount))),
				date: t.purchaseDate,
				transactionId: t.id,
			})),
			...(data.manualEntries ?? []).map((e) => ({
				userId: ownerUserId,
				loanId: loan.id,
				kind: "entrada",
				amount: formatDecimalForDbRequired(e.amount),
				date: parseLocalDateString(e.date),
				note: e.note ?? null,
			})),
		];
		if (movements.length > 0) await db.insert(loanMovements).values(movements);
		await refreshLoanStatus(loan.id);

		revalidateForEntity("loans", user.id);
		return {
			success: true,
			message: "Empréstimo criado.",
			data: { id: loan.id },
		};
	} catch (error) {
		return handleActionError(error) as ActionResult<never>;
	}
}

const updateSchema = z.object({
	id: uuidSchema("Empréstimo"),
	lender: z.string().trim().min(1).max(120).optional(),
	description: z.string().trim().max(200).nullable().optional(),
	note: noteSchema,
});

export async function updateLoanAction(
	input: z.input<typeof updateSchema>,
): Promise<ActionResult> {
	try {
		const { user, ownerUserId } = await context();
		const data = updateSchema.parse(input);
		await loadLoan(ownerUserId, data.id);
		await db
			.update(loans)
			.set({
				...(data.lender !== undefined ? { lender: data.lender } : {}),
				...(data.description !== undefined
					? { description: data.description }
					: {}),
				...(data.note !== undefined ? { note: data.note } : {}),
				updatedAt: new Date(),
			})
			.where(eq(loans.id, data.id));
		revalidateForEntity("loans", user.id);
		return { success: true, message: "Empréstimo atualizado." };
	} catch (error) {
		return handleActionError(error);
	}
}

const idSchema = z.object({ id: uuidSchema("Empréstimo") });

export async function deleteLoanAction(
	input: z.input<typeof idSchema>,
): Promise<ActionResult> {
	try {
		const { user, ownerUserId } = await context();
		const { id } = idSchema.parse(input);
		await loadLoan(ownerUserId, id);
		await db.delete(loans).where(eq(loans.id, id));
		revalidateForEntity("loans", user.id);
		return {
			success: true,
			message: "Empréstimo removido. Os lançamentos foram mantidos.",
		};
	} catch (error) {
		return handleActionError(error);
	}
}

const addEntrySchema = z.union([
	z.object({
		loanId: uuidSchema("Empréstimo"),
		transactionId: uuidSchema("Lançamento"),
	}),
	z.object({ loanId: uuidSchema("Empréstimo") }).merge(entrySchema),
]);

/** Nova entrada: vincula um lançamento em "Empréstimo" ou registra à mão. */
export async function addLoanEntryAction(
	input: z.input<typeof addEntrySchema>,
): Promise<ActionResult> {
	try {
		const { user, ownerUserId } = await context();
		const data = addEntrySchema.parse(input);
		await loadLoan(ownerUserId, data.loanId);

		if ("transactionId" in data) {
			const [income] = await loadIncomeTransactions(ownerUserId, [
				data.transactionId,
			]);
			await db.insert(loanMovements).values({
				userId: ownerUserId,
				loanId: data.loanId,
				kind: "entrada",
				amount: formatDecimalForDbRequired(Math.abs(Number(income.amount))),
				date: income.purchaseDate,
				transactionId: income.id,
			});
		} else {
			await db.insert(loanMovements).values({
				userId: ownerUserId,
				loanId: data.loanId,
				kind: "entrada",
				amount: formatDecimalForDbRequired(data.amount),
				date: parseLocalDateString(data.date),
				note: data.note ?? null,
			});
		}
		await refreshLoanStatus(data.loanId);
		revalidateForEntity("loans", user.id);
		return { success: true, message: "Entrada registrada." };
	} catch (error) {
		return handleActionError(error);
	}
}

async function ensurePaymentCategory(ownerUserId: string) {
	const existing = await db.query.categories.findFirst({
		columns: { id: true },
		where: and(
			eq(categories.userId, ownerUserId),
			eq(categories.name, LOAN_PAYMENT_CATEGORY),
			eq(categories.type, "despesa"),
		),
	});
	if (existing) return existing.id;
	const [created] = await db
		.insert(categories)
		.values({
			userId: ownerUserId,
			name: LOAN_PAYMENT_CATEGORY,
			type: "despesa",
			icon: "RiHandCoinLine",
		})
		.returning({ id: categories.id });
	return created.id;
}

const paymentSchema = z.union([
	z.object({
		loanId: uuidSchema("Empréstimo"),
		/** Lançamento de saída que já existe (ex.: Pix importado do extrato). */
		transactionId: uuidSchema("Lançamento"),
	}),
	z.object({
		loanId: uuidSchema("Empréstimo"),
		amount: amountSchema,
		date: dateSchema,
		accountId: uuidSchema("Conta"),
		note: noteSchema,
	}),
]);

/** Baixa: cria a saída na conta (ou vincula uma existente) e abate o saldo. */
export async function registerLoanPaymentAction(
	input: z.input<typeof paymentSchema>,
): Promise<ActionResult<{ outstanding: number; transactionId: string }>> {
	try {
		const { user, ownerUserId } = await context();
		const data = paymentSchema.parse(input);
		const loan = await loadLoan(ownerUserId, data.loanId);

		let transactionId: string;
		let amount: number;
		let date: Date;

		if ("transactionId" in data) {
			const [tx, linked] = await Promise.all([
				db.query.transactions.findFirst({
					columns: { id: true, amount: true, purchaseDate: true },
					where: and(
						eq(transactions.id, data.transactionId),
						eq(transactions.userId, ownerUserId),
					),
				}),
				fetchLinkedTransactionIds(ownerUserId),
			]);
			if (!tx) throw new ActionError("Lançamento não encontrado.");
			if (linked.has(tx.id)) {
				throw new ActionError(
					"Este lançamento já está vinculado a um empréstimo.",
				);
			}
			transactionId = tx.id;
			amount = Math.abs(Number(tx.amount));
			date = tx.purchaseDate;
		} else {
			const account = await db.query.financialAccounts.findFirst({
				columns: { id: true },
				where: and(
					eq(financialAccounts.id, data.accountId),
					eq(financialAccounts.userId, ownerUserId),
				),
			});
			if (!account) throw new ActionError("Conta não encontrada.");
			const [categoryId, payerId] = await Promise.all([
				ensurePaymentCategory(ownerUserId),
				getAdminPayerId(user.id),
			]);
			const created = await createTransactionAction({
				name: `Pagamento de empréstimo - ${loan.lender}`,
				amount: data.amount,
				transactionType: "Despesa",
				condition: "À vista",
				paymentMethod: "Pix",
				categoryId,
				accountId: data.accountId,
				payerId,
				purchaseDate: data.date,
				isSettled: true,
				note: data.note ?? null,
				isSplit: false,
			});
			if (!created.success) throw new ActionError(created.error);
			const id = created.data?.ids?.[0];
			if (!id) throw new ActionError("Não foi possível criar o lançamento.");
			transactionId = id;
			amount = data.amount;
			date = parseLocalDateString(data.date);
		}

		await db.insert(loanMovements).values({
			userId: ownerUserId,
			loanId: loan.id,
			kind: "pagamento",
			amount: formatDecimalForDbRequired(amount),
			date,
			transactionId,
			note: "note" in data ? (data.note ?? null) : null,
		});
		const balance = await refreshLoanStatus(loan.id);

		revalidateForEntity("loans", user.id);
		return {
			success: true,
			message: balance.settled
				? `Baixa registrada. Empréstimo de ${loan.lender} quitado.`
				: "Baixa registrada.",
			data: { outstanding: balance.outstanding, transactionId },
		};
	} catch (error) {
		return handleActionError(error) as ActionResult<never>;
	}
}

const removeMovementSchema = z.object({
	movementId: uuidSchema("Movimento"),
	/** Também apaga o lançamento da baixa criado por aqui. */
	deleteTransaction: z.boolean().optional().default(false),
});

export async function removeLoanMovementAction(
	input: z.input<typeof removeMovementSchema>,
): Promise<ActionResult> {
	try {
		const { user, ownerUserId } = await context();
		const data = removeMovementSchema.parse(input);
		const movement = await db.query.loanMovements.findFirst({
			where: and(
				eq(loanMovements.id, data.movementId),
				eq(loanMovements.userId, ownerUserId),
			),
		});
		if (!movement) throw new ActionError("Movimento não encontrado.");

		await db.delete(loanMovements).where(eq(loanMovements.id, movement.id));
		if (
			data.deleteTransaction &&
			movement.kind === "pagamento" &&
			movement.transactionId
		) {
			const removed = await deleteTransactionAction({
				id: movement.transactionId,
			});
			if (!removed.success) throw new ActionError(removed.error);
		}
		await refreshLoanStatus(movement.loanId);
		revalidateForEntity("loans", user.id);
		return { success: true, message: "Movimento removido." };
	} catch (error) {
		return handleActionError(error);
	}
}
