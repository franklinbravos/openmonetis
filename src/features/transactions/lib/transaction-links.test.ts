import { describe, expect, it } from "vitest";
import { validateLinkAllocations } from "./transaction-links";

const pix = { id: "pix", name: "Pix Rebeca", amount: 208, alreadyLinked: 0 };
const discamp = { id: "d", name: "Discamp", amount: -155.15, alreadyLinked: 0 };
const saco = { id: "s", name: "Saco", amount: -52.85, alreadyLinked: 0 };

describe("validateLinkAllocations", () => {
	it("aceita um Pix que cobre exatamente duas despesas", () => {
		expect(
			validateLinkAllocations(
				pix,
				[discamp, saco],
				[
					{ targetId: "d", amount: 155.15 },
					{ targetId: "s", amount: 52.85 },
				],
			),
		).toBeNull();
	});

	it("recusa alocar mais que o valor da origem", () => {
		expect(
			validateLinkAllocations(
				{ ...pix, alreadyLinked: 100 },
				[discamp],
				[{ targetId: "d", amount: 155.15 }],
			),
		).toMatch(/R\$ 108,00 livres/);
	});

	it("recusa alocar mais que o valor do destino", () => {
		expect(
			validateLinkAllocations(pix, [saco], [{ targetId: "s", amount: 60 }]),
		).toMatch(/Saco/);
	});

	it("recusa vincular a si mesmo e destino repetido", () => {
		expect(
			validateLinkAllocations(pix, [], [{ targetId: "pix", amount: 1 }]),
		).toMatch(/ele mesmo/);
		expect(
			validateLinkAllocations(
				pix,
				[saco],
				[
					{ targetId: "s", amount: 1 },
					{ targetId: "s", amount: 1 },
				],
			),
		).toMatch(/duas vezes/);
	});
});
