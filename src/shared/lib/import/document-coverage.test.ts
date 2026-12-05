import { describe, expect, it } from "vitest";
import {
	buildCoveragePeriods,
	type CoverageBatch,
	parseStatementRangeFromFileName,
	resolveBatchCoveredPeriods,
	resolveCoverageCellState,
	resolveInvoiceClosingDate,
	resolveInvoiceVerdict,
} from "./document-coverage";

const batch = (overrides: Partial<CoverageBatch>): CoverageBatch => ({
	id: "b1",
	sourceFileName: "arquivo.pdf",
	status: "uploaded",
	invoicePeriod: "2026-11",
	cardId: null,
	accountId: null,
	createdAt: "2026-11-20",
	...overrides,
});

describe("buildCoveragePeriods", () => {
	it("termina no período informado e atravessa a virada de ano", () => {
		expect(buildCoveragePeriods("2027-01", 4)).toEqual([
			"2026-10",
			"2026-11",
			"2026-12",
			"2027-01",
		]);
	});
});

describe("parseStatementRangeFromFileName", () => {
	it("lê o padrão do Inter (dd-mm-aaaa-a-dd-mm-aaaa)", () => {
		expect(
			parseStatementRangeFromFileName(
				"Extrato-23-08-2026-a-20-11-2026-PDF.pdf",
			),
		).toEqual({ start: "2026-08", end: "2026-11" });
	});

	it("lê o padrão do Nubank (01JUL2026_31JUL2026)", () => {
		expect(
			parseStatementRangeFromFileName("NU_4721520103_01JAN2026_31JAN2026.pdf"),
		).toEqual({ start: "2026-01", end: "2026-01" });
	});

	it("sem duas datas, não arrisca", () => {
		expect(parseStatementRangeFromFileName("mp_agosto_pdf_260902.pdf")).toBe(
			null,
		);
	});
});

describe("resolveBatchCoveredPeriods", () => {
	it("extrato cobre todos os meses do intervalo do arquivo", () => {
		expect(
			resolveBatchCoveredPeriods(
				batch({
					accountId: "a1",
					sourceFileName: "Extrato-23-08-2026-a-20-11-2026-PDF.pdf",
				}),
			),
		).toEqual(["2026-08", "2026-09", "2026-10", "2026-11"]);
	});

	it("extrato com mês registrado errado usa o mês do nome do arquivo", () => {
		expect(
			resolveBatchCoveredPeriods(
				batch({
					accountId: "a1",
					invoicePeriod: "2026-08",
					sourceFileName: "NU_4721520103_01JAN2026_31JAN2026.pdf",
				}),
			),
		).toEqual(["2026-01"]);
	});

	it("fatura de cartão usa sempre o mês da fatura", () => {
		expect(
			resolveBatchCoveredPeriods(
				batch({
					cardId: "c1",
					invoicePeriod: "2026-10",
					sourceFileName: "Fatura_Itau_20261120-131121.pdf",
				}),
			),
		).toEqual(["2026-10"]);
	});
});

describe("resolveInvoiceClosingDate", () => {
	it("fecha no mesmo mês quando o vencimento vem depois do fechamento", () => {
		expect(resolveInvoiceClosingDate("2026-12", "2", "10")).toBe("2026-12-02");
	});

	it("fecha no mês anterior quando o vencimento vem antes do fechamento", () => {
		expect(resolveInvoiceClosingDate("2026-04", "22", "1")).toBe("2026-03-22");
	});

	it("respeita o último dia de meses curtos", () => {
		expect(resolveInvoiceClosingDate("2026-02", "31", "31")).toBe("2026-02-28");
	});
});

describe("resolveCoverageCellState", () => {
	it("importado vence arquivo guardado", () => {
		expect(
			resolveCoverageCellState({
				batches: [batch({}), batch({ status: "imported" })],
				hasActivity: true,
				isOpen: false,
			}),
		).toBe("imported");
	});

	it("arquivo guardado mesmo com o mês em aberto", () => {
		expect(
			resolveCoverageCellState({
				batches: [batch({})],
				hasActivity: false,
				isOpen: true,
			}),
		).toBe("stored");
	});

	it("sem arquivo: aberto, faltando ou sem movimento", () => {
		expect(
			resolveCoverageCellState({
				batches: [],
				hasActivity: true,
				isOpen: true,
			}),
		).toBe("open");
		expect(
			resolveCoverageCellState({
				batches: [],
				hasActivity: true,
				isOpen: false,
			}),
		).toBe("missing");
		expect(
			resolveCoverageCellState({
				batches: [],
				hasActivity: false,
				isOpen: false,
			}),
		).toBe("empty");
	});
});

describe("conciliação", () => {
	it("veredito da conferência vence o estado do arquivo", () => {
		expect(
			resolveCoverageCellState({
				batches: [],
				hasActivity: true,
				isOpen: false,
				reconciliation: "reconciled",
			}),
		).toBe("reconciled");
		expect(
			resolveCoverageCellState({
				batches: [batch({ status: "imported" })],
				hasActivity: true,
				isOpen: false,
				reconciliation: "divergent",
			}),
		).toBe("divergent");
	});

	it("fatura: total do app contra o total do arquivo, ignorando o sinal", () => {
		expect(resolveInvoiceVerdict(-2928.43, 2928.43)).toBe("reconciled");
		expect(resolveInvoiceVerdict(-2919.8, 2928.43)).toBe("divergent");
		expect(resolveInvoiceVerdict(-100, null)).toBe(null);
	});
});
