"use client";

import { useCallback, useEffect, useState } from "react";
import { fetchTagOptionsClient } from "@/shared/lib/tags/api-client";
import type { TagOption } from "@/shared/lib/tags/types";

/** Lista de tags do usuário, carregada no cliente (com recarga manual). */
export function useTagOptions(enabled = true) {
	const [tags, setTags] = useState<TagOption[]>([]);
	const [loading, setLoading] = useState(false);

	const reload = useCallback(async () => {
		setLoading(true);
		try {
			setTags(await fetchTagOptionsClient());
		} catch {
			setTags([]);
		} finally {
			setLoading(false);
		}
	}, []);

	useEffect(() => {
		if (enabled) void reload();
	}, [enabled, reload]);

	return { tags, setTags, loading, reload };
}
