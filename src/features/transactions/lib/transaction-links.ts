/**
 * Vínculos entre lançamentos (tabela `lancamento_vinculos`).
 *
 * A origem é o dinheiro que se moveu — um recebimento (Pix de reembolso) ou um
 * pagamento — e o destino é o lançamento que ele quita. O valor alocado nunca
 * passa do valor de nenhum dos dois lados.
 */

export const TRANSACTION_LINK_KINDS = [
	"reembolso",
	"pagamento",
	"adiantamento",
] as const;

export type TransactionLinkKind = (typeof TRANSACTION_LINK_KINDS)[number];

export const TRANSACTION_LINK_KIND_LABELS: Record<TransactionLinkKind, string> =
	{
		reembolso: "Reembolso",
		pagamento: "Pagamento",
		adiantamento: "Adiantamento",
	};

/** Meio centavo: absorve arredondamento de numeric(12,2) vindo como texto. */
const CENT_TOLERANCE = 0.005;

export type LinkSide = {
	id: string;
	name: string;
	amount: number;
	/** Soma do que já está alocado neste lançamento, fora os vínculos novos. */
	alreadyLinked: number;
};

export type LinkAllocation = { targetId: string; amount: number };

/**
 * Confere se as alocações cabem na origem e em cada destino. Devolve a
 * primeira mensagem de erro ou null.
 */
export function validateLinkAllocations(
	source: LinkSide,
	targets: LinkSide[],
	allocations: LinkAllocation[],
): string | null {
	if (allocations.length === 0) return "Informe ao menos um lançamento.";

	const seen = new Set<string>();
	for (const allocation of allocations) {
		if (allocation.targetId === source.id) {
			return "Um lançamento não pode ser vinculado a ele mesmo.";
		}
		if (seen.has(allocation.targetId)) {
			return "O mesmo lançamento aparece duas vezes.";
		}
		seen.add(allocation.targetId);
		if (!(allocation.amount > 0))
			return "O valor vinculado deve ser maior que zero.";
	}

	const sourceTotal =
		source.alreadyLinked + allocations.reduce((sum, a) => sum + a.amount, 0);
	if (sourceTotal - Math.abs(source.amount) > CENT_TOLERANCE) {
		const free = Math.max(0, Math.abs(source.amount) - source.alreadyLinked);
		return `"${source.name}" tem R$ ${free.toFixed(2).replace(".", ",")} livres para vincular.`;
	}

	for (const allocation of allocations) {
		const target = targets.find((t) => t.id === allocation.targetId);
		if (!target) return "Lançamento de destino não encontrado.";
		const free = Math.abs(target.amount) - target.alreadyLinked;
		if (allocation.amount - free > CENT_TOLERANCE) {
			return `"${target.name}" tem R$ ${Math.max(0, free).toFixed(2).replace(".", ",")} livres para vincular.`;
		}
	}

	return null;
}
