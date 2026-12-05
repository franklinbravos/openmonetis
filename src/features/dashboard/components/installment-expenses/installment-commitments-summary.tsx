import type { InstallmentCommitments } from "@/features/dashboard/expenses/installment-expenses-queries";
import MoneyValues from "@/shared/components/money-values";

const MONTHS = [
	"jan",
	"fev",
	"mar",
	"abr",
	"mai",
	"jun",
	"jul",
	"ago",
	"set",
	"out",
	"nov",
	"dez",
];

function formatPeriodShort(period: string) {
	const [year, month] = period.split("-");
	return `${MONTHS[Number(month) - 1] ?? month}/${year?.slice(2)}`;
}

const VISIBLE_MONTHS = 4;

/**
 * Compromisso já contratado em parcelas para os meses seguintes ao período do
 * painel: total, quantas parcelas e a fatia de cada mês.
 */
export function InstallmentCommitmentsSummary({
	commitments,
}: {
	commitments: InstallmentCommitments;
}) {
	if (commitments.installments === 0) return null;

	const visible = commitments.months.slice(0, VISIBLE_MONTHS);
	const hidden = commitments.months.length - visible.length;
	const max = Math.max(...visible.map((month) => month.amount), 1);

	return (
		<div className="mb-3 rounded-lg border bg-muted/30 px-3 py-2.5">
			<div className="flex items-baseline justify-between gap-2">
				<p className="text-xs text-muted-foreground">
					Compromisso nos próximos meses
				</p>
				<MoneyValues
					amount={commitments.total}
					className="shrink-0 text-sm font-semibold"
				/>
			</div>
			<p className="text-[11px] text-muted-foreground">
				{commitments.installments}{" "}
				{commitments.installments === 1 ? "parcela" : "parcelas"}
				{commitments.lastPeriod
					? ` até ${formatPeriodShort(commitments.lastPeriod)}`
					: null}
				{hidden > 0 ? ` · próximos ${visible.length} meses abaixo` : null}
			</p>
			<ul className="mt-2 grid grid-cols-4 gap-2">
				{visible.map((month) => (
					<li
						key={month.period}
						className="flex min-w-0 flex-col gap-1"
						title={`${month.installments} ${month.installments === 1 ? "parcela" : "parcelas"}`}
					>
						<div className="h-1.5 rounded-full bg-muted">
							<div
								className="h-full rounded-full bg-primary/70"
								style={{ width: `${Math.max((month.amount / max) * 100, 6)}%` }}
							/>
						</div>
						<span className="text-[11px] text-muted-foreground">
							{formatPeriodShort(month.period)}
						</span>
						<MoneyValues
							amount={month.amount}
							className="truncate text-[11px] font-medium"
						/>
					</li>
				))}
			</ul>
		</div>
	);
}
