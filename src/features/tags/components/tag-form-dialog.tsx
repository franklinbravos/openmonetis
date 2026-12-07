"use client";

import { useEffect, useState, useTransition } from "react";
import { toast } from "sonner";
import { createTagAction, updateTagAction } from "@/features/tags/actions";
import { Button } from "@/shared/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/shared/components/ui/dialog";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { Textarea } from "@/shared/components/ui/textarea";
import {
	isTagColor,
	TAG_COLORS,
	TAG_NAME_MAX_LENGTH,
	type TagColor,
	tagColorVar,
} from "@/shared/lib/tags/types";
import { cn } from "@/shared/utils/ui";

export type TagFormValues = {
	id?: string;
	name: string;
	color: string | null;
	note: string | null;
};

export function TagFormDialog({
	open,
	onOpenChange,
	initial,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	initial?: TagFormValues | null;
}) {
	const [name, setName] = useState("");
	const [color, setColor] = useState<TagColor | null>(null);
	const [note, setNote] = useState("");
	const [pending, startTransition] = useTransition();
	const editing = Boolean(initial?.id);

	useEffect(() => {
		if (!open) return;
		setName(initial?.name ?? "");
		setColor(
			initial
				? isTagColor(initial.color)
					? initial.color
					: null
				: TAG_COLORS[0],
		);
		setNote(initial?.note ?? "");
	}, [open, initial]);

	const submit = (event: React.FormEvent) => {
		event.preventDefault();
		const trimmed = name.trim();
		if (!trimmed) {
			toast.error("Informe o nome da tag.");
			return;
		}
		startTransition(async () => {
			const result =
				editing && initial?.id
					? await updateTagAction({
							id: initial.id,
							name: trimmed,
							color,
							note: note.trim(),
						})
					: await createTagAction({ name: trimmed, color, note: note.trim() });
			if (result.success) {
				toast.success(result.message);
				onOpenChange(false);
			} else {
				toast.error(result.error);
			}
		});
	};

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="sm:max-w-md">
				<form onSubmit={submit} className="space-y-4">
					<DialogHeader>
						<DialogTitle>{editing ? "Editar tag" : "Nova tag"}</DialogTitle>
						<DialogDescription>
							A tag não muda a categoria: ela só agrupa lançamentos de um mesmo
							assunto.
						</DialogDescription>
					</DialogHeader>

					<div className="space-y-2">
						<Label htmlFor="tag-name">Nome</Label>
						<Input
							id="tag-name"
							value={name}
							maxLength={TAG_NAME_MAX_LENGTH}
							placeholder="Ex.: Viagem Fortaleza"
							onChange={(e) => setName(e.target.value)}
							autoFocus
						/>
					</div>

					<div className="space-y-2">
						<Label>Cor</Label>
						<div className="flex flex-wrap items-center gap-2">
							{[...TAG_COLORS, null].map((option) => {
								const selected = color === option;
								return (
									<button
										key={option ?? "none"}
										type="button"
										onClick={() => setColor(option)}
										aria-label={option ? `Cor ${option}` : "Sem cor"}
										aria-pressed={selected}
										className={cn(
											"size-7 rounded-full border-2 transition",
											selected
												? "border-foreground"
												: "border-transparent hover:border-muted-foreground/50",
										)}
										style={{
											backgroundColor: option
												? tagColorVar(option)
												: "transparent",
										}}
									>
										{option ? null : (
											<span className="block size-full rounded-full border border-dashed border-muted-foreground" />
										)}
									</button>
								);
							})}
						</div>
					</div>

					<div className="space-y-2">
						<Label htmlFor="tag-note">Anotação (opcional)</Label>
						<Textarea
							id="tag-note"
							value={note}
							rows={3}
							placeholder="Ex.: 25 a 30/11, Fortaleza e Cumbuco"
							onChange={(e) => setNote(e.target.value)}
						/>
					</div>

					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							onClick={() => onOpenChange(false)}
							disabled={pending}
						>
							Cancelar
						</Button>
						<Button type="submit" disabled={pending}>
							{editing ? "Salvar" : "Criar tag"}
						</Button>
					</DialogFooter>
				</form>
			</DialogContent>
		</Dialog>
	);
}
