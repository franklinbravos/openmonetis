"use client";

import { TagPicker } from "@/shared/components/tags/tag-picker";
import { Label } from "@/shared/components/ui/label";
import { useTagOptions } from "@/shared/hooks/use-tag-options";
import type { NoteSectionProps } from "./transaction-dialog-types";

/** Tags de contexto do lançamento (viagem, reforma…), sem mexer na categoria. */
export function TagSection({ formState, onFieldChange }: NoteSectionProps) {
	const { tags, setTags } = useTagOptions();

	return (
		<div className="space-y-1">
			<Label htmlFor="transaction-tags">Tags</Label>
			<TagPicker
				id="transaction-tags"
				options={tags}
				selectedIds={formState.tagIds}
				onChange={(ids) => onFieldChange("tagIds", ids)}
				onCreated={(tag) => setTags((prev) => [...prev, tag])}
				placeholder="Ex.: Viagem Fortaleza"
			/>
		</div>
	);
}
