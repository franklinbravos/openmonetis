import { setTransactionTagsAction } from "@/features/tags/actions";
import {
	requireAuthSession,
	runActionJson,
} from "@/shared/lib/actions/action-route-handler";

type RouteContext = {
	params: Promise<{ transactionId: string }>;
};

/** Deixa o lançamento exatamente com as tags enviadas (`{ tagIds: [] }` tira todas). */
export async function PUT(request: Request, context: RouteContext) {
	const { unauthorized } = await requireAuthSession();
	if (unauthorized) return unauthorized;

	const { transactionId } = await context.params;
	const body = (await request.json()) as { tagIds?: unknown };
	const tagIds = Array.isArray(body.tagIds)
		? body.tagIds.filter((id): id is string => typeof id === "string")
		: [];

	return runActionJson(() =>
		setTransactionTagsAction({ transactionIds: [transactionId], tagIds }),
	);
}
