"use client";

import {
	RiBankCardLine,
	RiBankLine,
	RiCheckboxCircleFill,
	RiCheckDoubleLine,
	RiCloseCircleFill,
	RiDownloadLine,
	RiErrorWarningFill,
	RiExternalLinkLine,
	RiFileLine,
	RiFileList2Line,
	RiTimeLine,
	RiUploadCloud2Line,
} from "@remixicon/react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTransition } from "react";
import { toast } from "sonner";
import { markPeriodReconciledClient } from "@/features/reconciliation/lib/reconciliation-api-client";
import type {
	TrackingCell,
	TrackingRow,
} from "@/features/reconciliation/lib/tracking-queries";
import { getImportBatchDownloadUrlClient } from "@/features/transactions/lib/import-api-client";
import MoneyValues from "@/shared/components/money-values";
import { Button } from "@/shared/components/ui/button";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/shared/components/ui/popover";
import type { CoverageCellState } from "@/shared/lib/import/document-coverage";
import { resolveLogoSrc } from "@/shared/lib/logo";
import { cn } from "@/shared/utils/ui";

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

export function formatPeriodLabel(period: string) {
	const [year, month] = period.split("-");
	return `${MONTHS[Number(month) - 1] ?? month}/${year?.slice(2)}`;
}

function formatDate(value: string | null) {
	if (!value) return null;
	const [year, month, day] = value.slice(0, 10).split("-");
	return `${day}/${month}/${year}`;
}

export const TRACKING_STATE_META: Record<
	CoverageCellState,
	{ label: string; description: string; className: string }
> = {
	reconciled: {
		label: "Conciliado",
		description: "Conferido com o banco: os valores batem",
		className: "text-success",
	},
	divergent: {
		label: "Com diferença",
		description: "Conferido com o banco, mas os valores não batem",
		className: "text-destructive",
	},
	imported: {
		label: "Importado",
		description: "Arquivo guardado e lançamentos importados, falta conferir",
		// Contorno neutro: "a fazer" não pode competir com o verde de conciliado.
		className: "text-foreground/60",
	},
	stored: {
		label: "Arquivo guardado",
		description: "Arquivo no histórico, falta conferir",
		className: "text-foreground/60",
	},
	missing: {
		label: "Falta o arquivo",
		description: "Há movimento no app, mas nenhum arquivo guardado",
		className: "text-warning",
	},
	open: {
		label: "Em aberto",
		description: "Fatura ainda não fechou ou mês em andamento",
		className: "text-muted-foreground",
	},
	empty: {
		label: "Sem movimento",
		description: "Nada lançado e nenhum arquivo",
		className: "text-muted-foreground/50",
	},
};

export const TRACKING_STATE_ORDER: CoverageCellState[] = [
	"reconciled",
	"divergent",
	"imported",
	"stored",
	"missing",
	"open",
	"empty",
];

export function TrackingStateIcon({
	state,
	className,
}: {
	state: CoverageCellState;
	className?: string;
}) {
	const iconClass = cn(
		"size-5",
		TRACKING_STATE_META[state].className,
		className,
	);
	switch (state) {
		case "reconciled":
			return <RiCheckboxCircleFill className={iconClass} aria-hidden />;
		case "divergent":
			return <RiCloseCircleFill className={iconClass} aria-hidden />;
		case "imported":
			return <RiFileList2Line className={iconClass} aria-hidden />;
		case "stored":
			return <RiFileLine className={iconClass} aria-hidden />;
		case "missing":
			return <RiErrorWarningFill className={iconClass} aria-hidden />;
		case "open":
			return <RiTimeLine className={iconClass} aria-hidden />;
		default:
			return (
				<span className={cn("text-base leading-none", iconClass)} aria-hidden>
					·
				</span>
			);
	}
}

function DownloadButton({
	batchId,
	fileName,
}: {
	batchId: string;
	fileName: string;
}) {
	const [isPending, startTransition] = useTransition();
	return (
		<Button
			type="button"
			variant="ghost"
			size="icon"
			className="size-7 shrink-0"
			disabled={isPending}
			aria-label={`Baixar ${fileName}`}
			onClick={() => {
				startTransition(async () => {
					try {
						const result = await getImportBatchDownloadUrlClient(batchId);
						if (!result.success) {
							toast.error(result.error);
							return;
						}
						window.open(result.url, "_blank", "noopener,noreferrer");
					} catch {
						toast.error("Não foi possível gerar o link de download.");
					}
				});
			}}
		>
			<RiDownloadLine className="size-4" aria-hidden />
		</Button>
	);
}

function MarkButton({ row, cell }: { row: TrackingRow; cell: TrackingCell }) {
	const router = useRouter();
	const [isPending, startTransition] = useTransition();
	const reconciled = cell.markedReconciled;
	return (
		<Button
			type="button"
			size="sm"
			variant={reconciled ? "outline" : "secondary"}
			className="w-full"
			disabled={isPending}
			onClick={() => {
				startTransition(async () => {
					const result = await markPeriodReconciledClient({
						targetType: row.kind,
						targetId: row.id,
						period: cell.period,
						reconciled: !reconciled,
					});
					if (!result.success) {
						toast.error(result.error);
						return;
					}
					toast.success(result.message);
					router.refresh();
				});
			}}
		>
			<RiCheckDoubleLine className="size-4" aria-hidden />
			{isPending
				? "Salvando…"
				: reconciled
					? "Desmarcar conciliado"
					: "Marcar como conciliado"}
		</Button>
	);
}

function TrackingCellButton({
	row,
	cell,
}: {
	row: TrackingRow;
	cell: TrackingCell;
}) {
	const meta = TRACKING_STATE_META[cell.state];
	const documentLabel = row.kind === "card" ? "fatura" : "extrato";

	return (
		<Popover>
			<PopoverTrigger asChild>
				<button
					type="button"
					className="mx-auto flex size-9 items-center justify-center rounded-md transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
					aria-label={`${row.name}, ${formatPeriodLabel(cell.period)}: ${meta.label}`}
				>
					<TrackingStateIcon state={cell.state} />
				</button>
			</PopoverTrigger>
			<PopoverContent align="center" className="w-80 space-y-3">
				<div className="flex items-start gap-2">
					<TrackingStateIcon state={cell.state} className="mt-0.5" />
					<div className="min-w-0">
						<p className="text-sm font-medium">
							{row.name} · {formatPeriodLabel(cell.period)}
						</p>
						<p className="text-xs text-muted-foreground">
							{meta.label}
							{cell.markedReconciled ? " (marcado à mão)" : null}
							{cell.state === "open" && cell.closingDate
								? ` — fecha em ${formatDate(cell.closingDate)}`
								: null}
						</p>
					</div>
				</div>

				{cell.invoiceCheck ? (
					<dl className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-md border px-3 py-2 text-xs">
						<dt className="text-muted-foreground">Fatura no banco</dt>
						<dd className="text-right">
							<MoneyValues amount={cell.invoiceCheck.bankTotal} />
						</dd>
						<dt className="text-muted-foreground">Fatura no app</dt>
						<dd className="text-right">
							<MoneyValues amount={cell.invoiceCheck.appTotal} />
						</dd>
						<dt className="text-muted-foreground">Diferença</dt>
						<dd
							className={cn(
								"text-right font-medium",
								Math.abs(
									cell.invoiceCheck.appTotal - cell.invoiceCheck.bankTotal,
								) < 0.005
									? "text-success"
									: "text-destructive",
							)}
						>
							<MoneyValues
								amount={
									cell.invoiceCheck.appTotal - cell.invoiceCheck.bankTotal
								}
							/>
						</dd>
					</dl>
				) : null}

				{cell.sessionDifference != null &&
				Math.abs(cell.sessionDifference) >= 0.005 ? (
					<p className="text-xs text-destructive">
						Última conciliação com diferença de{" "}
						<MoneyValues amount={cell.sessionDifference} />.
					</p>
				) : null}

				{cell.files.length > 0 ? (
					<ul className="space-y-1">
						{cell.files.map((file) => (
							<li
								key={file.id}
								className="flex items-center gap-2 rounded-md border px-2 py-1"
							>
								<div className="min-w-0 flex-1">
									<p
										className="truncate text-xs font-medium"
										title={file.fileName}
									>
										{file.fileName}
									</p>
									<p className="text-[11px] text-muted-foreground">
										{file.imported ? "Importado" : "Só upload"} · enviado em{" "}
										{formatDate(file.createdAt)}
									</p>
								</div>
								<DownloadButton batchId={file.id} fileName={file.fileName} />
							</li>
						))}
					</ul>
				) : (
					<p className="text-xs text-muted-foreground">
						Nenhum arquivo guardado para este mês.
					</p>
				)}

				<div className="flex flex-col gap-2">
					<MarkButton row={row} cell={cell} />
					<div className="flex flex-col gap-2 sm:flex-row">
						<Button asChild size="sm" variant="outline" className="flex-1">
							<Link href={cell.viewHref}>
								<RiExternalLinkLine className="size-4" aria-hidden />
								Ver {documentLabel}
							</Link>
						</Button>
						<Button asChild size="sm" variant="outline" className="flex-1">
							<Link href={cell.uploadHref}>
								<RiUploadCloud2Line className="size-4" aria-hidden />
								Enviar arquivo
							</Link>
						</Button>
					</div>
				</div>
			</PopoverContent>
		</Popover>
	);
}

function RowLabel({ row }: { row: TrackingRow }) {
	const logoSrc = row.logo ? resolveLogoSrc(row.logo) : null;
	const Fallback = row.kind === "card" ? RiBankCardLine : RiBankLine;
	return (
		<div className="flex min-w-0 items-center gap-2">
			{logoSrc ? (
				<img
					src={logoSrc}
					alt=""
					className="size-6 shrink-0 rounded-full object-contain"
				/>
			) : (
				<Fallback
					className="size-5 shrink-0 text-muted-foreground"
					aria-hidden
				/>
			)}
			<div className="min-w-0">
				<p className="truncate text-sm font-medium">{row.name}</p>
				<p className="text-[11px] text-muted-foreground">
					{row.kind === "card" ? "Cartão · fatura" : "Conta · extrato"}
				</p>
			</div>
		</div>
	);
}

export function TrackingTable({
	periods,
	currentPeriod,
	rows,
}: {
	periods: string[];
	currentPeriod: string;
	rows: TrackingRow[];
}) {
	const groups: { title: string; rows: TrackingRow[] }[] = [
		{ title: "Cartões", rows: rows.filter((row) => row.kind === "card") },
		{ title: "Contas", rows: rows.filter((row) => row.kind === "account") },
	];

	return (
		<div className="-mx-4 overflow-x-auto px-4 sm:mx-0 sm:px-0">
			<table className="w-full min-w-[960px] border-separate border-spacing-0 text-sm">
				<thead>
					<tr>
						<th className="sticky left-0 z-10 bg-card py-2 pr-4 text-left text-xs font-medium text-muted-foreground">
							Conta / cartão
						</th>
						{periods.map((period) => (
							<th
								key={period}
								className={cn(
									"px-1 py-2 text-center text-xs font-medium text-muted-foreground",
									period === currentPeriod && "text-foreground",
								)}
							>
								{formatPeriodLabel(period)}
							</th>
						))}
					</tr>
				</thead>
				{groups
					.filter((group) => group.rows.length > 0)
					.map((group) => (
						<tbody key={group.title}>
							<tr>
								<td
									colSpan={periods.length + 1}
									className="border-t pt-4 pb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground"
								>
									{group.title}
								</td>
							</tr>
							{group.rows.map((row) => (
								<tr key={row.id} className="hover:bg-muted/40">
									<td className="sticky left-0 z-10 max-w-[220px] bg-card py-1.5 pr-4">
										<RowLabel row={row} />
									</td>
									{row.cells.map((cell) => (
										<td key={cell.period} className="px-1 py-1 text-center">
											<TrackingCellButton row={row} cell={cell} />
										</td>
									))}
								</tr>
							))}
						</tbody>
					))}
			</table>
		</div>
	);
}

export function TrackingLegend({
	summary,
}: {
	summary?: Record<CoverageCellState, number>;
}) {
	return (
		<ul className="flex flex-wrap gap-x-4 gap-y-2 text-xs text-muted-foreground">
			{TRACKING_STATE_ORDER.map((state) => (
				<li key={state} className="flex items-center gap-1.5">
					<TrackingStateIcon state={state} className="size-4" />
					<span title={TRACKING_STATE_META[state].description}>
						{TRACKING_STATE_META[state].label}
						{summary && state !== "empty" ? ` (${summary[state]})` : null}
					</span>
				</li>
			))}
		</ul>
	);
}
