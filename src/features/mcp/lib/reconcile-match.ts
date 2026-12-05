/**
 * Conferência documento (fatura/extrato) × lançamentos do app.
 *
 * Funções puras: recebem as linhas já lidas do arquivo e os lançamentos já
 * carregados, devolvem o que casou, o que falta, o que sobra e as diferenças
 * de valor. É a mesma conferência feita à mão na tela — aqui para o Claude
 * fazer pelo MCP.
 */

export type Installment = { current: number; total: number };

export type DocumentLine = {
	index: number;
	date: string; // YYYY-MM-DD
	description: string;
	/** Com sinal: negativo = saída/compra, positivo = entrada/crédito. */
	amount: number;
	installment: Installment | null;
};

export type AppRow = {
	id: string;
	name: string;
	purchaseDate: string | null; // YYYY-MM-DD
	signedAmount: number;
	installment: Installment | null;
	transactionType: string;
};

export type ReconcileMode = "card" | "account";

export type MatchedPair = {
	line: DocumentLine;
	row: AppRow;
	dateDiffDays: number;
};

export type AmountMismatch = MatchedPair & { difference: number };

export type ReconcileResult = {
	matched: MatchedPair[];
	amountMismatches: AmountMismatch[];
	missingInApp: DocumentLine[];
	extraInApp: AppRow[];
	/** Créditos do documento que são pagamento da fatura anterior (cartão). */
	invoicePayments: DocumentLine[];
};

const INSTALLMENT_PATTERNS = [
	/parcela\s*0*(\d{1,2})\s*(?:de|\/)\s*0*(\d{1,2})/i,
	/\b0*(\d{1,2})\s*\/\s*0*(\d{1,2})\s*\)?\s*$/,
];

/** "MOVIDA (Parcela 02 de 03)", "Claro - Parcela 9/12", "MOVIDA RAC CPS 02/03". */
export function parseInstallment(description: string): Installment | null {
	for (const pattern of INSTALLMENT_PATTERNS) {
		const match = description.match(pattern);
		if (!match) continue;
		const current = Number(match[1]);
		const total = Number(match[2]);
		if (current >= 1 && total >= 2 && current <= total && total <= 72) {
			return { current, total };
		}
	}
	return null;
}

/** Nome sem a marcação de parcela, para lançar e comparar. */
export function stripInstallment(description: string): string {
	return description
		.replace(
			/\s*[-–(]?\s*parcela\s*\d{1,2}\s*(?:de|\/)\s*\d{1,2}\s*\)?\s*$/i,
			"",
		)
		.replace(/\s+0*\d{1,2}\s*\/\s*0*\d{1,2}\s*$/, "")
		.trim();
}

const PAYMENT_PATTERN =
	/\b(PAGAMENTO|PAGTO|PAGAMENTO EFETUADO|PAGAMENTO RECEBIDO|PAG(?:TO)? DEBITO AUTOMATICO)\b/i;

const cents = (value: number) => Math.round(value * 100);

export function daysBetween(a: string | null, b: string | null): number {
	if (!a || !b) return Number.POSITIVE_INFINITY;
	const diff = Date.parse(`${a}T00:00:00Z`) - Date.parse(`${b}T00:00:00Z`);
	return Math.abs(Math.round(diff / 86_400_000));
}

function normalizeName(value: string) {
	return stripInstallment(value)
		.normalize("NFD")
		.replace(/[̀-ͯ]/g, "")
		.toUpperCase()
		.replace(/[^A-Z0-9 ]/g, " ")
		.replace(/\s+/g, " ")
		.trim();
}

/** 0–1: tokens em comum, com peso extra para o começo igual. */
export function nameSimilarity(a: string, b: string): number {
	const left = normalizeName(a);
	const right = normalizeName(b);
	if (!left || !right) return 0;
	const compactLeft = left.replace(/ /g, "");
	const compactRight = right.replace(/ /g, "");
	let prefix = 0;
	while (
		prefix < compactLeft.length &&
		prefix < compactRight.length &&
		compactLeft[prefix] === compactRight[prefix]
	) {
		prefix++;
	}
	const tokensLeft = new Set(left.split(" ").filter((t) => t.length >= 3));
	const tokensRight = new Set(right.split(" ").filter((t) => t.length >= 3));
	let common = 0;
	for (const token of tokensLeft) if (tokensRight.has(token)) common++;
	const tokenScore =
		tokensLeft.size && tokensRight.size
			? common / Math.min(tokensLeft.size, tokensRight.size)
			: 0;
	const prefixScore = Math.min(prefix, 8) / 8;
	return Math.max(tokenScore, prefixScore);
}

const sameInstallment = (a: Installment | null, b: Installment | null) =>
	Boolean(a && b && a.current === b.current && a.total === b.total);

export function reconcile(
	lines: DocumentLine[],
	rows: AppRow[],
	mode: ReconcileMode,
): ReconcileResult {
	const invoicePayments =
		mode === "card"
			? lines.filter((l) => l.amount > 0 && PAYMENT_PATTERN.test(l.description))
			: [];
	const paymentIndexes = new Set(invoicePayments.map((l) => l.index));
	const pending = lines.filter((l) => !paymentIndexes.has(l.index));

	const usedRows = new Set<string>();
	const matchedLines = new Set<number>();
	const matched: MatchedPair[] = [];
	const amountMismatches: AmountMismatch[] = [];

	const bestRow = (
		line: DocumentLine,
		accept: (row: AppRow, days: number) => boolean,
	) => {
		let best: { row: AppRow; score: number; days: number } | null = null;
		for (const row of rows) {
			if (usedRows.has(row.id)) continue;
			const days = daysBetween(line.date, row.purchaseDate);
			if (!accept(row, days)) continue;
			const score =
				nameSimilarity(line.description, row.name) * 10 -
				Math.min(days, 30) / 10 +
				(sameInstallment(line.installment, row.installment) ? 5 : 0);
			if (!best || score > best.score) best = { row, score, days };
		}
		return best;
	};

	const take = (line: DocumentLine, row: AppRow, days: number) => {
		usedRows.add(row.id);
		matchedLines.add(line.index);
		matched.push({ line, row, dateDiffDays: days });
	};

	// 1) Mesmo valor e mesma parcela: em cartão a data da parcela varia por banco.
	for (const line of pending) {
		if (!line.installment) continue;
		const hit = bestRow(
			line,
			(row) =>
				cents(row.signedAmount) === cents(line.amount) &&
				sameInstallment(line.installment, row.installment),
		);
		if (hit) take(line, hit.row, hit.days);
	}

	// 2) Mesmo valor e data próxima (fatura: 3 dias; extrato: 1 dia), depois janela larga.
	for (const window of mode === "card" ? [3, 10] : [1, 7]) {
		for (const line of pending) {
			if (matchedLines.has(line.index)) continue;
			const hit = bestRow(
				line,
				(row, days) =>
					cents(row.signedAmount) === cents(line.amount) && days <= window,
			);
			if (hit) take(line, hit.row, hit.days);
		}
	}

	// 2b) Mesmo valor e mesmo nome com data distante: recorrência lançada no
	// dia previsto (ex.: dia 1) e cobrada em outro dia pelo banco.
	for (const line of pending) {
		if (matchedLines.has(line.index)) continue;
		const hit = bestRow(
			line,
			(row, days) =>
				cents(row.signedAmount) === cents(line.amount) &&
				days <= 45 &&
				nameSimilarity(line.description, row.name) >= 0.6,
		);
		if (hit) take(line, hit.row, hit.days);
	}

	// 3) Mesmo item com valor diferente: nome parecido, data/parcela batendo, diferença pequena.
	for (const line of pending) {
		if (matchedLines.has(line.index)) continue;
		const hit = bestRow(line, (row, days) => {
			if (Math.sign(row.signedAmount) !== Math.sign(line.amount)) return false;
			const diff = Math.abs(row.signedAmount - line.amount);
			const tolerance = Math.max(1, Math.abs(line.amount) * 0.15);
			const sameItem =
				sameInstallment(line.installment, row.installment) ||
				(days <= 5 && nameSimilarity(line.description, row.name) >= 0.6);
			return diff > 0 && diff <= tolerance && sameItem;
		});
		if (hit) {
			usedRows.add(hit.row.id);
			matchedLines.add(line.index);
			amountMismatches.push({
				line,
				row: hit.row,
				dateDiffDays: hit.days,
				difference:
					Math.round((hit.row.signedAmount - line.amount) * 100) / 100,
			});
		}
	}

	return {
		matched,
		amountMismatches,
		missingInApp: pending.filter((l) => !matchedLines.has(l.index)),
		extraInApp: rows.filter((r) => !usedRows.has(r.id)),
		invoicePayments,
	};
}
