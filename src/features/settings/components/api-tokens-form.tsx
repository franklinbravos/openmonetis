"use client";

import {
	RiAddFill,
	RiAlertLine,
	RiCheckLine,
	RiDeleteBinLine,
	RiFileCopyLine,
	RiRobot2Line,
	RiSmartphoneLine,
} from "@remixicon/react";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";
import { useState } from "react";
import {
	createApiTokenClient,
	revokeApiTokenClient,
} from "@/features/settings/lib/settings-api-client";
import {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
} from "@/shared/components/ui/alert-dialog";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
	DialogTrigger,
} from "@/shared/components/ui/dialog";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import { formatDateTime } from "@/shared/utils/date";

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

type TokenVariant = "device" | "mcp";

interface ApiTokensFormProps {
	tokens: ApiToken[];
	/** `mcp` cria tokens de acesso completo para o Claude (servidor MCP). */
	variant?: TokenVariant;
	/** URL do endpoint MCP, exibida junto do token recém-criado. */
	mcpEndpoint?: string;
}

const VARIANT_COPY: Record<
	TokenVariant,
	{
		title: string;
		description: string;
		dialogDescription: string;
		nameLabel: string;
		namePlaceholder: string;
		createdDescription: string;
		usageHint: string;
		empty: string;
		revokeDescription: string;
	}
> = {
	device: {
		title: "Dispositivos conectados",
		description:
			"Gerencie os dispositivos que podem enviar notificações para o OpenMonetis.",
		dialogDescription:
			"Crie um token para conectar o OpenMonetis Companion no seu dispositivo Android.",
		nameLabel: "Nome do dispositivo",
		namePlaceholder: "Ex: Meu Celular, Galaxy S24...",
		createdDescription:
			"Copie o token abaixo e cole no app OpenMonetis Companion.",
		usageHint: "Use-o para configurar o app Android",
		empty: "Nenhum dispositivo conectado. Crie um token para começar.",
		revokeDescription:
			"O dispositivo associado a este token será desconectado e não poderá mais enviar notificações. Esta ação não pode ser desfeita.",
	},
	mcp: {
		title: "Conexões com o Claude",
		description:
			"Tokens com acesso completo de leitura e escrita aos seus dados financeiros.",
		dialogDescription:
			"Crie um token para conectar o Claude (Desktop, Code ou claude.ai) ao OpenMonetis via MCP.",
		nameLabel: "Nome da conexão",
		namePlaceholder: "Ex: Claude Desktop, claude.ai...",
		createdDescription:
			"Copie o token e a URL abaixo para configurar o conector no Claude.",
		usageHint: "Quem tiver o token pode ler e alterar seus dados",
		empty: "Nenhuma conexão com o Claude. Crie um token para começar.",
		revokeDescription:
			"O Claude perderá o acesso ao OpenMonetis por esta conexão. Esta ação não pode ser desfeita.",
	},
};

export function ApiTokensForm({
	tokens,
	variant = "device",
	mcpEndpoint,
}: ApiTokensFormProps) {
	const copy = VARIANT_COPY[variant];
	const TokenIcon = variant === "mcp" ? RiRobot2Line : RiSmartphoneLine;
	const [isCreateOpen, setIsCreateOpen] = useState(false);
	const [tokenName, setTokenName] = useState("");
	const [isCreating, setIsCreating] = useState(false);
	const [newToken, setNewToken] = useState<string | null>(null);
	const [copied, setCopied] = useState<string | null>(null);
	const [revokeId, setRevokeId] = useState<string | null>(null);
	const [isRevoking, setIsRevoking] = useState(false);
	const [error, setError] = useState<string | null>(null);

	const activeTokens = tokens.filter((t) => !t.revokedAt);

	const handleCreate = async () => {
		if (!tokenName.trim()) return;

		setIsCreating(true);
		setError(null);

		try {
			const result = await createApiTokenClient({
				name: tokenName.trim(),
				kind: variant,
			});

			if (result.success && result.data?.token) {
				setNewToken(result.data.token);
				setTokenName("");
			} else {
				setError(!result.success ? result.error : "Erro ao criar token");
			}
		} catch {
			setError("Erro ao criar token");
		} finally {
			setIsCreating(false);
		}
	};

	const handleCopy = async (value: string) => {
		try {
			await navigator.clipboard.writeText(value);
		} catch {
			// Fallback for browsers that don't support clipboard API
			const textArea = document.createElement("textarea");
			textArea.value = value;
			document.body.appendChild(textArea);
			textArea.select();
			document.execCommand("copy");
			document.body.removeChild(textArea);
		}
		setCopied(value);
		setTimeout(() => setCopied(null), 2000);
	};

	const copyField = (label: string, value: string) => (
		<div className="space-y-2">
			<Label>{label}</Label>
			<div className="relative">
				<Input value={value} readOnly className="pr-10 font-mono text-sm" />
				<Button
					type="button"
					variant="ghost"
					size="icon"
					className="absolute right-0 top-0 h-full px-3"
					onClick={() => handleCopy(value)}
					aria-label={`Copiar ${label.toLowerCase()}`}
				>
					{copied === value ? (
						<RiCheckLine className="h-4 w-4 text-success" />
					) : (
						<RiFileCopyLine className="h-4 w-4" />
					)}
				</Button>
			</div>
		</div>
	);

	const handleRevoke = async () => {
		if (!revokeId) return;

		setIsRevoking(true);

		try {
			const result = await revokeApiTokenClient({ tokenId: revokeId });

			if (!result.success) {
				setError(result.error || "Erro ao revogar token");
			}
		} catch {
			setError("Erro ao revogar token");
		} finally {
			setIsRevoking(false);
			setRevokeId(null);
		}
	};

	const handleCloseCreate = () => {
		setIsCreateOpen(false);
		setNewToken(null);
		setTokenName("");
		setError(null);
	};

	return (
		<div className="space-y-4">
			<div className="flex items-center justify-between">
				<div>
					<h3 className="font-semibold">{copy.title}</h3>
					<p className="text-sm text-muted-foreground">{copy.description}</p>
				</div>
				<Dialog
					open={isCreateOpen}
					onOpenChange={(open) => {
						if (!open) handleCloseCreate();
						else setIsCreateOpen(true);
					}}
				>
					<DialogTrigger asChild>
						<Button size="sm">
							<RiAddFill className="h-4 w-4 mr-1" />
							Novo Token
						</Button>
					</DialogTrigger>
					<DialogContent>
						{!newToken ? (
							<>
								<DialogHeader>
									<DialogTitle>Criar Token de API</DialogTitle>
									<DialogDescription>
										{copy.dialogDescription}
									</DialogDescription>
								</DialogHeader>
								<div className="space-y-4 py-4">
									<div className="space-y-2">
										<Label htmlFor={`tokenName-${variant}`}>
											{copy.nameLabel}
										</Label>
										<Input
											id={`tokenName-${variant}`}
											placeholder={copy.namePlaceholder}
											value={tokenName}
											onChange={(e) => setTokenName(e.target.value)}
											onKeyDown={(e) => {
												if (e.key === "Enter") handleCreate();
											}}
										/>
									</div>
									{error && (
										<div className="flex items-center gap-2 text-sm text-destructive">
											<RiAlertLine className="h-4 w-4" />
											{error}
										</div>
									)}
								</div>
								<DialogFooter>
									<Button variant="outline" onClick={handleCloseCreate}>
										Cancelar
									</Button>
									<Button
										onClick={handleCreate}
										disabled={isCreating || !tokenName.trim()}
									>
										{isCreating ? "Criando..." : "Criar Token"}
									</Button>
								</DialogFooter>
							</>
						) : (
							<>
								<DialogHeader>
									<DialogTitle>Token Criado</DialogTitle>
									<DialogDescription>
										{copy.createdDescription} Este token
										<strong> não será exibido novamente</strong>.
									</DialogDescription>
								</DialogHeader>
								<div className="space-y-4 py-4">
									{copyField("Seu token de API", newToken)}
									{variant === "mcp" && mcpEndpoint ? (
										<>
											{copyField("URL do servidor MCP", mcpEndpoint)}
											{copyField(
												"URL com token (conector do claude.ai)",
												`${mcpEndpoint}/${newToken}`,
											)}
										</>
									) : null}
									<div className="rounded-md bg-warning/10 p-3 text-sm text-warning">
										<p className="font-medium">Importante:</p>
										<ul className="list-disc list-inside mt-1 space-y-1">
											<li>Guarde este token em local seguro</li>
											<li>Ele não será exibido novamente</li>
											<li>{copy.usageHint}</li>
										</ul>
									</div>
								</div>
								<DialogFooter>
									<Button onClick={handleCloseCreate}>Fechar</Button>
								</DialogFooter>
							</>
						)}
					</DialogContent>
				</Dialog>
			</div>

			{activeTokens.length === 0 ? (
				<div className="flex items-center gap-3 py-4 text-muted-foreground">
					<TokenIcon className="h-5 w-5" />
					<p className="text-sm">{copy.empty}</p>
				</div>
			) : (
				<div className="divide-y py-2">
					{activeTokens.map((token) => (
						<div
							key={token.id}
							className="flex items-center justify-between py-3 first:pt-0 last:pb-0"
						>
							<div className="flex items-center gap-3">
								<div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-muted">
									<TokenIcon className="h-4 w-4" />
								</div>
								<div>
									<div className="flex items-center gap-2">
										<span className="text-sm font-medium">{token.name}</span>
										<Badge variant="outline" className="text-xs font-mono">
											{token.tokenPrefix}...
										</Badge>
									</div>
									<p className="text-xs text-muted-foreground py-1">
										{token.lastUsedAt ? (
											<>
												Usado{" "}
												{formatDistanceToNow(token.lastUsedAt, {
													addSuffix: true,
													locale: ptBR,
												})}
											</>
										) : (
											"Nunca usado"
										)}
										{" · "}
										Criado em{" "}
										{formatDateTime(token.createdAt, {
											day: "2-digit",
											month: "2-digit",
											year: "numeric",
										}) ?? "—"}
									</p>
								</div>
							</div>
							<Button
								variant="ghost"
								size="icon"
								className="h-8 w-8 text-muted-foreground hover:text-destructive hover:bg-destructive/10"
								onClick={() => setRevokeId(token.id)}
							>
								<RiDeleteBinLine className="h-4 w-4" />
							</Button>
						</div>
					))}
				</div>
			)}

			{/* Revoke Confirmation Dialog */}
			<AlertDialog
				open={!!revokeId}
				onOpenChange={(open) => !open && setRevokeId(null)}
			>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>Revogar token?</AlertDialogTitle>
						<AlertDialogDescription>
							{copy.revokeDescription}
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel disabled={isRevoking}>
							Cancelar
						</AlertDialogCancel>
						<AlertDialogAction
							onClick={handleRevoke}
							disabled={isRevoking}
							className="bg-destructive text-white hover:bg-destructive/90"
						>
							{isRevoking ? "Revogando..." : "Revogar"}
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</div>
	);
}
