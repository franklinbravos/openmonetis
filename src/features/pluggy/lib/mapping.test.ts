import { describe, expect, it } from "vitest";
import {
	isSyncableTransaction,
	resolvePaymentMethod,
	resolveSyncWindowStart,
	toInboxDraft,
} from "./mapping";

const accountLink = {
	accountName: "Conta Corrente",
	subtype: "CHECKING_ACCOUNT",
	bankName: "Nubank",
	accountId: "acc-1",
	cardId: null,
};

const cardLink = {
	accountName: "Cartão Nubank",
	subtype: "CREDIT_CARD",
	bankName: "Nubank",
	accountId: null,
	cardId: "card-1",
};

describe("toInboxDraft", () => {
	it("saída em conta vira despesa com valor positivo e conta sugerida", () => {
		const draft = toInboxDraft(
			{
				id: "tx-1",
				date: "2026-11-20T10:00:00.000Z",
				description: "PIX ENVIADO MERCADO BOM",
				type: "DEBIT",
				amount: -45.9,
				operationType: "PIX",
			},
			accountLink,
		);

		expect(draft).toMatchObject({
			externalId: "pluggy:tx-1",
			sourceApp: "pluggy",
			sourceAppName: "Nubank",
			parsedAmount: "45.90",
			transactionType: "Despesa",
			paymentMethod: "Pix",
			accountId: "acc-1",
			cardId: null,
		});
		expect(draft.originalTitle).toBe("Conta Corrente · Saída");
	});

	it("compra no cartão vira despesa no cartão, sem conta", () => {
		const draft = toInboxDraft(
			{
				id: "tx-2",
				date: new Date("2026-11-21T00:00:00.000Z"),
				description: "Ifood",
				type: "DEBIT",
				amount: 32.5,
				merchant: { name: "IFOOD", businessName: "iFood Agência" },
			},
			cardLink,
		);

		expect(draft).toMatchObject({
			parsedName: "iFood Agência",
			parsedAmount: "32.50",
			transactionType: "Despesa",
			paymentMethod: "Cartão de crédito",
			accountId: null,
			cardId: "card-1",
		});
	});

	it("entrada em conta vira receita", () => {
		const draft = toInboxDraft(
			{
				id: "tx-3",
				date: "2026-11-05",
				description: "TED RECEBIDA EMPRESA X",
				type: "CREDIT",
				amount: 20000,
			},
			accountLink,
		);
		expect(draft.transactionType).toBe("Receita");
		expect(draft.paymentMethod).toBe("Transferência bancária");
	});
});

describe("resolvePaymentMethod", () => {
	it("usa boleto e débito pelos metadados", () => {
		const base = {
			id: "x",
			date: "2026-01-01",
			type: "DEBIT" as const,
			amount: 1,
		};
		expect(
			resolvePaymentMethod(
				{ ...base, description: "PAGAMENTO DE TITULO" },
				accountLink,
			),
		).toBe("Boleto");
		expect(
			resolvePaymentMethod(
				{ ...base, description: "COMPRA NO DEBITO PADARIA" },
				accountLink,
			),
		).toBe("Cartão de débito");
		expect(
			resolvePaymentMethod({ ...base, description: "OUTRO" }, accountLink),
		).toBeNull();
	});
});

describe("isSyncableTransaction", () => {
	it("ignora pendentes", () => {
		const base = {
			id: "x",
			date: "2026-01-01",
			type: "DEBIT" as const,
			amount: 1,
			description: "a",
		};
		expect(isSyncableTransaction({ ...base, status: "PENDING" })).toBe(false);
		expect(isSyncableTransaction({ ...base, status: "POSTED" })).toBe(true);
		expect(isSyncableTransaction(base)).toBe(true);
	});
});

describe("resolveSyncWindowStart", () => {
	const today = new Date("2026-11-25T12:00:00.000Z");

	it("primeira sincronização usa a data escolhida ou 30 dias", () => {
		expect(
			resolveSyncWindowStart({ syncFrom: "2026-09-01", syncedAt: null, today }),
		).toBe("2026-09-01");
		expect(
			resolveSyncWindowStart({ syncFrom: null, syncedAt: null, today }),
		).toBe("2026-10-26");
	});

	it("as seguintes reabrem 7 dias antes da última, sem passar do piso", () => {
		expect(
			resolveSyncWindowStart({
				syncFrom: "2026-09-01",
				syncedAt: "2026-11-20T10:00:00.000Z",
				today,
			}),
		).toBe("2026-11-13");
		expect(
			resolveSyncWindowStart({
				syncFrom: "2026-11-18",
				syncedAt: "2026-11-20T10:00:00.000Z",
				today,
			}),
		).toBe("2026-11-18");
	});
});
