import { loadLogoOptions } from "@/shared/lib/logo/options";

const FALLBACK_LOGO = "dinheiro.png";
const GENERIC_WORDS = new Set([
	"conta",
	"cartao",
	"credito",
	"debito",
	"teste",
	"mcp",
	"banco",
	"bank",
	"corrente",
	"poupanca",
]);

function normalize(value: string) {
	return value
		.normalize("NFD")
		.replace(/[̀-ͯ]/g, "")
		.toLowerCase()
		.replace(/\.(png|jpe?g|svg|webp)$/u, "")
		.replace(/[^a-z0-9]/g, "");
}

/** Procura logos disponíveis pelo nome (ex.: "Nubank" → "nubank.png"). */
export async function searchLogos(query: string, limit = 10) {
	const options = await loadLogoOptions();
	const needle = normalize(query);
	if (!needle) return options.slice(0, limit);

	const exact = options.filter((file) => normalize(file) === needle);
	const prefix = options.filter(
		(file) => !exact.includes(file) && normalize(file).startsWith(needle),
	);
	const partial = options.filter(
		(file) =>
			!exact.includes(file) &&
			!prefix.includes(file) &&
			normalize(file).includes(needle),
	);
	return [...exact, ...prefix, ...partial].slice(0, limit);
}

/**
 * Resolve o logo: usa o arquivo informado se existir; senão procura pelo nome
 * da conta/cartão; por fim cai no logo genérico.
 */
export async function resolveLogo(
	logo: string | null | undefined,
	nameHint: string,
): Promise<string> {
	const options = await loadLogoOptions();
	if (logo && options.includes(logo)) return logo;

	for (const query of [logo, nameHint]) {
		if (!query) continue;
		const [match] = await searchLogos(query, 1);
		if (match) return match;
		// "Conta Nubank PJ" → tenta "nubank"; ignora palavras curtas e genéricas.
		for (const word of query.split(/\s+/u)) {
			if (normalize(word).length < 3 || GENERIC_WORDS.has(normalize(word))) {
				continue;
			}
			const [wordMatch] = await searchLogos(word, 1);
			if (wordMatch) return wordMatch;
		}
	}

	return options.includes(FALLBACK_LOGO)
		? FALLBACK_LOGO
		: (options[0] ?? FALLBACK_LOGO);
}
