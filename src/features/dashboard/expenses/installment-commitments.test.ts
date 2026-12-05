import { describe, expect, it } from "vitest";
import { buildInstallmentCommitments } from "./installment-expenses-helpers";

describe("buildInstallmentCommitments", () => {
	it("soma por mês, em ordem, sem erro de centavos", () => {
		const result = buildInstallmentCommitments([
			{ period: "2027-01", amount: -237.92 },
			{ period: "2026-12", amount: -169.47 },
			{ period: "2026-12", amount: -0.1 },
			{ period: "2026-12", amount: -0.2 },
		]);
		expect(result.months).toEqual([
			{ period: "2026-12", amount: 169.77, installments: 3 },
			{ period: "2027-01", amount: 237.92, installments: 1 },
		]);
		expect(result.total).toBe(407.69);
		expect(result.installments).toBe(4);
		expect(result.lastPeriod).toBe("2027-01");
	});

	it("sem parcelas futuras devolve vazio", () => {
		expect(buildInstallmentCommitments([])).toEqual({
			total: 0,
			installments: 0,
			months: [],
			lastPeriod: null,
		});
	});
});
