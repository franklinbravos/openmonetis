"use client";

import {
	RiBankLine,
	RiDeleteBinLine,
	RiKey2Line,
	RiLinkM,
	RiLoopRightLine,
	RiShieldCheckLine,
} from "@remixicon/react";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
	clearPluggyCredentialsAction,
	createPluggyConnectTokenAction,
	deletePluggyConnectionAction,
	registerPluggyItemAction,
	savePluggyCredentialsAction,
	syncPluggyConnectionAction,
	updatePluggyAccountAction,
} from "@/features/pluggy/actions";
import type { PluggyOverview } from "@/features/pluggy/queries";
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
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/shared/components/ui/select";
import { Switch } from "@/shared/components/ui/switch";

// O widget acessa `window`: carrega só no navegador.
const PluggyConnect = dynamic(
	() => import("react-pluggy-connect").then((mod) => mod.PluggyConnect),
	{ ssr: false },
);

const NO_LINK = "__none__";

const STATUS_LABEL: Record<
	string,
	{ label: string; tone: "success" | "secondary" | "destructive" }
> = {
	UPDATED: { label: "Atualizado", tone: "success" },
	UPDATING: { label: "Atualizando", tone: "secondary" },
	MERGING: { label: "Atualizando", tone: "secondary" },
	OUTDATED: { label: "Desatualizado", tone: "secondary" },
	LOGIN_ERROR: { label: "Login expirou", tone: "destructive" },
	WAITING_USER_INPUT: { label: "Aguardando você", tone: "destructive" },
	WAITING_USER_ACTION: { label: "Aguardando você", tone: "destructive" },
};

function defaultSyncFrom() {
	const date = new Date();
	date.setMonth(date.getMonth() - 1, 1);
	return date.toISOString().slice(0, 10);
}

const formatMoney = (value: number) =>
	value.toLocaleString("pt-BR", { style: "currency", currency: "BRL" });

export function PluggySettings({ overview }: { overview: PluggyOverview }) {
	const router = useRouter();
	const [isPending, startTransition] = useTransition();
	const { settings } = overview;

	const [clientId, setClientId] = useState(settings.clientId ?? "");
	const [clientSecret, setClientSecret] = useState("");
	const [syncFrom, setSyncFrom] = useState(defaultSyncFrom);
	const [includeSandbox, setIncludeSandbox] = useState(false);
	const [connectToken, setConnectToken] = useState<string | null>(null);
	const [updateItemId, setUpdateItemId] = useState<string | undefined>();
	const [busyId, setBusyId] = useState<string | null>(null);
	const [deleteId, setDeleteId] = useState<string | null>(null);

	const run = <T,>(
		label: string | null,
		fn: () => Promise<{
			success: boolean;
			message?: string;
			error?: string;
			data?: T;
		}>,
		onDone?: (data: T | undefined) => void,
	) =>
		startTransition(async () => {
			const result = await fn();
			setBusyId(null);
			if (!result.success) {
				toast.error(result.error ?? "Algo deu errado.");
				return;
			}
			if (label !== null) toast.success(label || result.message);
			onDone?.(result.data);
			router.refresh();
		});

	const handleSaveCredentials = () =>
		run(
			"",
			() =>
				savePluggyCredentialsAction({
					clientId,
					clientSecret: clientSecret || undefined,
				}),
			() => setClientSecret(""),
		);

	const openWidget = (itemId?: string) =>
		run(
			null,
			() => createPluggyConnectTokenAction({ itemId }),
			(data) => {
				if (!data) return;
				setUpdateItemId(itemId);
				setConnectToken(data.accessToken);
			},
		);

	const handleWidgetSuccess = (itemId: string) => {
		setConnectToken(null);
		const reconnect = Boolean(updateItemId);
		setUpdateItemId(undefined);
		toast.info("Banco conectado. Buscando contas e transações…");
		run("", () =>
			registerPluggyItemAction({
				itemId,
				syncFrom: reconnect ? null : syncFrom,
			}),
		);
	};

	return (
		<div className="space-y-8">
			{/* Credenciais */}
			<section className="space-y-4">
				<div className="flex items-start gap-3">
					<div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
						<RiKey2Line className="h-4 w-4" />
					</div>
					<div>
						<h3 className="font-semibold">Credenciais do Pluggy</h3>
						<p className="text-sm text-muted-foreground">
							Crie uma aplicação em{" "}
							<a
								href="https://dashboard.pluggy.ai"
								target="_blank"
								rel="noopener noreferrer"
								className="text-primary hover:underline"
							>
								dashboard.pluggy.ai
							</a>{" "}
							e cole o Client ID e o Client Secret. O segredo fica criptografado
							e nunca volta para o navegador.
						</p>
					</div>
				</div>

				<div className="grid gap-4 md:grid-cols-2">
					<div className="space-y-2">
						<Label htmlFor="pluggy-client-id">Client ID</Label>
						<Input
							id="pluggy-client-id"
							value={clientId}
							onChange={(event) => setClientId(event.target.value)}
							placeholder="00000000-0000-0000-0000-000000000000"
							autoComplete="off"
						/>
					</div>
					<div className="space-y-2">
						<Label htmlFor="pluggy-client-secret">Client Secret</Label>
						<Input
							id="pluggy-client-secret"
							type="password"
							value={clientSecret}
							onChange={(event) => setClientSecret(event.target.value)}
							placeholder={
								settings.hasClientSecret
									? "•••••••• (salvo — preencha só para trocar)"
									: "Cole o Client Secret"
							}
							autoComplete="new-password"
						/>
					</div>
				</div>

				<div className="flex flex-wrap items-center gap-2">
					<Button
						size="sm"
						onClick={handleSaveCredentials}
						disabled={isPending || !clientId.trim()}
					>
						Validar e salvar
					</Button>
					{settings.configured ? (
						<>
							<Badge variant="success" className="gap-1">
								<RiShieldCheckLine className="h-3 w-3" />
								Configurado
							</Badge>
							<Button
								size="sm"
								variant="ghost"
								className="text-muted-foreground"
								disabled={isPending}
								onClick={() => run("", () => clearPluggyCredentialsAction())}
							>
								Remover credenciais
							</Button>
						</>
					) : null}
				</div>
			</section>

			{/* Conexões */}
			<section className="space-y-4">
				<div className="flex flex-wrap items-end justify-between gap-3">
					<div className="flex items-start gap-3">
						<div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-md bg-muted text-muted-foreground">
							<RiBankLine className="h-4 w-4" />
						</div>
						<div>
							<h3 className="font-semibold">Bancos conectados</h3>
							<p className="text-sm text-muted-foreground">
								As transações chegam em{" "}
								<a href="/inbox" className="text-primary hover:underline">
									Pré-lançamentos
								</a>{" "}
								para você revisar.{" "}
								{overview.webhookEnabled
									? "Sincronizam sozinhas quando o banco atualiza."
									: "Neste endereço o Pluggy não consegue avisar o app (precisa de HTTPS público): use o botão Sincronizar."}
							</p>
						</div>
					</div>

					<div className="flex flex-wrap items-end gap-3">
						<div className="space-y-1">
							<Label htmlFor="pluggy-sync-from" className="text-xs">
								Importar a partir de
							</Label>
							<Input
								id="pluggy-sync-from"
								type="date"
								value={syncFrom}
								onChange={(event) => setSyncFrom(event.target.value)}
								className="h-9 w-40"
							/>
						</div>
						<label className="flex h-9 items-center gap-2 text-xs text-muted-foreground">
							<Switch
								checked={includeSandbox}
								onCheckedChange={setIncludeSandbox}
							/>
							Bancos de teste
						</label>
						<Button
							size="sm"
							onClick={() => openWidget()}
							disabled={isPending || !settings.configured}
						>
							<RiLinkM className="mr-1 h-4 w-4" />
							Conectar banco
						</Button>
					</div>
				</div>

				{overview.connections.length === 0 ? (
					<p className="rounded-md border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">
						{settings.configured
							? "Nenhum banco conectado ainda."
							: "Salve as credenciais para conectar um banco."}
					</p>
				) : (
					<div className="space-y-4">
						{overview.connections.map((connection) => {
							const status = STATUS_LABEL[connection.status] ?? {
								label: connection.status,
								tone: "secondary" as const,
							};
							const needsReconnect = [
								"LOGIN_ERROR",
								"WAITING_USER_INPUT",
								"WAITING_USER_ACTION",
								"OUTDATED",
							].includes(connection.status);
							return (
								<div key={connection.id} className="rounded-lg border">
									<div className="flex flex-wrap items-center justify-between gap-3 border-b p-3">
										<div className="flex min-w-0 items-center gap-3">
											{connection.bankLogo ? (
												<img
													src={connection.bankLogo}
													alt=""
													className="h-8 w-8 rounded-md object-contain"
												/>
											) : (
												<RiBankLine className="h-8 w-8 text-muted-foreground" />
											)}
											<div className="min-w-0">
												<div className="flex items-center gap-2">
													<span className="font-medium">
														{connection.bankName}
													</span>
													<Badge variant={status.tone} className="text-[10px]">
														{status.label}
													</Badge>
												</div>
												<p className="text-xs text-muted-foreground">
													{connection.syncedAt
														? `Sincronizado ${formatDistanceToNow(new Date(connection.syncedAt), { addSuffix: true, locale: ptBR })}`
														: "Ainda não sincronizado"}
													{connection.lastError ? (
														<span className="text-destructive">
															{" "}
															· {connection.lastError}
														</span>
													) : null}
												</p>
											</div>
										</div>
										<div className="flex items-center gap-1">
											{needsReconnect ? (
												<Button
													size="sm"
													variant="outline"
													disabled={isPending}
													onClick={() => openWidget(connection.itemId)}
												>
													Reconectar
												</Button>
											) : null}
											<Button
												size="sm"
												variant="outline"
												disabled={isPending}
												onClick={() => {
													setBusyId(connection.id);
													run("", () =>
														syncPluggyConnectionAction({
															connectionId: connection.id,
														}),
													);
												}}
											>
												<RiLoopRightLine
													className={`mr-1 h-4 w-4 ${busyId === connection.id ? "animate-spin" : ""}`}
												/>
												Sincronizar
											</Button>
											<Button
												size="icon"
												variant="ghost"
												className="h-8 w-8 text-muted-foreground hover:text-destructive"
												aria-label={`Remover ${connection.bankName}`}
												onClick={() => setDeleteId(connection.id)}
											>
												<RiDeleteBinLine className="h-4 w-4" />
											</Button>
										</div>
									</div>

									<div className="divide-y">
										{connection.accounts.map((account) => {
											const isCard = account.subtype === "CREDIT_CARD";
											const options = isCard
												? overview.cardOptions
												: overview.accountOptions;
											const linked =
												(isCard ? account.cardId : account.accountId) ??
												NO_LINK;
											return (
												<div
													key={account.id}
													className="flex flex-wrap items-center justify-between gap-3 p-3"
												>
													<div className="min-w-0">
														<p className="text-sm font-medium">
															{account.name}
														</p>
														<p className="text-xs text-muted-foreground">
															{isCard ? "Cartão de crédito" : "Conta"}
															{account.number ? ` · ${account.number}` : ""}
															{account.balance != null
																? ` · ${isCard ? "Fatura" : "Saldo"} ${formatMoney(account.balance)}`
																: ""}
														</p>
													</div>
													<div className="flex items-center gap-3">
														<Select
															value={linked}
															disabled={isPending}
															onValueChange={(value) =>
																run("Vínculo atualizado.", () =>
																	updatePluggyAccountAction({
																		id: account.id,
																		...(isCard
																			? {
																					cardId:
																						value === NO_LINK ? null : value,
																					accountId: null,
																				}
																			: {
																					accountId:
																						value === NO_LINK ? null : value,
																					cardId: null,
																				}),
																	}),
																)
															}
														>
															<SelectTrigger className="h-8 w-52 text-xs">
																<SelectValue />
															</SelectTrigger>
															<SelectContent>
																<SelectItem value={NO_LINK}>
																	{isCard
																		? "Sem cartão vinculado"
																		: "Sem conta vinculada"}
																</SelectItem>
																{options.map((option) => (
																	<SelectItem
																		key={option.value}
																		value={option.value}
																	>
																		{option.label}
																	</SelectItem>
																))}
															</SelectContent>
														</Select>
														<label className="flex items-center gap-2 text-xs text-muted-foreground">
															<Switch
																checked={account.syncEnabled}
																disabled={isPending}
																onCheckedChange={(checked) =>
																	run(null, () =>
																		updatePluggyAccountAction({
																			id: account.id,
																			syncEnabled: checked,
																		}),
																	)
																}
															/>
															Importar
														</label>
													</div>
												</div>
											);
										})}
									</div>
								</div>
							);
						})}
					</div>
				)}
			</section>

			{connectToken ? (
				<PluggyConnect
					connectToken={connectToken}
					includeSandbox={includeSandbox}
					updateItem={updateItemId}
					language="pt"
					onSuccess={({ item }) => handleWidgetSuccess(item.id)}
					onError={(error) => {
						toast.error(error.message || "Não foi possível conectar.");
					}}
					onClose={() => {
						setConnectToken(null);
						setUpdateItemId(undefined);
					}}
				/>
			) : null}

			<AlertDialog
				open={Boolean(deleteId)}
				onOpenChange={(open) => !open && setDeleteId(null)}
			>
				<AlertDialogContent>
					<AlertDialogHeader>
						<AlertDialogTitle>Remover conexão?</AlertDialogTitle>
						<AlertDialogDescription>
							O banco é desconectado no Pluggy e para de sincronizar. Os
							pré-lançamentos e lançamentos já criados são mantidos.
						</AlertDialogDescription>
					</AlertDialogHeader>
					<AlertDialogFooter>
						<AlertDialogCancel>Cancelar</AlertDialogCancel>
						<AlertDialogAction
							className="bg-destructive text-white hover:bg-destructive/90"
							onClick={() => {
								const id = deleteId;
								setDeleteId(null);
								if (id)
									run("", () =>
										deletePluggyConnectionAction({ connectionId: id }),
									);
							}}
						>
							Remover
						</AlertDialogAction>
					</AlertDialogFooter>
				</AlertDialogContent>
			</AlertDialog>
		</div>
	);
}
