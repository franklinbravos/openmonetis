export type InstallmentExpense = {
	id: string;
	name: string;
	amount: number;
	paymentMethod: string;
	currentInstallment: number | null;
	installmentCount: number | null;
	dueDate: Date | null;
	purchaseDate: Date;
	period: string;
	isSettled: boolean | null;
};

/** Parcelas já contratadas que vencem num mês futuro. */
export type InstallmentCommitmentMonth = {
	period: string;
	amount: number;
	installments: number;
};

/**
 * Compromisso contratado: soma das parcelas de meses posteriores ao período
 * do painel. As séries parceladas geram todas as parcelas no banco, então o
 * futuro já está lá — basta somar.
 */
export type InstallmentCommitments = {
	total: number;
	installments: number;
	months: InstallmentCommitmentMonth[];
	lastPeriod: string | null;
};

export type InstallmentExpensesData = {
	expenses: InstallmentExpense[];
	commitments: InstallmentCommitments;
};
