"use client";

import { RiLink } from "@remixicon/react";
import { useEffect, useState } from "react";
import { currencyFormatter } from "@/features/transactions/lib/formatting-helpers";
import { TRANSACTION_LINK_KIND_LABELS } from "@/features/transactions/lib/transaction-links";
import type {
	LinkedTransactionSummary,
	TransactionLinksData,
} from "@/features/transactions/lib/transaction-links-queries";
import { fetchTransactionLinksClient } from "@/features/transactions/lib/transactions-api-client";
import { Badge } from "@/shared/components/ui/badge";
import { formatDate, parseLocalDateString } from "@/shared/utils/date";

interface TransactionLinksSectionProps {
	transactionId: string;
	/** Abre o detalhe do lançamento do outro lado do vínculo. */
	onOpenTransaction?: (transactionId: string) => void;
}

/**
 * Vínculos por ID do lançamento: o que ele quita (quando é um recebimento ou
 * pagamento) e o que o quita (quando é a despesa reembolsada). Some quando não
 * há vínculo.
 */
export function TransactionLinksSection({
	transactionId,
	onOpenTransaction,
}: TransactionLinksSectionProps) {
	const [data, setData] = useState<TransactionLinksData | null>(null);

	useEffect(() => {
		let cancelled = false;
		setData(null);
		void fetchTransactionLinksClient(transactionId)
			.then((result) => {
				if (!cancelled) setData(result);
			})
			.catch(() => {
				if (!cancelled) setData({ settles: [], settledBy: [] });
			});
		return () => {
			cancelled = true;
		};
	}, [transactionId]);

	if (!data || (data.settles.length === 0 && data.settledBy.length === 0)) {
		return null;
	}

	return (
		<section className="space-y-3">
			<h3 className="text-xs font-semibold uppercase tracking-wide text-muted-foreground">
				Vínculos
			</h3>
			{data.settles.length > 0 ? (
				<LinkGroup
					title="Quita"
					items={data.settles}
					onOpenTransaction={onOpenTransaction}
				/>
			) : null}
			{data.settledBy.length > 0 ? (
				<LinkGroup
					title="Quitado por"
					items={data.settledBy}
					onOpenTransaction={onOpenTransaction}
				/>
			) : null}
		</section>
	);
}

function LinkGroup({
	title,
	items,
	onOpenTransaction,
}: {
	title: string;
	items: LinkedTransactionSummary[];
	onOpenTransaction?: (transactionId: string) => void;
}) {
	const total = items.reduce((sum, item) => sum + item.amount, 0);
	return (
		<div className="space-y-1.5">
			<div className="flex items-center justify-between text-xs text-muted-foreground">
				<span>{title}</span>
				<span className="font-mono">{currencyFormatter.format(total)}</span>
			</div>
			<ul className="divide-y rounded-lg border">
				{items.map((item) => {
					const where =
						item.transaction.accountName ?? item.transaction.cardName ?? "";
					const date = item.transaction.purchaseDate
						? formatDate(parseLocalDateString(item.transaction.purchaseDate))
						: "";
					const content = (
						<>
							<RiLink className="size-4 shrink-0 text-muted-foreground" />
							<div className="min-w-0 flex-1">
								<p className="truncate text-sm">{item.transaction.name}</p>
								<p className="truncate text-xs text-muted-foreground">
									{[date, where].filter(Boolean).join(" · ")}
								</p>
							</div>
							<Badge variant="outline" className="shrink-0">
								{TRANSACTION_LINK_KIND_LABELS[item.kind] ?? item.kind}
							</Badge>
							<span className="shrink-0 font-mono text-sm">
								{currencyFormatter.format(item.amount)}
							</span>
						</>
					);
					return (
						<li key={item.linkId}>
							{onOpenTransaction ? (
								<button
									type="button"
									className="flex w-full min-w-0 items-center gap-2 px-3 py-2 text-left hover:bg-muted/50"
									onClick={() => onOpenTransaction(item.transaction.id)}
								>
									{content}
								</button>
							) : (
								<div className="flex min-w-0 items-center gap-2 px-3 py-2">
									{content}
								</div>
							)}
						</li>
					);
				})}
			</ul>
		</div>
	);
}
