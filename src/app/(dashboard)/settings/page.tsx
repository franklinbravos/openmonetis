import {
	RiAndroidLine,
	RiArrowRightSLine,
	RiRobot2Line,
} from "@remixicon/react";
import { connection } from "next/server";
import { PluggySettings } from "@/features/pluggy/components/pluggy-settings";
import { fetchPluggyOverview } from "@/features/pluggy/queries";
import { AiProvidersTab } from "@/features/settings/components/ai-providers-tab";
import { CompanionTab } from "@/features/settings/components/companion-tab";
import { DeleteAccountForm } from "@/features/settings/components/delete-account-form";
import { McpTab } from "@/features/settings/components/mcp-tab";
import { PreferencesForm } from "@/features/settings/components/preferences-form";
import { fetchSettingsPageData } from "@/features/settings/queries";
import { Card } from "@/shared/components/ui/card";
import { Separator } from "@/shared/components/ui/separator";
import {
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "@/shared/components/ui/tabs";
import { getAppUrl } from "@/shared/lib/app-url";
import { MCP_TOKEN_PREFIX } from "@/shared/lib/auth/api-token";
import { getUser } from "@/shared/lib/auth/server";

type PageSearchParams = Promise<Record<string, string | string[] | undefined>>;

type PageProps = {
	searchParams?: PageSearchParams;
};

const getSingleParam = (
	params: Record<string, string | string[] | undefined> | undefined,
	key: string,
) => {
	const value = params?.[key];
	if (!value) return null;
	return Array.isArray(value) ? (value[0] ?? null) : value;
};

export default async function Page({ searchParams }: PageProps) {
	await connection();
	const resolvedSearchParams = searchParams ? await searchParams : undefined;
	const abaParam = getSingleParam(resolvedSearchParams, "aba");
	const defaultTab =
		abaParam === "ia" || abaParam === "claude" || abaParam === "open-finance"
			? abaParam
			: "preferencias";
	const user = await getUser();

	const [
		{ userPreferences, userApiTokens, aiProviderSettings },
		pluggyOverview,
	] = await Promise.all([
		fetchSettingsPageData(user.id),
		fetchPluggyOverview(user.id),
	]);
	const mcpTokens = userApiTokens.filter((token) =>
		token.tokenPrefix.startsWith(MCP_TOKEN_PREFIX),
	);
	const deviceTokens = userApiTokens.filter(
		(token) => !token.tokenPrefix.startsWith(MCP_TOKEN_PREFIX),
	);

	return (
		<main className="flex flex-col gap-6">
			<div className="w-full">
				<Tabs defaultValue={defaultTab} className="w-full">
					{/* No mobile: rolagem horizontal + seta indicando mais opções à direita */}
					<div className="relative -mx-6 px-6 md:mx-0 md:px-0">
						<div className="overflow-x-auto overflow-y-hidden scroll-smooth md:overflow-visible [-webkit-overflow-scrolling:touch] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
							<TabsList className="inline-flex w-max flex-nowrap md:w-full">
								<TabsTrigger value="preferencias">Preferências</TabsTrigger>
								<TabsTrigger value="ia">Inteligência artificial</TabsTrigger>
								<TabsTrigger value="companion">Companion</TabsTrigger>
								<TabsTrigger value="claude">Claude (MCP)</TabsTrigger>
								<TabsTrigger value="open-finance">Open Finance</TabsTrigger>
								<TabsTrigger value="deletar" className="text-destructive">
									Ações perigosas
								</TabsTrigger>
							</TabsList>
						</div>
						<div
							className="pointer-events-none absolute right-0 top-0 hidden h-9 w-10 items-center justify-end bg-linear-to-l from-background to-transparent md:hidden"
							aria-hidden
						>
							<RiArrowRightSLine className="size-5 shrink-0 text-muted-foreground" />
						</div>
					</div>

					<TabsContent value="preferencias" className="mt-4">
						<Card className="p-6">
							<div className="space-y-4">
								<div>
									<h2 className="text-xl font-semibold mb-1">Preferências</h2>
									<p className="text-sm text-muted-foreground">
										Personalize sua experiência no OpenMonetis ajustando as
										configurações de acordo com suas necessidades.
									</p>
								</div>
								<Separator />
								<PreferencesForm
									statementNoteAsColumn={
										userPreferences?.statementNoteAsColumn ?? false
									}
									transactionsColumnOrder={
										userPreferences?.transactionsColumnOrder ?? null
									}
									attachmentMaxSizeMb={
										userPreferences?.attachmentMaxSizeMb ?? 50
									}
									showTransactionSummary={
										userPreferences?.showTransactionSummary ?? true
									}
									groupTransactionsByDate={
										userPreferences?.groupTransactionsByDate ?? true
									}
									hideAnticipatedInstallments={
										userPreferences?.hideAnticipatedInstallments ?? false
									}
								/>
							</div>
						</Card>
					</TabsContent>

					<TabsContent value="ia" className="mt-4">
						<Card className="p-6">
							<div className="space-y-4">
								<div>
									<h2 className="text-xl font-semibold mb-1">
										Inteligência artificial
									</h2>
									<p className="text-sm text-muted-foreground">
										Configure chaves de API, URLs e modelos padrão usados em
										Insights, importação e demais recursos de IA. As chaves
										ficam criptografadas no banco.
									</p>
								</div>
								<Separator />
								<AiProvidersTab settings={aiProviderSettings} />
							</div>
						</Card>
					</TabsContent>

					<TabsContent value="companion" className="mt-4">
						<Card className="p-6">
							<div className="space-y-4">
								<div>
									<div className="flex items-center gap-2 mb-1">
										<h2 className="text-xl font-semibold">
											OpenMonetis Companion
										</h2>
										<span className="inline-flex items-center gap-1 rounded-full bg-success/10 px-2 py-0.5 text-xs font-medium text-success dark:bg-success/10">
											<RiAndroidLine className="h-3 w-3" />
											Android
										</span>
									</div>
									<p className="text-sm text-muted-foreground">
										Capture notificações de transações dos seus apps de banco
										(Nubank, Itaú, Bradesco, Inter, C6 e outros) e envie para
										sua caixa de entrada.
									</p>
								</div>
								<Separator />
								<CompanionTab tokens={deviceTokens} />
							</div>
						</Card>
					</TabsContent>

					<TabsContent value="claude" className="mt-4">
						<Card className="p-6">
							<div className="space-y-4">
								<div>
									<div className="mb-1 flex items-center gap-2">
										<h2 className="text-xl font-semibold">Claude (MCP)</h2>
										<span className="inline-flex items-center gap-1 rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">
											<RiRobot2Line className="h-3 w-3" />
											MCP
										</span>
									</div>
									<p className="text-sm text-muted-foreground">
										Conecte o Claude ao OpenMonetis para consultar e atualizar
										suas finanças conversando: resumos, lançamentos, faturas,
										orçamentos e muito mais.
									</p>
								</div>
								<Separator />
								<McpTab
									tokens={mcpTokens}
									mcpEndpoint={getAppUrl("/api/mcp")}
								/>
							</div>
						</Card>
					</TabsContent>

					<TabsContent value="open-finance" className="mt-4">
						<Card className="p-6">
							<div className="space-y-4">
								<div>
									<h2 className="text-xl font-semibold mb-1">
										Open Finance (Pluggy)
									</h2>
									<p className="text-sm text-muted-foreground">
										Conecte seus bancos pelo Pluggy para trazer contas, cartões
										e transações direto da instituição, sem baixar extrato.
									</p>
								</div>
								<Separator />
								<PluggySettings overview={pluggyOverview} />
							</div>
						</Card>
					</TabsContent>

					<TabsContent value="deletar" className="mt-4">
						<Card className="p-6">
							<div className="space-y-4">
								<div>
									<h2 className="text-xl font-semibold mb-1">
										Ações perigosas
									</h2>
									<p className="text-sm text-muted-foreground">
										Você pode zerar os dados do OpenMonetis e manter seu acesso,
										ou excluir sua conta inteira de forma irreversível.
									</p>
								</div>
								<DeleteAccountForm />
							</div>
						</Card>
					</TabsContent>
				</Tabs>
			</div>
		</main>
	);
}
