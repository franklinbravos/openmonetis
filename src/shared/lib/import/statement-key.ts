/**
 * Chave de um texto de extrato para casar apelidos: minúsculas, espaços
 * colapsados, sem referência numérica no fim (NSU, final de cartão) e sem
 * `*`/`#`. "MP*PADARIAREAL 1234" e "mp padariareal" viram a mesma chave.
 */
const TRAILING_REFERENCE_PATTERN = /\s+\d{3,}$/;
const CARD_SUFFIX_PATTERN = /\s+\d{4}$/;

export function normalizeStatementKey(
	description: string | null | undefined,
): string {
	if (!description) return "";
	return description
		.toLowerCase()
		.trim()
		.replace(/\s+/g, " ")
		.replace(TRAILING_REFERENCE_PATTERN, "")
		.replace(CARD_SUFFIX_PATTERN, "")
		.replace(/[*#]/g, " ")
		.replace(/\s+/g, " ")
		.trim();
}

/** O nome dado no app é só outra grafia do texto do banco? */
export function isSameStatementName(a: string, b: string): boolean {
	return normalizeStatementKey(a) === normalizeStatementKey(b);
}
