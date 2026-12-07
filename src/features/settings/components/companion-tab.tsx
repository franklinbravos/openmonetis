"use client";

import {
	RiDownload2Line,
	RiExternalLinkLine,
	RiInboxLine,
	RiNotification3Line,
	RiQrCodeLine,
	RiShieldCheckLine,
} from "@remixicon/react";
import Link from "next/link";
import { type ReactNode, useEffect, useState } from "react";
import { Button } from "@/shared/components/ui/button";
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

interface CompanionTabProps {
	tokens: ApiToken[];
}

const appReadmeUrl =
	"https://github.com/franklinbravos/openmonetis/tree/main/android#readme";

const steps: {
	icon: typeof RiDownload2Line;
	title: string;
	description: ReactNode;
}[] = [
	{
		icon: RiDownload2Line,
		title: "Instale o app",
		description: (
			<>
				Instale o APK do app{" "}
				<strong className="font-medium">OpenMonetis</strong> para Android 12+
				(veja{" "}
				<a
					href={appReadmeUrl}
					target="_blank"
					rel="noopener noreferrer"
					className="inline-flex items-center gap-0.5 text-primary hover:underline"
				>
					como compilar
					<RiExternalLinkLine className="h-3 w-3" />
				</a>
				). Ele abre o OpenMonetis completo e captura as notificações — um app
				só.
			</>
		),
	},
	{
		icon: RiQrCodeLine,
		title: "Entre na sua conta",
		description: (
			<>
				Informe a <strong className="font-medium">URL pública</strong> do seu
				OpenMonetis e entre com e-mail ou Google. O token do aparelho é criado
				sozinho e aparece abaixo como{" "}
				<strong className="font-medium">App Android</strong>.
			</>
		),
	},
	{
		icon: RiNotification3Line,
		title: "Ative a captura",
		description: (
			<>
				Aceite o convite do app (ou toque em{" "}
				<strong className="font-medium">Abrir captura</strong> aqui no app) e
				libere o acesso a notificações do Android.
			</>
		),
	},
	{
		icon: RiShieldCheckLine,
		title: "Selecione os bancos",
		description: (
			<>
				Em <strong className="font-medium">Apps monitorados</strong>, marque os
				bancos que você usa. As notificações viram pré-lançamentos na{" "}
				<Link href="/inbox" className="text-primary hover:underline">
					Caixa de entrada
				</Link>{" "}
				para você revisar e aprovar.
			</>
		),
	},
];

/** Botão que só aparece dentro do app Android (ponte `window.OpenMonetisAndroid`). */
function OpenCaptureButton() {
	const [available, setAvailable] = useState(false);

	useEffect(() => {
		setAvailable(Boolean(window.OpenMonetisAndroid?.openCaptureSettings));
	}, []);

	if (!available) return null;

	return (
		<Button
			type="button"
			variant="outline"
			onClick={() => window.OpenMonetisAndroid?.openCaptureSettings?.()}
		>
			<RiNotification3Line className="h-4 w-4" />
			Abrir captura de notificações
		</Button>
	);
}

export function CompanionTab({ tokens }: CompanionTabProps) {
	return (
		<div className="space-y-6">
			<OpenCaptureButton />

			{/* Steps */}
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
							<p className="text-xs leading-relaxed text-muted-foreground">
								{step.description}
							</p>
						</div>
					</div>
				))}
			</div>

			<p className="flex items-start gap-2 rounded-md border border-dashed px-3 py-2 text-xs text-muted-foreground">
				<RiInboxLine className="mt-0.5 h-4 w-4 shrink-0" />
				<span>
					O celular precisa alcançar seu servidor pela internet.{" "}
					<code className="rounded bg-muted px-1 py-0.5">localhost</code> não
					funciona — use o domínio público onde o OpenMonetis está hospedado. O
					antigo app Companion continua funcionando com um token criado em{" "}
					<strong className="font-medium">Novo Token</strong>.
				</span>
			</p>

			{/* Devices */}
			<ApiTokensForm tokens={tokens} />
		</div>
	);
}
