import { and, asc, eq, inArray } from "drizzle-orm";
import {
	categories,
	financialAccounts,
	loanMovements,
	loans,
	transactions,
} from "@/db/schema";
import { computeLoanBalance } from "@/features/loans/lib/loan-balance";
import { db } from "@/shared/lib/db";
import { getFinancialDataOwnerId } from "@/shared/lib/payers/financial-context";
import { toDateOnlyString } from "@/shared/utils/date";

export const LOAN_INCOME_CATEGORY = "Empréstimo";
export const LOAN_PAYMENT_CATEGORY = "Pagamento de empréstimo";

export type LoanMovementView = {
	id: string;
	kind: "entrada" | "pagamento";
	amount: number;
	date: string;
	note: string | null;
	transactionId: string | null;
	transactionName: string | null;
	accountName: string | null;
};

export type LoanView = {
	id: string;
	lender: string;
	description: string | null;
	note: string | null;
	status: "aberto" | "quitado";
	borrowed: number;
	paid: number;
	outstanding: number;
	progress: number;
	movements: LoanMovementView[];
};

export type LoanIncomeCandidate = {
	id: string;
	name: string;
	amount: number;
	date: string;
	accountName: string | null;
};

export async function fetchLoansOverview(viewerUserId: string) {
	const ownerUserId = await getFinancialDataOwnerId(viewerUserId);

	const [loanRows, movementRows, accountRows, loanCategory] = await Promise.all(
		[
			db.query.loans.findMany({
				where: eq(loans.userId, ownerUserId),
				orderBy: asc(loans.createdAt),
			}),
			db.query.loanMovements.findMany({
				where: eq(loanMovements.userId, ownerUserId),
				orderBy: asc(loanMovements.date),
			}),
			db.query.financialAccounts.findMany({
				columns: { id: true, name: true, status: true },
				where: eq(financialAccounts.userId, ownerUserId),
				orderBy: asc(financialAccounts.name),
			}),
			db.query.categories.findFirst({
				columns: { id: true },
				where: and(
					eq(categories.userId, ownerUserId),
					eq(categories.name, LOAN_INCOME_CATEGORY),
					eq(categories.type, "receita"),
				),
			}),
		],
	);

	const linkedIds = movementRows
		.map((m) => m.transactionId)
		.filter((id): id is string => Boolean(id));
	const linkedTransactions = linkedIds.length
		? await db.query.transactions.findMany({
				columns: { id: true, name: true, accountId: true },
				where: inArray(transactions.id, linkedIds),
			})
		: [];
	const accountName = new Map(accountRows.map((a) => [a.id, a.name]));
	const txById = new Map(linkedTransactions.map((t) => [t.id, t]));

	const loanViews: LoanView[] = loanRows.map((loan) => {
		const movements: LoanMovementView[] = movementRows
			.filter((m) => m.loanId === loan.id)
			.map((m) => {
				const tx = m.transactionId ? txById.get(m.transactionId) : undefined;
				return {
					id: m.id,
					kind: m.kind === "pagamento" ? "pagamento" : "entrada",
					amount: Number(m.amount),
					date: toDateOnlyString(m.date) ?? "",
					note: m.note,
					transactionId: m.transactionId,
					transactionName: tx?.name ?? null,
					accountName: tx?.accountId
						? (accountName.get(tx.accountId) ?? null)
						: null,
				};
			});
		const balance = computeLoanBalance(movements);
		return {
			id: loan.id,
			lender: loan.lender,
			description: loan.description,
			note: loan.note,
			status: balance.settled ? "quitado" : "aberto",
			...balance,
			movements,
		};
	});

	// Entradas em "Empréstimo" ainda sem empréstimo: candidatas a vincular.
	const incomeCandidates: LoanIncomeCandidate[] = loanCategory
		? (
				await db.query.transactions.findMany({
					columns: {
						id: true,
						name: true,
						amount: true,
						purchaseDate: true,
						accountId: true,
					},
					where: and(
						eq(transactions.userId, ownerUserId),
						eq(transactions.categoryId, loanCategory.id),
					),
					orderBy: asc(transactions.purchaseDate),
				})
			)
				.filter((t) => !linkedIds.includes(t.id))
				.map((t) => ({
					id: t.id,
					name: t.name,
					amount: Math.abs(Number(t.amount)),
					date: toDateOnlyString(t.purchaseDate) ?? "",
					accountName: t.accountId
						? (accountName.get(t.accountId) ?? null)
						: null,
				}))
		: [];

	const open = loanViews.filter((l) => l.status === "aberto");
	return {
		loans: loanViews,
		incomeCandidates,
		accountOptions: accountRows
			.filter((a) => a.status !== "Inativa")
			.map((a) => ({ value: a.id, label: a.name })),
		totals: {
			outstanding:
				Math.round(open.reduce((sum, l) => sum + l.outstanding, 0) * 100) / 100,
			openCount: open.length,
		},
	};
}

export type LoansOverview = Awaited<ReturnType<typeof fetchLoansOverview>>;

/** Lançamentos já usados por algum movimento (para não vincular duas vezes). */
export async function fetchLinkedTransactionIds(ownerUserId: string) {
	const rows = await db.query.loanMovements.findMany({
		columns: { transactionId: true },
		where: and(eq(loanMovements.userId, ownerUserId)),
	});
	return new Set(rows.map((r) => r.transactionId).filter(Boolean) as string[]);
}
