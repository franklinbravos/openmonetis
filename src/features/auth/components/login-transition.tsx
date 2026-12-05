"use client";

import { RiCheckLine, RiLoader4Line } from "@remixicon/react";
import { useEffect, useState } from "react";
import { LogoIcon } from "@/shared/components/brand/logo-icon";
import {
	DashboardGridSkeleton,
	DashboardMetricsCardsSkeleton,
} from "@/shared/components/skeletons";
import { cn } from "@/shared/utils/ui";

type NamedOption = { label: string };
type DialogOptions = {
	accountOptions?: NamedOption[];
	cardOptions?: NamedOption[];
};

type StepStatus = "done" | "active" | "pending";

const NAME_STAGGER_MS = 220;
const MIN_STEP_MS = 650;
const MANUAL_LINK_AFTER_MS = 10_000;

/**
 * Tela de entrada exibida entre o login confirmado e a chegada do painel.
 *
 * Em rede lenta o painel leva segundos para responder (a parte logada é
 * renderizada no servidor). Em vez de deixar o formulário parado, mostramos o
 * que está acontecendo — com os nomes reais das contas e cartões, buscados
 * com a sessão recém-criada — e já desenhamos o esqueleto do painel, para a
 * troca de tela ser contínua.
 */
export function LoginTransition() {
	const [options, setOptions] = useState<DialogOptions | null>(null);
	const [optionsFailed, setOptionsFailed] = useState(false);
	const [shownAccounts, setShownAccounts] = useState(0);
	const [shownCards, setShownCards] = useState(0);
	const [stage, setStage] = useState(1); // 0 login · 1 contas · 2 cartões · 3 painel
	const [showManualLink, setShowManualLink] = useState(false);

	useEffect(() => {
		const controller = new AbortController();
		fetch("/api/transactions/dialog-options", {
			credentials: "include",
			signal: controller.signal,
		})
			.then((response) => (response.ok ? response.json() : null))
			.then((data: DialogOptions | null) => {
				if (data) setOptions(data);
				else setOptionsFailed(true);
			})
			.catch(() => {
				if (!controller.signal.aborted) setOptionsFailed(true);
			});
		const manual = window.setTimeout(
			() => setShowManualLink(true),
			MANUAL_LINK_AFTER_MS,
		);
		return () => {
			controller.abort();
			window.clearTimeout(manual);
		};
	}, []);

	const accounts = options?.accountOptions ?? [];
	const cards = options?.cardOptions ?? [];
	const dataReady = Boolean(options) || optionsFailed;

	// Revela os nomes um a um e avança as etapas; sem dados, avança no tempo.
	useEffect(() => {
		if (stage === 1) {
			if (!dataReady) return;
			if (shownAccounts < accounts.length) {
				const timer = window.setTimeout(
					() => setShownAccounts((count) => count + 1),
					NAME_STAGGER_MS,
				);
				return () => window.clearTimeout(timer);
			}
			const timer = window.setTimeout(() => setStage(2), MIN_STEP_MS);
			return () => window.clearTimeout(timer);
		}
		if (stage === 2) {
			if (shownCards < cards.length) {
				const timer = window.setTimeout(
					() => setShownCards((count) => count + 1),
					NAME_STAGGER_MS,
				);
				return () => window.clearTimeout(timer);
			}
			const timer = window.setTimeout(() => setStage(3), MIN_STEP_MS);
			return () => window.clearTimeout(timer);
		}
	}, [
		stage,
		dataReady,
		shownAccounts,
		shownCards,
		accounts.length,
		cards.length,
	]);

	const statusOf = (index: number): StepStatus =>
		index < stage ? "done" : index === stage ? "active" : "pending";

	const steps: { label: string; names?: string[] }[] = [
		{ label: "Login confirmado" },
		{
			label: "Verificando suas contas",
			names: accounts.slice(0, shownAccounts).map((option) => option.label),
		},
		{
			label: "Conferindo cartões e faturas",
			names: cards.slice(0, shownCards).map((option) => option.label),
		},
		{ label: "Montando seu painel" },
	];

	return (
		<div
			className="fixed inset-0 z-50 flex flex-col overflow-hidden bg-background"
			aria-busy="true"
		>
			<div className="mx-auto flex w-full max-w-md flex-col items-center px-6 pt-14 pb-8 text-center motion-safe:animate-in motion-safe:fade-in motion-safe:duration-500">
				<div className="relative mb-6 flex size-20 items-center justify-center">
					<span
						className="absolute inset-0 rounded-full border-2 border-primary/15 border-t-primary motion-safe:animate-spin"
						style={{ animationDuration: "1.4s" }}
						aria-hidden
					/>
					<LogoIcon className="size-11 text-primary motion-safe:animate-pulse" />
				</div>
				<h1 className="text-xl font-semibold">Entrando no OpenMonetis</h1>
				<p className="mt-1 text-sm text-muted-foreground">
					Preparando suas finanças. Em conexões lentas isso leva alguns
					segundos.
				</p>

				<ol className="mt-6 w-full space-y-2.5 text-left" aria-live="polite">
					{steps.map((step, index) => {
						const status = statusOf(index);
						return (
							<li
								key={step.label}
								className={cn(
									"rounded-lg border px-3 py-2 transition-colors duration-300",
									status === "active" && "border-primary/40 bg-primary/5",
									status === "pending" && "opacity-50",
								)}
							>
								<div className="flex items-center gap-2 text-sm">
									{status === "done" ? (
										<RiCheckLine
											className="size-4 shrink-0 text-success motion-safe:animate-in motion-safe:zoom-in"
											aria-hidden
										/>
									) : status === "active" ? (
										<RiLoader4Line
											className="size-4 shrink-0 text-primary motion-safe:animate-spin"
											aria-hidden
										/>
									) : (
										<span
											className="size-4 shrink-0 rounded-full border border-muted-foreground/40"
											aria-hidden
										/>
									)}
									<span className={cn(status === "active" && "font-medium")}>
										{step.label}
									</span>
								</div>
								{step.names && step.names.length > 0 ? (
									<ul className="mt-1.5 flex flex-wrap gap-1.5 pl-6">
										{step.names.map((name) => (
											<li
												key={name}
												className="inline-flex items-center gap-1 rounded-full bg-muted px-2 py-0.5 text-[11px] text-muted-foreground motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-1"
											>
												<RiCheckLine
													className="size-3 text-success"
													aria-hidden
												/>
												{name}
											</li>
										))}
									</ul>
								) : null}
							</li>
						);
					})}
				</ol>

				{showManualLink ? (
					<a
						href="/dashboard"
						className="mt-5 text-sm text-primary underline-offset-4 hover:underline"
					>
						Está demorando? Ir para o painel
					</a>
				) : null}
			</div>

			{/* Esqueleto do painel: a próxima tela já começa desenhada. */}
			<div
				className="pointer-events-none mx-auto w-full max-w-7xl flex-1 px-4 opacity-60 motion-safe:animate-in motion-safe:fade-in motion-safe:slide-in-from-bottom-4 motion-safe:duration-700 sm:px-6 [mask-image:linear-gradient(to_bottom,black,transparent)]"
				aria-hidden
			>
				<div className="flex flex-col gap-4">
					<DashboardMetricsCardsSkeleton />
					<DashboardGridSkeleton />
				</div>
			</div>
		</div>
	);
}
