import { createPluggyConnectTokenAction } from "@/features/pluggy/actions";
import {
	requireAuthSession,
	runActionJson,
} from "@/shared/lib/actions/action-route-handler";

/**
 * Token de conexão do Pluggy para o widget (Pluggy Connect).
 *
 * As credenciais ficam no servidor (Ajustes › Open Finance, cifradas). O
 * `clientUserId` é sempre o dono dos dados da sessão — nunca vem do corpo da
 * requisição. Corpo opcional: `{ "itemId": "..." }` para reconectar um banco.
 */
export async function POST(request: Request) {
	const { unauthorized } = await requireAuthSession();
	if (unauthorized) return unauthorized;

	const body = await request.json().catch(() => ({}));
	const itemId =
		typeof body?.itemId === "string" && body.itemId ? body.itemId : undefined;

	return runActionJson(() => createPluggyConnectTokenAction({ itemId }));
}
