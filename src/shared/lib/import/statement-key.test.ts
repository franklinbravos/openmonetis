import { describe, expect, it } from "vitest";
import { isSameStatementName, normalizeStatementKey } from "./statement-key";

describe("normalizeStatementKey", () => {
	it("ignora caixa, espaços repetidos, * e # e referência numérica no fim", () => {
		expect(normalizeStatementKey("MP*PADARIAREAL   1234")).toBe(
			"mp padariareal",
		);
		expect(normalizeStatementKey("  Padaria   Real #  ")).toBe("padaria real");
		expect(normalizeStatementKey("UBER TRIP 998877")).toBe("uber trip");
	});

	it("mantém o texto do meio (o salário da Landor é sempre igual)", () => {
		expect(
			normalizeStatementKey(
				'Transferencia recebida: "341 1619 377821 LANDOR SOLUCOES EM TECNOLOGIA"',
			),
		).toBe(
			'transferencia recebida: "341 1619 377821 landor solucoes em tecnologia"',
		);
	});

	it("reconhece quando o nome do app é só outra grafia do extrato", () => {
		expect(isSameStatementName("PADARIA REAL", "Padaria  Real")).toBe(true);
		expect(isSameStatementName("PANIFICADORA REAL LTDA", "Padaria Real")).toBe(
			false,
		);
	});
});
