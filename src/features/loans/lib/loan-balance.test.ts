import { describe, expect, it } from "vitest";
import { computeLoanBalance } from "./loan-balance";

describe("computeLoanBalance", () => {
	it("soma entradas e baixas em centavos", () => {
		const balance = computeLoanBalance([
			{ kind: "entrada", amount: 5200 },
			{ kind: "entrada", amount: 5115.3 },
			{ kind: "pagamento", amount: 0.1 },
			{ kind: "pagamento", amount: 0.2 },
		]);
		expect(balance).toEqual({
			borrowed: 10315.3,
			paid: 0.3,
			outstanding: 10315,
			progress: 0.3 / 10315.3,
			settled: false,
		});
	});

	it("quita quando as baixas cobrem as entradas", () => {
		const balance = computeLoanBalance([
			{ kind: "entrada", amount: 6000 },
			{ kind: "pagamento", amount: 6000 },
		]);
		expect(balance.settled).toBe(true);
		expect(balance.progress).toBe(1);
		expect(balance.outstanding).toBe(0);
	});

	it("empréstimo sem entradas não está quitado", () => {
		expect(computeLoanBalance([]).settled).toBe(false);
	});
});
