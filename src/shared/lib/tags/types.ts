/** Tag como aparece num lançamento (badge, filtro, seletor). */
export type TagChip = {
	id: string;
	name: string;
	color: string | null;
};

export type TagOption = TagChip & {
	archived: boolean;
};

/** Cores disponíveis para tags: os mesmos tokens das séries de gráfico. */
export const TAG_COLORS = [
	"chart-1",
	"chart-2",
	"chart-3",
	"chart-4",
	"chart-5",
] as const;

export type TagColor = (typeof TAG_COLORS)[number];

export const TAG_NAME_MAX_LENGTH = 40;
/** Limite por lançamento: tag é contexto, não lista de palavras-chave. */
export const MAX_TAGS_PER_TRANSACTION = 10;

/** Parâmetro de URL do filtro de lançamentos por tag (repetível, id da tag). */
export const TAG_FILTER_PARAM = "tag";

export function normalizeTagName(name: string): string {
	return name.trim().replace(/\s+/g, " ");
}

/** Chave de unicidade: a mesma do índice `tags_user_nome_key`. */
export function tagNameKey(name: string): string {
	return normalizeTagName(name).toLocaleLowerCase("pt-BR");
}

export function isTagColor(value: unknown): value is TagColor {
	return (
		typeof value === "string" &&
		(TAG_COLORS as readonly string[]).includes(value)
	);
}

/** Cor da tag como valor CSS; sem cor, um tom neutro. */
export function tagColorVar(color: string | null | undefined): string {
	return isTagColor(color) ? `var(--${color})` : "var(--muted-foreground)";
}
