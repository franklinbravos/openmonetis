import { NextResponse } from "next/server";
import { updateCardImportPdfPasswordSettingsAction } from "@/features/cards/actions/import-pdf-password-action";
import { requireAuthSession } from "@/shared/lib/actions/action-route-handler";
import { handleActionError } from "@/shared/lib/actions/helpers";

type RouteContext = {
	params: Promise<{ cardId: string }>;
};

export async function PATCH(request: Request, context: RouteContext) {
	const { unauthorized } = await requireAuthSession();
	if (unauthorized) return unauthorized;

	try {
		const { cardId } = await context.params;
		const input = await request.json();
		const result = await updateCardImportPdfPasswordSettingsAction({
			...input,
			cardId,
		});

		return NextResponse.json(result, {
			status: result.success ? 200 : 400,
		});
	} catch (error) {
		const result = handleActionError(error);
		return NextResponse.json(result, {
			status: result.success ? 200 : 400,
		});
	}
}
