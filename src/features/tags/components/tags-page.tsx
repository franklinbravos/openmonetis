"use client";

import {
	RiAddLine,
	RiArchiveLine,
	RiDeleteBin5Line,
	RiInboxUnarchiveLine,
	RiPencilLine,
} from "@remixicon/react";
import Link from "next/link";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { deleteTagAction, updateTagAction } from "@/features/tags/actions";
import {
	TagFormDialog,
	type TagFormValues,
} from "@/features/tags/components/tag-form-dialog";
import type { TagOverviewItem } from "@/features/tags/queries";
import { EmptyState } from "@/shared/components/feedback/empty-state";
import { Money } from "@/shared/components/money";
import { TagBadge } from "@/shared/components/tags/tag-badge";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@/shared/components/ui/alert-dialog";
import { Button } from "@/shared/components/ui/button";
import { Card, CardContent, CardHeader } from "@/shared/components/ui/card";
import { formatDateOnly } from "@/shared/utils/date";

export function formatTagPeriod(first: string | null, last: string | null) {
	if (!first || !last) return "Sem lançamentos";
	const a = formatDateOnly(first);
	const b = formatDateOnly(last);
	return a === b ? a : `${a} a ${b}`;
}

function TagCard({
	tag,
	onEdit,
	onDelete,
}: {
	tag: TagOverviewItem;
	onEdit: () => void;
	onDelete: () => void;
}) {
	const [pending, startTransition] = useTransition();
	const toggleArchived = () =>
		startTransition(async () => {
			const result = await updateTagAction({
				id: tag.id,
				archived: !tag.archived,
			});
			if (result.success) {
				toast.success(tag.archived ? "Tag reativada." : "Tag arquivada.");
			} else {
				toast.error(result.error);
			}
		});

	return (
		<Card className={tag.archived ? "opacity-70" : undefined}>
			<CardHeader className="flex flex-row items-start justify-between gap-2 space-y-0">
				<div className="min-w-0 space-y-1">
					<Link href={`/tags/${tag.id}`} className="inline-flex">
						<TagBadge tag={tag} size="md" />
					</Link>
					{tag.note ? (
						<p className="line-clamp-2 text-xs text-muted-foreground">
							{tag.note}
						</p>
					) : null}
				</div>
				<div className="flex shrink-0 items-center">
					<Button
						variant="ghost"
						size="icon"
						onClick={onEdit}
						aria-label="Editar tag"
					>
						<RiPencilLine className="size-4" />
					</Button>
					<Button
						variant="ghost"
						size="icon"
						onClick={toggleArchived}
						disabled={pending}
						aria-label={tag.archived ? "Reativar tag" : "Arquivar tag"}
						title={tag.archived ? "Reativar" : "Arquivar"}
					>
						{tag.archived ? (
							<RiInboxUnarchiveLine className="size-4" />
						) : (
							<RiArchiveLine className="size-4" />
						)}
					</Button>
					<Button
						variant="ghost"
						size="icon"
						onClick={onDelete}
						aria-label="Excluir tag"
					>
						<RiDeleteBin5Line className="size-4" />
					</Button>
				</div>
			</CardHeader>
			<CardContent className="space-y-3">
				<div className="grid grid-cols-2 gap-3 text-sm">
					<div>
						<p className="text-xs text-muted-foreground">Despesas</p>
						<Money amount={-tag.expenses} variant="expense" size="md" />
					</div>
					<div>
						<p className="text-xs text-muted-foreground">Receitas</p>
						<Money amount={tag.income} variant="income" size="md" />
					</div>
				</div>
				<div className="flex items-center justify-between text-xs text-muted-foreground">
					<span>
						{tag.count} {tag.count === 1 ? "lançamento" : "lançamentos"}
					</span>
					<span>{formatTagPeriod(tag.firstDate, tag.lastDate)}</span>
				</div>
				<Button asChild variant="outline" size="sm" className="w-full">
					<Link href={`/tags/${tag.id}`}>Ver lançamentos</Link>
				</Button>
			</CardContent>
		</Card>
	);
}

export function TagsPage({ tags }: { tags: TagOverviewItem[] }) {
	const [formOpen, setFormOpen] = useState(false);
	const [editing, setEditing] = useState<TagFormValues | null>(null);
	const [toDelete, setToDelete] = useState<TagOverviewItem | null>(null);
	const [deleting, startDelete] = useTransition();

	const active = tags.filter((t) => !t.archived);
	const archived = tags.filter((t) => t.archived);

	const openCreate = () => {
		setEditing(null);
		setFormOpen(true);
	};
	const openEdit = (tag: TagOverviewItem) => {
		setEditing({
			id: tag.id,
			name: tag.name,
			color: tag.color,
			note: tag.note,
		});
		setFormOpen(true);
	};
	const confirmDelete = () => {
		if (!toDelete) return;
		const id = toDelete.id;
		startDelete(async () => {
			const result = await deleteTagAction({ id });
			if (result.success) {
				toast.success(result.message);
				setToDelete(null);
			} else {
				toast.error(result.error);
			}
		});
	};

	const renderGrid = (list: TagOverviewItem[]) => (
		<div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
			{list.map((tag) => (
				<TagCard
					key={tag.id}
					tag={tag}
					onEdit={() => openEdit(tag)}
					onDelete={() => setToDelete(tag)}
				/>
			))}
		</div>
	);

	return (
		<>
			<div className="flex items-center justify-between gap-4">
				<p className="text-sm text-muted-foreground">
					{active.length === 1 ? "1 tag ativa" : `${active.length} tags ativas`}
					{archived.length ? ` · ${archived.length} arquivada(s)` : ""}
				</p>
				<Button onClick={openCreate}>
					<RiAddLine className="size-4" />
					Nova tag
				</Button>
			</div>

			{tags.length === 0 ? (
				<EmptyState
					title="Nenhuma tag ainda"
					description="Crie uma tag como “Viagem Fortaleza” e marque os lançamentos pelo formulário do lançamento ou pelo Claude."
					action={
						<Button onClick={openCreate}>
							<RiAddLine className="size-4" />
							Criar primeira tag
						</Button>
					}
				/>
			) : (
				<>
					{active.length ? renderGrid(active) : null}
					{archived.length ? (
						<section className="space-y-3">
							<h2 className="text-sm font-medium text-muted-foreground">
								Arquivadas
							</h2>
							{renderGrid(archived)}
						</section>
					) : null}
				</>
			)}

			<TagFormDialog
				open={formOpen}
				onOpenChange={setFormOpen}
				initial={editing}
			/>

			<AlertDialog
				open={Boolean(toDelete)}
				onOpenChange={(open) => !open && setToDelete(null)}
			>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>
							Excluir a tag “{toDelete?.name}”?
						</AlertDialogTitle>
						<AlertDialogDescription>
							Os {toDelete?.count ?? 0} lançamento(s) marcados continuam
							existindo, só perdem esta tag. Se quiser apenas tirar a tag da
							lista, arquive em vez de excluir.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel disabled={deleting}>Cancelar</AlertDialogCancel>
						<AlertDialogAction
							onClick={(e) => {
								e.preventDefault();
								confirmDelete();
							}}
							disabled={deleting}
						>
							Excluir
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</>
	);
}
