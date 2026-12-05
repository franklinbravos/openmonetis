import { NextResponse } from "next/server";
import { fetchTransactionLinksAction } from "@/features/transactions/actions/link-actions";
import { requireAuthSession } from "@/shared/lib/actions/action-route-handler";

const PRIVATE_RESPONSE_HEADERS = {
	"Cache-Control": "private, no-store",
};

type RouteContext = {
	params: Promise<{ transactionId: string }>;
};

export async function GET(_request: Request, context: RouteContext) {
	const { unauthorized } = await requireAuthSession();
	if (unauthorized) return unauthorized;

	const { transactionId } = await context.params;
	const data = await fetchTransactionLinksAction(transactionId);

	return NextResponse.json(data, { headers: PRIVATE_RESPONSE_HEADERS });
}
