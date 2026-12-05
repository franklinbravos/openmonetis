import { describe, expect, it } from "vitest";
import {
	type AppRow,
	type DocumentLine,
	nameSimilarity,
	parseInstallment,
	reconcile,
	stripInstallment,
} from "./reconcile-match";

const line = (
	index: number,
	date: string,
	description: string,
	amount: number,
): DocumentLine => ({
	index,
	date,
	description,
	amount,
	installment: parseInstallment(description),
});

const row = (
	id: string,
	purchaseDate: string,
	name: string,
	signedAmount: number,
	installment: AppRow["installment"] = null,
): AppRow => ({
	id,
	name,
	purchaseDate,
	signedAmount,
	installment,
	transactionType: signedAmount < 0 ? "Despesa" : "Receita",
});

describe("parseInstallment / stripInstallment", () => {
	it("entende os formatos dos bancos", () => {
		expect(parseInstallment("MOVIDA RAC ORCA (Parcela 02 de 03)")).toEqual({
			current: 2,
			total: 3,
		});
		expect(parseInstallment("Claro Lj Igt Campin - Parcela 9/12")).toEqual({
			current: 9,
			total: 12,
		});
		expect(parseInstallment("MOVIDA RAC CPS 02/03")).toEqual({
			current: 2,
			total: 3,
		});
		expect(parseInstallment("TAUSTE SUPERMERCADOS")).toBeNull();
		expect(stripInstallment("MOVIDA RAC ORCA (Parcela 02 de 03)")).toBe(
			"MOVIDA RAC ORCA",
		);
		expect(stripInstallment("MOVIDA RAC CPS 02/03")).toBe("MOVIDA RAC CPS");
	});
});

describe("nameSimilarity", () => {
	it("reconhece o mesmo estabelecimento escrito diferente", () => {
		expect(
			nameSimilarity("P ADARIA REAL", "PADARIA REALCAMPINASBR"),
		).toBeGreaterThanOrEqual(0.6);
		expect(nameSimilarity("TAUSTE SUPERMERCADOS", "Drogasil")).toBeLessThan(
			0.3,
		);
	});
});

describe("reconcile", () => {
	it("fatura: casa por valor/data e por parcela, separa pagamento e acha faltas e sobras", () => {
		const lines = [
			line(0, "2026-09-07", "TAUSTE SUPERMERCADOS", -90.14),
			line(1, "2026-01-13", "LIFE BY VIVARA (Parcela 09 de 10)", -78),
			line(2, "2026-08-13", "AvanutriNutricao (Parcela 02 de 03)", -43.33),
			line(3, "2026-09-10", "PAGTO DEBITO AUTOMATICO", 927),
			line(4, "2026-09-15", "Contabilizei Tecnologi", -200.37),
			line(5, "2026-09-20", "CHALEZINHO", -117.64),
		];
		const rows = [
			row("a", "2026-09-07", "Tauste Supermercados", -90.14),
			row("b", "2026-01-13", "LIFE BY VIVARA", -78, { current: 9, total: 10 }),
			row("c", "2026-08-13", "AvanutriNutricao", -43.34, {
				current: 2,
				total: 3,
			}),
			row("d", "2026-10-01", "Contabilizei Tecnologi", -215.17),
			row("e", "2026-09-30", "Item que não está no PDF", -10),
		];

		const result = reconcile(lines, rows, "card");

		expect(result.matched.map((m) => [m.line.index, m.row.id])).toEqual([
			[1, "b"],
			[0, "a"],
		]);
		expect(result.invoicePayments.map((l) => l.index)).toEqual([3]);
		expect(
			result.amountMismatches.map((m) => [
				m.line.index,
				m.row.id,
				m.difference,
			]),
		).toEqual([[2, "c", -0.01]]);
		expect(result.missingInApp.map((l) => l.index)).toEqual([4, 5]);
		expect(result.extraInApp.map((r) => r.id)).toEqual(["d", "e"]);
	});

	it("casa recorrência de mesmo valor e nome lançada em outra data", () => {
		const result = reconcile(
			[line(0, "2026-10-15", "Contabilizei Tecnologi", -195)],
			[
				row("r", "2026-11-01", "Contabilizei Tecnologi", -195),
				row("z", "2026-10-15", "Outra coisa", -195.01),
			],
			"card",
		);
		expect(result.matched.map((m) => m.row.id)).toEqual(["r"]);
		expect(result.extraInApp.map((r) => r.id)).toEqual(["z"]);
	});

	it("extrato: usa janela curta de data e não confunde valores iguais em dias distantes", () => {
		const lines = [
			line(0, "2026-10-13", "Pix enviado: NU PAGAMENTOS SA", -2323.81),
			line(1, "2026-11-09", "Pix enviado: NU PAGAMENTOS SA", -2323.81),
		];
		const rows = [
			row("x", "2026-11-09", "Pagamento fatura - Nubank", -2323.81),
		];

		const result = reconcile(lines, rows, "account");

		expect(result.matched.map((m) => [m.line.index, m.row.id])).toEqual([
			[1, "x"],
		]);
		expect(result.missingInApp.map((l) => l.index)).toEqual([0]);
	});
});
