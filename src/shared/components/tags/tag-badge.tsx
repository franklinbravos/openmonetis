import { RiHashtag } from "@remixicon/react";
import type { ReactNode } from "react";
import type { TagChip } from "@/shared/lib/tags/types";
import { tagColorVar } from "@/shared/lib/tags/types";
import { cn } from "@/shared/utils/ui";

type TagBadgeProps = {
	tag: Pick<TagChip, "name" | "color">;
	className?: string;
	children?: ReactNode;
	size?: "sm" | "md";
};

/** Etiqueta de uma tag: cor de fundo suave, texto em tom de destaque. */
export function TagBadge({
	tag,
	className,
	children,
	size = "sm",
}: TagBadgeProps) {
	const color = tagColorVar(tag.color);
	return (
		<span
			className={cn(
				"inline-flex max-w-[12rem] items-center gap-0.5 rounded-full border font-medium leading-none",
				size === "sm" ? "px-1.5 py-0.5 text-[0.68rem]" : "px-2 py-1 text-xs",
				className,
			)}
			style={{
				color,
				borderColor: `color-mix(in oklch, ${color} 35%, transparent)`,
				backgroundColor: `color-mix(in oklch, ${color} 12%, transparent)`,
			}}
			title={tag.name}
		>
			<RiHashtag
				className={size === "sm" ? "size-2.5" : "size-3"}
				aria-hidden
			/>
			<span className="truncate">{tag.name}</span>
			{children}
		</span>
	);
}

type TagBadgeListProps = {
	tags: TagChip[] | undefined;
	className?: string;
	max?: number;
};

/** Lista compacta de tags; passa de `max`, mostra "+N". */
export function TagBadgeList({ tags, className, max = 3 }: TagBadgeListProps) {
	if (!tags || tags.length === 0) return null;
	const shown = tags.slice(0, max);
	const hidden = tags.length - shown.length;
	return (
		<span className={cn("inline-flex flex-wrap items-center gap-1", className)}>
			{shown.map((tag) => (
				<TagBadge key={tag.id} tag={tag} />
			))}
			{hidden > 0 ? (
				<span
					className="text-[0.68rem] text-muted-foreground"
					title={tags
						.slice(max)
						.map((tag) => tag.name)
						.join(", ")}
				>
					+{hidden}
				</span>
			) : null}
		</span>
	);
}
