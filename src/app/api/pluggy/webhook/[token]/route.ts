import { handlePluggyWebhook } from "@/features/pluggy/lib/webhook-handler";

/**
 * Webhook do Pluggy. O token no caminho identifica o dono e é assinado com
 * APP_SECRET (o Pluggy não assina as chamadas). Responde rápido e sincroniza
 * em segundo plano — o Pluggy exige resposta em poucos segundos.
 */
type RouteContext = { params: Promise<{ token: string }> };

export async function POST(request: Request, context: RouteContext) {
	const { token } = await context.params;
	return handlePluggyWebhook(request, token);
}
