import { NextResponse } from "next/server";
import {
	createTagAction,
	fetchTagOptionsAction,
} from "@/features/tags/actions";
import {
	requireAuthSession,
	runActionJson,
} from "@/shared/lib/actions/action-route-handler";

export async function GET() {
	const { unauthorized } = await requireAuthSession();
	if (unauthorized) return unauthorized;

	const result = await fetchTagOptionsAction();
	return NextResponse.json(result, {
		status: result.success ? 200 : 400,
		headers: { "Cache-Control": "private, no-store" },
	});
}

export async function POST(request: Request) {
	const { unauthorized } = await requireAuthSession();
	if (unauthorized) return unauthorized;

	const input = await request.json();
	return runActionJson(() => createTagAction(input));
}
