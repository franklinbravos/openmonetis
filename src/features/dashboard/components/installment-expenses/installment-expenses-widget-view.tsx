import type { InstallmentExpensesData } from "@/features/dashboard/expenses/installment-expenses-queries";
import { InstallmentCommitmentsSummary } from "./installment-commitments-summary";
import { InstallmentExpensesList } from "./installment-expenses-list";

type InstallmentExpensesWidgetViewProps = {
	data: InstallmentExpensesData;
};

export function InstallmentExpensesWidgetView({
	data,
}: InstallmentExpensesWidgetViewProps) {
	return (
		<div className="flex flex-col">
			{data.commitments ? (
				<InstallmentCommitmentsSummary commitments={data.commitments} />
			) : null}
			<InstallmentExpensesList expenses={data.expenses} />
		</div>
	);
}
