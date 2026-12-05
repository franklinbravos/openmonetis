import { describe, expect, it } from "vitest";
import { resolveBoletoDueDateLabel } from "./formatting-helpers";

const format = (value: string) => value;

describe("resolveBoletoDueDateLabel", () => {
	it("cala quando o vencimento é o dia em que a linha já está", () => {
		expect(
			resolveBoletoDueDateLabel(
				{
					paymentMethod: "Boleto",
					dueDate: "2026-09-25",
					purchaseDate: "2026-09-25",
				},
				format,
			),
		).toBeNull();
	});

	it("informa o vencimento quando o boleto foi pago em outro dia", () => {
		expect(
			resolveBoletoDueDateLabel(
				{
					paymentMethod: "Boleto",
					dueDate: "2026-09-25",
					purchaseDate: "2026-09-19",
				},
				format,
			),
		).toBe("Venc. 2026-09-25");
	});

	it("compara só a data, ignorando a hora do timestamp", () => {
		expect(
			resolveBoletoDueDateLabel(
				{
					paymentMethod: "Boleto",
					dueDate: "2026-09-25",
					purchaseDate: "2026-09-25T03:00:00.000Z",
				},
				format,
			),
		).toBeNull();
	});

	it("não vale para outras formas de pagamento", () => {
		expect(
			resolveBoletoDueDateLabel(
				{
					paymentMethod: "Pix",
					dueDate: "2026-09-25",
					purchaseDate: "2026-09-19",
				},
				format,
			),
		).toBeNull();
	});

	it("cala sem vencimento gravado", () => {
		expect(
			resolveBoletoDueDateLabel(
				{
					paymentMethod: "Boleto",
					dueDate: null,
					purchaseDate: "2026-09-19",
				},
				format,
			),
		).toBeNull();
	});
});
