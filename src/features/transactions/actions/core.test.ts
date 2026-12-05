import { describe, expect, it } from "vitest";
import { parseLocalDateString } from "@/shared/utils/date";
import {
	buildTransactionRecords,
	centsToDecimalString,
	isInitialBalanceTransaction,
} from "./core";

describe("centsToDecimalString", () => {
	it("converte centavos em decimal com 2 casas", () => {
		expect(centsToDecimalString(5050)).toBe("50.50");
		expect(centsToDecimalString(5000)).toBe("50.00");
		expect(centsToDecimalString(5)).toBe("0.05");
	});

	it("lida com valores negativos", () => {
		expect(centsToDecimalString(-5050)).toBe("-50.50");
	});

	it("normaliza -0 para 0.00", () => {
		expect(centsToDecimalString(-0)).toBe("0.00");
	});
});

describe("isInitialBalanceTransaction", () => {
	const base = {
		note: "saldo inicial",
		transactionType: "Receita",
		condition: "À vista",
		paymentMethod: "Pix",
	};

	it("reconhece lançamento de saldo inicial", () => {
		expect(isInitialBalanceTransaction(base)).toBe(true);
	});

	it("rejeita quando um campo difere", () => {
		expect(isInitialBalanceTransaction({ ...base, note: "Outra coisa" })).toBe(
			false,
		);
		expect(
			isInitialBalanceTransaction({ ...base, paymentMethod: "Crédito" }),
		).toBe(false);
		expect(
			isInitialBalanceTransaction({ ...base, transactionType: "Despesa" }),
		).toBe(false);
	});

	it("rejeita registro nulo ou vazio", () => {
		expect(isInitialBalanceTransaction(null)).toBe(false);
		expect(isInitialBalanceTransaction(undefined)).toBe(false);
	});
});

describe("buildTransactionRecords: período de lançamento em conta", () => {
	const build = (overrides: Record<string, unknown>) =>
		buildTransactionRecords({
			data: {
				name: "Teste",
				transactionType: "Despesa",
				condition: "À vista",
				paymentMethod: "Pix",
				amount: 10,
				purchaseDate: "2026-10-02",
				accountId: "acc",
				isSettled: true,
				...overrides,
			} as never,
			userId: "u",
			period: "2026-10",
			purchaseDate: parseLocalDateString(
				(overrides.purchaseDate as string) ?? "2026-10-02",
			),
			dueDate: null,
			boletoPaymentDate: null,
			shares: [{ payerId: "p", amountCents: 1000 }],
			amountSign: -1,
			shouldNullifySettled: false,
			seriesId: null,
		});

	it("lançamento retroativo pago fica no mês da data, não no mês atual", () => {
		expect(build({})[0]?.period).toBe("2026-10");
		expect(build({ purchaseDate: "2025-03-15" })[0]?.period).toBe("2025-03");
	});

	it("recorrência em conta avança um mês por ocorrência", () => {
		const records = build({ condition: "Recorrente", recurrenceCount: 3 });
		expect(records.map((record) => record.period)).toEqual([
			"2026-10",
			"2026-11",
			"2026-12",
		]);
	});
});
