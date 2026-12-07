"use client";

import { RiAddLine, RiCloseLine, RiExpandUpDownLine } from "@remixicon/react";
import { useMemo, useState } from "react";
import { toast } from "sonner";
import { Button } from "@/shared/components/ui/button";
import {
	Command,
	CommandEmpty,
	CommandGroup,
	CommandInput,
	CommandItem,
	CommandList,
} from "@/shared/components/ui/command";
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
} from "@/shared/components/ui/popover";
import { createTagClient } from "@/shared/lib/tags/api-client";
import {
	MAX_TAGS_PER_TRANSACTION,
	normalizeTagName,
	TAG_NAME_MAX_LENGTH,
	type TagOption,
	tagNameKey,
} from "@/shared/lib/tags/types";
import { cn } from "@/shared/utils/ui";
import { TagBadge } from "./tag-badge";

type TagPickerProps = {
	id?: string;
	options: TagOption[];
	selectedIds: string[];
	onChange: (selectedIds: string[]) => void;
	/** Avisa quando uma tag nova foi criada pelo seletor. */
	onCreated?: (tag: TagOption) => void;
	placeholder?: string;
	allowCreate?: boolean;
	disabled?: boolean;
};

/** Seletor múltiplo de tags com busca e criação na hora. */
export function TagPicker({
	id,
	options,
	selectedIds,
	onChange,
	onCreated,
	placeholder = "Adicionar tag",
	allowCreate = true,
	disabled,
}: TagPickerProps) {
	const [open, setOpen] = useState(false);
	const [query, setQuery] = useState("");
	const [creating, setCreating] = useState(false);
	const selectedSet = useMemo(() => new Set(selectedIds), [selectedIds]);

	const selected = useMemo(
		() =>
			selectedIds
				.map((value) => options.find((option) => option.id === value))
				.filter((option): option is TagOption => Boolean(option)),
		[options, selectedIds],
	);
	const available = useMemo(
		() =>
			options.filter(
				(option) => !selectedSet.has(option.id) && !option.archived,
			),
		[options, selectedSet],
	);

	const typed = normalizeTagName(query);
	const exists = options.some(
		(option) => tagNameKey(option.name) === tagNameKey(typed),
	);
	const canCreate =
		allowCreate &&
		typed.length > 0 &&
		typed.length <= TAG_NAME_MAX_LENGTH &&
		!exists;
	const full = selectedIds.length >= MAX_TAGS_PER_TRANSACTION;

	const add = (tagId: string) => {
		if (selectedSet.has(tagId) || full) return;
		onChange([...selectedIds, tagId]);
	};

	const create = async () => {
		if (!canCreate || creating) return;
		setCreating(true);
		try {
			const result = await createTagClient({ name: typed });
			if (!result.success || !result.data) {
				toast.error(
					result.success ? "Não foi possível criar a tag." : result.error,
				);
				return;
			}
			onCreated?.(result.data.tag);
			add(result.data.tag.id);
			setQuery("");
			setOpen(false);
		} finally {
			setCreating(false);
		}
	};

	return (
		<Popover open={open} onOpenChange={setOpen} modal>
			<PopoverTrigger asChild>
				<Button
					id={id}
					type="button"
					variant="outline"
					role="combobox"
					aria-expanded={open}
					disabled={disabled}
					className={cn(
						"h-auto min-h-9 w-full justify-between px-2 py-1.5 font-normal",
						selected.length === 0 && "text-muted-foreground",
					)}
				>
					<span className="flex min-w-0 flex-1 flex-wrap items-center gap-1.5 text-left">
						{selected.length === 0 ? (
							<span className="px-1 text-sm">{placeholder}</span>
						) : (
							selected.map((tag) => (
								<TagBadge key={tag.id} tag={tag} size="md">
									<span
										role="button"
										tabIndex={0}
										onClick={(event) => {
											event.stopPropagation();
											onChange(selectedIds.filter((value) => value !== tag.id));
										}}
										onKeyDown={(event) => {
											if (event.key !== "Enter" && event.key !== " ") return;
											event.preventDefault();
											event.stopPropagation();
											onChange(selectedIds.filter((value) => value !== tag.id));
										}}
										onMouseDown={(event) => event.stopPropagation()}
										className="ml-0.5 rounded-full p-0.5 opacity-70 transition-opacity hover:opacity-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
										aria-label={`Remover a tag ${tag.name}`}
									>
										<RiCloseLine className="size-3" aria-hidden />
									</span>
								</TagBadge>
							))
						)}
					</span>
					<RiExpandUpDownLine
						className="ml-2 size-4 shrink-0 opacity-50"
						aria-hidden
					/>
				</Button>
			</PopoverTrigger>
			<PopoverContent
				align="start"
				className="w-[var(--radix-popover-trigger-width)] p-0"
			>
				<Command>
					<CommandInput
						placeholder="Buscar ou criar tag..."
						value={query}
						onValueChange={setQuery}
						maxLength={TAG_NAME_MAX_LENGTH}
					/>
					<CommandList>
						<CommandEmpty>
							{canCreate
								? "Nenhuma tag com esse nome."
								: "Nenhuma tag encontrada."}
						</CommandEmpty>
						{full ? (
							<p className="px-3 py-2 text-xs text-muted-foreground">
								Máximo de {MAX_TAGS_PER_TRANSACTION} tags por lançamento.
							</p>
						) : null}
						<CommandGroup>
							{available.map((tag) => (
								<CommandItem
									key={tag.id}
									value={`${tag.name} ${tag.id}`}
									onSelect={() => {
										add(tag.id);
										setQuery("");
										setOpen(false);
									}}
								>
									<TagBadge tag={tag} size="md" />
								</CommandItem>
							))}
						</CommandGroup>
						{canCreate && !full ? (
							<CommandGroup forceMount>
								<CommandItem
									forceMount
									value={`__criar__ ${typed}`}
									onSelect={() => void create()}
									disabled={creating}
									className="gap-2"
								>
									<RiAddLine className="size-4" aria-hidden />
									<span>
										Criar tag <strong>{typed}</strong>
									</span>
								</CommandItem>
							</CommandGroup>
						) : null}
					</CommandList>
				</Command>
			</PopoverContent>
		</Popover>
	);
}
