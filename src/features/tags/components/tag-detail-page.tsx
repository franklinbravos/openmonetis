"use client";

import { RiArrowLeftLine, RiPencilLine } from "@remixicon/react";
import Link from "next/link";
import { useState } from "react";
import { TagFormDialog } from "@/features/tags/components/tag-form-dialog";
import { formatTagPeriod } from "@/features/tags/components/tags-page";
import type { TagBreakdownRow, TagDetail } from "@/features/tags/queries";
import { EmptyState } from "@/shared/components/feedback/empty-state";
import { Money } from "@/shared/components/money";
import { TagBadge } from "@/shared/components/tags/tag-badge";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import {
	Card,
	CardContent,
	CardHeader,
	CardTitle,
} from "@/shared/components/ui/card";
import { TAG_FILTER_PARAM, tagColorVar } from "@/shared/lib/tags/types";
import { formatDateOnly } from "@/shared/utils/date";
import { formatPeriodForUrl, PERIOD_SEARCH_PARAM } from "@/shared/utils/period";

function Breakdown({
	title,
	rows,
	color,
}: {
	title: string;
	rows: TagBreakdownRow[];
	color: string;
}) {
	const max = Math.max(...rows.map((r) => r.total), 0);
	return (
		<Card>
			<CardHeader>
				<CardTitle className="text-base">{title}</CardTitle>
			</CardHeader>
			<CardContent className="space-y-3">
				{rows.length === 0 ? (
					<p className="text-sm text-muted-foreground">Sem despesas.</p>
				) : (
					rows.map((row) => (
						<div key={row.key} className="space-y-1">
							<div className="flex items-center justify-between gap-2 text-sm">
								<span className="truncate">
									{row.label}
									<span className="ml-1 text-xs text-muted-foreground">
										({row.count})
									</span>
								</span>
								<Money amount={row.total} showIcon={false} size="sm" />
							</div>
							<div className="h-1.5 rounded-full bg-muted">
								<div
									className="h-full rounded-full"
									style={{
										width: `${max > 0 ? (row.total / max) * 100 : 0}%`,
										backgroundColor: color,
									}}
								/>
							</div>
						</div>
					))
				)}
			</CardContent>
		</Card>
	);
}

export function TagDetailPage({ detail }: { detail: TagDetail }) {
	const { tag, transactions, byCategory, byMonth } = detail;
	const [editOpen, setEditOpen] = useState(false);
	const color = tagColorVar(tag.color);
	// Abre a lista de lançamentos no mês do lançamento mais recente da tag.
	const lastPeriod = transactions.reduce<string | null>(
		(latest, tx) => (!latest || tx.period > latest ? tx.period : latest),
		null,
	);
	const transactionsHref = `/transactions?${TAG_FILTER_PARAM}=${tag.id}${
		lastPeriod
			? `&${PERIOD_SEARCH_PARAM}=${formatPeriodForUrl(lastPeriod)}`
			: ""
	}`;

	return (
		<>
			<div className="flex flex-wrap items-center justify-between gap-3">
				<div className="flex min-w-0 items-center gap-3">
					<Button asChild variant="ghost" size="icon" aria-label="Voltar">
						<Link href="/tags">
							<RiArrowLeftLine className="size-4" />
						</Link>
					</Button>
					<TagBadge tag={tag} size="md" />
					{tag.archived ? <Badge variant="outline">Arquivada</Badge> : null}
				</div>
				<div className="flex items-center gap-2">
					<Button asChild variant="outline" size="sm">
						<Link href={transactionsHref}>Abrir em Lançamentos</Link>
					</Button>
					<Button variant="outline" size="sm" onClick={() => setEditOpen(true)}>
						<RiPencilLine className="size-4" />
						Editar
					</Button>
				</div>
			</div>
			{tag.note ? (
				<p className="text-sm text-muted-foreground">{tag.note}</p>
			) : null}

			<div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
				<Card>
					<CardContent className="space-y-1">
						<p className="text-xs text-muted-foreground">Despesas</p>
						<Money amount={-tag.expenses} variant="expense" size="lg" />
					</CardContent>
				</Card>
				<Card>
					<CardContent className="space-y-1">
						<p className="text-xs text-muted-foreground">Receitas</p>
						<Money amount={tag.income} variant="income" size="lg" />
					</CardContent>
				</Card>
				<Card>
					<CardContent className="space-y-1">
						<p className="text-xs text-muted-foreground">Lançamentos</p>
						<p className="text-xl font-semibold">{tag.count}</p>
					</CardContent>
				</Card>
				<Card>
					<CardContent className="space-y-1">
						<p className="text-xs text-muted-foreground">Período</p>
						<p className="text-sm font-medium">
							{formatTagPeriod(tag.firstDate, tag.lastDate)}
						</p>
					</CardContent>
				</Card>
			</div>

			{transactions.length === 0 ? (
				<EmptyState
					title="Nenhum lançamento com esta tag"
					description="Marque lançamentos pelo formulário do lançamento (campo Tags) ou peça ao Claude."
				/>
			) : (
				<>
					<div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
						<Breakdown
							title="Despesas por categoria"
							rows={byCategory}
							color={color}
						/>
						<Breakdown title="Despesas por mês" rows={byMonth} color={color} />
					</div>

					<Card>
						<CardHeader>
							<CardTitle className="text-base">Lançamentos</CardTitle>
						</CardHeader>
						<CardContent className="divide-y p-0">
							{transactions.map((tx) => (
								<div
									key={tx.id}
									className="flex items-center justify-between gap-3 px-6 py-3"
								>
									<div className="min-w-0">
										<p className="truncate text-sm font-medium">{tx.name}</p>
										<p className="truncate text-xs text-muted-foreground">
											{formatDateOnly(tx.purchaseDate)}
											{" · "}
											{tx.categoryName ?? "Sem categoria"}
											{" · "}
											{tx.cardName ?? tx.accountName ?? tx.paymentMethod}
											{tx.isSettled === false ? " · em aberto" : ""}
										</p>
									</div>
									<Money
										amount={tx.amount}
										variant={tx.amount < 0 ? "expense" : "income"}
										size="sm"
									/>
								</div>
							))}
						</CardContent>
					</Card>
				</>
			)}

			<TagFormDialog
				open={editOpen}
				onOpenChange={setEditOpen}
				initial={{
					id: tag.id,
					name: tag.name,
					color: tag.color,
					note: tag.note,
				}}
			/>
		</>
	);
}
