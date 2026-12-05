/**
 * Ids das colunas reordenáveis da tabela de lançamentos (extrato).
 * select, purchaseDate e actions são fixos (início, oculto, fim).
 */
const TRANSACTIONS_REORDERABLE_COLUMN_IDS = [
	"name",
	"amount",
	"condition",
	"paymentMethod",
	"categoriaName",
	"pagadorName",
	"note",
	"contaCartao",
] as const;

export const TRANSACTIONS_COLUMN_LABELS: Record<string, string> = {
	name: "Estabelecimento",
	amount: "Valor",
	condition: "Condição",
	paymentMethod: "Forma de Pagamento",
	categoriaName: "Categoria",
	pagadorName: "Pessoa",
	note: "Anotação",
	contaCartao: "Conta/Cartão",
};

export const DEFAULT_TRANSACTIONS_COLUMN_ORDER: string[] = [
	...TRANSACTIONS_REORDERABLE_COLUMN_IDS,
];

const REORDERABLE_IDS: ReadonlySet<string> = new Set(
	TRANSACTIONS_REORDERABLE_COLUMN_IDS,
);

/**
 * Descarta ids que deixaram de ser reordenáveis e completa os que faltam.
 * Preferências antigas ainda trazem `transactionType`, que hoje é fixo na linha
 * do título — sem isso, Ajustes mostraria um item que não muda nada.
 */
export function sanitizeTransactionsColumnOrder(
	order: string[] | null | undefined,
): string[] {
	const kept = (order ?? []).filter((id) => REORDERABLE_IDS.has(id));
	if (kept.length === 0) return DEFAULT_TRANSACTIONS_COLUMN_ORDER;

	const missing = DEFAULT_TRANSACTIONS_COLUMN_ORDER.filter(
		(id) => !kept.includes(id),
	);
	return [...kept, ...missing];
}
