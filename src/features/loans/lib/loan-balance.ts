/** Saldo e progresso de um empréstimo a partir dos movimentos. */

export type LoanMovementLike = {
	kind: "entrada" | "pagamento" | string;
	amount: number;
};

export type LoanBalance = {
	borrowed: number;
	paid: number;
	outstanding: number;
	/** 0–1: quanto do que entrou já foi devolvido. */
	progress: number;
	settled: boolean;
};

const cents = (value: number) => Math.round(value * 100);

export function computeLoanBalance(movements: LoanMovementLike[]): LoanBalance {
	const borrowedCents = movements
		.filter((m) => m.kind === "entrada")
		.reduce((sum, m) => sum + cents(m.amount), 0);
	const paidCents = movements
		.filter((m) => m.kind === "pagamento")
		.reduce((sum, m) => sum + cents(m.amount), 0);
	const outstandingCents = borrowedCents - paidCents;
	return {
		borrowed: borrowedCents / 100,
		paid: paidCents / 100,
		outstanding: outstandingCents / 100,
		progress:
			borrowedCents > 0
				? Math.min(1, Math.max(0, paidCents / borrowedCents))
				: 0,
		settled: borrowedCents > 0 && outstandingCents <= 0,
	};
}
