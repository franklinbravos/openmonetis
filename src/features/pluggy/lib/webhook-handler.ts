import { and, eq } from "drizzle-orm";
import { after } from "next/server";
import { pluggyConnections } from "@/db/schema";
import { syncPluggyConnection } from "@/features/pluggy/lib/sync";
import { verifyPluggyWebhookToken } from "@/features/pluggy/lib/webhook";
import { revalidateForEntity } from "@/shared/lib/actions/helpers";
import { db } from "@/shared/lib/db";

/** Eventos que indicam dados novos para buscar. */
const SYNC_EVENTS = new Set([
	"item/created",
	"item/updated",
	"transactions/created",
	"transactions/updated",
]);

const ERROR_EVENTS = new Set(["item/error", "item/login_succeeded"]);

export async function handlePluggyWebhook(request: Request, token: string) {
	const ownerUserId = verifyPluggyWebhookToken(token);
	if (!ownerUserId) {
		return Response.json({ error: "Não autorizado" }, { status: 401 });
	}

	const body = (await request.json().catch(() => null)) as {
		event?: string;
		itemId?: string;
		error?: { message?: string };
	} | null;
	if (!body?.event || !body.itemId) {
		return Response.json({ ok: true, ignored: true });
	}

	const connection = await db.query.pluggyConnections.findFirst({
		where: and(
			eq(pluggyConnections.itemId, body.itemId),
			eq(pluggyConnections.userId, ownerUserId),
		),
	});
	// Item ainda não registrado (o widget registra no sucesso) ou de outro dono.
	if (!connection) return Response.json({ ok: true, ignored: true });

	if (SYNC_EVENTS.has(body.event)) {
		after(async () => {
			try {
				await syncPluggyConnection(ownerUserId, connection.id);
				revalidateForEntity("inbox", ownerUserId);
			} catch (error) {
				console.error("[Pluggy webhook] Falha na sincronização:", error);
			}
		});
	} else if (ERROR_EVENTS.has(body.event)) {
		await db
			.update(pluggyConnections)
			.set({
				status: body.event === "item/error" ? "LOGIN_ERROR" : "UPDATED",
				lastError:
					body.event === "item/error"
						? "O banco pediu nova autenticação. Reconecte em Ajustes › Open Finance."
						: null,
				updatedAt: new Date(),
			})
			.where(eq(pluggyConnections.id, connection.id));
	}

	return Response.json({ ok: true });
}
