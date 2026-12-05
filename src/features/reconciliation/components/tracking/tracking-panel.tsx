import { RiArrowLeftSLine, RiArrowRightSLine } from "@remixicon/react";
import Link from "next/link";
import {
	TrackingLegend,
	TrackingTable,
} from "@/features/reconciliation/components/tracking/tracking-table";
import type { ReconciliationTrackingData } from "@/features/reconciliation/lib/tracking-queries";
import { Button } from "@/shared/components/ui/button";
import {
	Card,
	CardContent,
	CardDescription,
	CardHeader,
	CardTitle,
} from "@/shared/components/ui/card";
import { getCurrentPeriod } from "@/shared/utils/period";

const trackingHref = (year: number) =>
	`/reconciliation?aba=acompanhamento&ano=${year}`;

function buildHeadline(summary: ReconciliationTrackingData["summary"]) {
	const pending = summary.imported + summary.stored;
	const parts = [
		`${summary.reconciled} ${summary.reconciled === 1 ? "mês conciliado" : "meses conciliados"}`,
	];
	if (summary.divergent > 0) parts.push(`${summary.divergent} com diferença`);
	if (pending > 0) parts.push(`${pending} com arquivo a conferir`);
	if (summary.missing > 0) parts.push(`${summary.missing} sem arquivo`);
	return `${parts.join(" · ")}.`;
}

export function TrackingPanel({
	data,
	year,
}: {
	data: ReconciliationTrackingData;
	year: number;
}) {
	const currentYear = Number(getCurrentPeriod().slice(0, 4));

	return (
		<Card>
			<CardHeader className="gap-4 sm:flex-row sm:items-start sm:justify-between">
				<div className="space-y-1">
					<CardTitle>Acompanhamento da conciliação · {year}</CardTitle>
					<CardDescription>{buildHeadline(data.summary)}</CardDescription>
				</div>
				<div className="flex items-center gap-1">
					<Button
						asChild
						variant="outline"
						size="icon"
						aria-label="Ano anterior"
					>
						<Link href={trackingHref(year - 1)}>
							<RiArrowLeftSLine className="size-4" aria-hidden />
						</Link>
					</Button>
					<Button asChild variant="outline" size="sm">
						<Link href={trackingHref(currentYear)}>Este ano</Link>
					</Button>
					<Button
						asChild
						variant="outline"
						size="icon"
						aria-label="Próximo ano"
					>
						<Link href={trackingHref(year + 1)}>
							<RiArrowRightSLine className="size-4" aria-hidden />
						</Link>
					</Button>
				</div>
			</CardHeader>
			<CardContent className="flex flex-col gap-5">
				<TrackingLegend summary={data.summary} />
				{data.rows.length > 0 ? (
					<TrackingTable
						periods={data.periods}
						currentPeriod={data.currentPeriod}
						rows={data.rows}
					/>
				) : (
					<p className="text-sm text-muted-foreground">
						Nenhuma conta ou cartão cadastrado.
					</p>
				)}
				<p className="text-xs text-muted-foreground">
					Cartões são conferidos sozinhos quando o arquivo da fatura tem o total
					impresso: se bate com a fatura no app, fica conciliado. Contas são
					marcadas como conciliadas depois de conferir o saldo com o extrato
					(clique no mês). Extratos cobrem os meses do intervalo no nome do
					arquivo.
				</p>
			</CardContent>
		</Card>
	);
}
