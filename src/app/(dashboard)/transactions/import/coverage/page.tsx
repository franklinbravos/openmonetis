import { redirect } from "next/navigation";

/** A grade de acompanhamento mudou para a tela de Conciliação. */
export default function Page() {
	redirect("/reconciliation?aba=acompanhamento");
}
