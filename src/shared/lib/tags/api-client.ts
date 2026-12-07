import {
	fetchActionResult,
	jsonRequestBody,
} from "@/shared/lib/actions/action-api-client";
import type { ActionResult } from "@/shared/lib/types/actions";
import type { TagColor, TagOption } from "./types";

export async function fetchTagOptionsClient(): Promise<TagOption[]> {
	const result = await fetchActionResult<{ tags: TagOption[] }>("/api/tags", {
		method: "GET",
	});
	return result.success ? (result.data?.tags ?? []) : [];
}

export function createTagClient(input: {
	name: string;
	color?: TagColor | null;
}): Promise<ActionResult<{ tag: TagOption }>> {
	return fetchActionResult<{ tag: TagOption }>("/api/tags", {
		method: "POST",
		...jsonRequestBody(input),
	});
}

export function setTransactionTagsClient(
	transactionId: string,
	tagIds: string[],
): Promise<ActionResult> {
	return fetchActionResult(`/api/transactions/${transactionId}/tags`, {
		method: "PUT",
		...jsonRequestBody({ tagIds }),
	});
}
