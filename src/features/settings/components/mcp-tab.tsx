"use client";

import {
	RiChat3Line,
	RiKey2Line,
	RiLinksLine,
	RiShieldKeyholeLine,
} from "@remixicon/react";
import type { ReactNode } from "react";
import { ApiTokensForm } from "./api-tokens-form";

interface ApiToken {
	id: string;
	name: string;
	tokenPrefix: string;
	lastUsedAt: Date | null;
	lastUsedIp: string | null;
	createdAt: Date;
	expiresAt: Date | null;
	revokedAt: Date | null;
}

interface McpTabProps {
	tokens: ApiToken[];
	mcpEndpoint: string;
}

const capabilities = [
	"Resumo do mês, histórico e orçamentos",
	"Criar, editar, pagar e excluir lançamentos",
	"Contas, cartões, faturas e transferências",
	"Categorias, pessoas, anotações e pré-lançamentos",
];

export function McpTab({ tokens, mcpEndpoint }: McpTabProps) {
	const steps: { icon: typeof RiKey2Line; title: string; body: ReactNode }[] = [
		{
			icon: RiKey2Line,
			title: "Crie o token",
			body: (
				<>
					Clique em <strong className="font-medium">Novo Token</strong>. Ele
					começa com <code className="rounded bg-muted px-1">opm_mcp_</code> e{" "}
					<strong className="font-medium">só aparece uma vez</strong>.
				</>
			),
		},
		{
			icon: RiLinksLine,
			title: "claude.ai / Claude Desktop",
			body: (
				<>
					Em <strong className="font-medium">Configurações → Conectores</strong>
					, adicione um conector personalizado com a{" "}
					<strong className="font-medium">URL com token</strong>.
				</>
			),
		},
		{
			icon: RiChat3Line,
			title: "Claude Code",
			body: (
				<code className="break-all rounded bg-muted px-1 py-0.5">
					claude mcp add --transport http openmonetis {mcpEndpoint} --header
					"Authorization: Bearer opm_mcp_..."
				</code>
			),
		},
		{
			icon: RiShieldKeyholeLine,
			title: "Converse",
			body: (
				<>
					Peça, por exemplo: “quanto gastei com mercado este mês?” ou “lança R$
					45 de farmácia no Nubank”.
				</>
			),
		},
	];

	return (
		<div className="space-y-6">
			<div className="grid grid-cols-1 gap-4 sm:grid-cols-2 xl:grid-cols-4">
				{steps.map((step, index) => (
					<div
						key={step.title}
						className="flex items-start gap-3 rounded-lg border bg-muted/30 p-3"
					>
						<div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
							<step.icon className="h-4 w-4" />
						</div>
						<div className="min-w-0 space-y-1">
							<p className="text-sm font-medium leading-tight">
								{index + 1}. {step.title}
							</p>
							<div className="text-xs leading-relaxed text-muted-foreground">
								{step.body}
							</div>
						</div>
					</div>
				))}
			</div>

			<div className="rounded-md border border-dashed px-3 py-2 text-xs text-muted-foreground">
				<p className="mb-1 font-medium text-foreground">O Claude poderá:</p>
				<ul className="list-inside list-disc space-y-0.5">
					{capabilities.map((item) => (
						<li key={item}>{item}</li>
					))}
				</ul>
				<p className="mt-2">
					Endpoint: <code className="rounded bg-muted px-1">{mcpEndpoint}</code>
					. Para o claude.ai, o servidor precisa estar acessível pela internet
					(HTTPS). Trate a URL com token como uma senha e revogue o token se ela
					vazar.
				</p>
			</div>

			<ApiTokensForm tokens={tokens} variant="mcp" mcpEndpoint={mcpEndpoint} />
		</div>
	);
}
