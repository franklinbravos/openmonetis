import { RiFileSearchLine } from "@remixicon/react";
import type { Metadata } from "next";
import { connection } from "next/server";
import { ReconciliationPage } from "@/features/reconciliation/components/reconciliation-page";
import { TrackingPanel } from "@/features/reconciliation/components/tracking/tracking-panel";
import { fetchReconciliationTracking } from "@/features/reconciliation/lib/tracking-queries";
import type { ResolvedSearchParams } from "@/features/transactions/lib/page-helpers";
import {
	buildOptionSets,
	buildSluggedFilters,
	getSingleParam,
} from "@/features/transactions/lib/page-helpers";
import { fetchTransactionFilterSources } from "@/features/transactions/queries";
import PageDescription from "@/shared/components/page-description";
import {
	Tabs,
	TabsContent,
	TabsList,
	TabsTrigger,
} from "@/shared/components/ui/tabs";
import { getUserId } from "@/shared/lib/auth/server";
import { getCurrentPeriod, parsePeriodParam } from "@/shared/utils/period";

export const metadata: Metadata = {
	title: "Conciliação",
};

/** Ano da grade: `?ano=2026`; links antigos com `?ate=` usam o ano daquele mês. */
function resolveTrackingYear(
	yearParam: string | null | undefined,
	endParam: string | null | undefined,
) {
	const year = Number(yearParam);
	if (Number.isInteger(year) && year >= 2000 && year <= 2100) return year;
	if (endParam) return Number(parsePeriodParam(endParam).period.slice(0, 4));
	return Number(getCurrentPeriod().slice(0, 4));
}

type PageProps = {
	searchParams?: Promise<ResolvedSearchParams>;
};

export default async function Page({ searchParams }: PageProps) {
	await connection();
	const userId = await getUserId();
	const params = searchParams ? await searchParams : undefined;
	const tab =
		getSingleParam(params, "aba") === "nova" ? "nova" : "acompanhamento";
	const year = resolveTrackingYear(
		getSingleParam(params, "ano"),
		getSingleParam(params, "ate"),
	);

	const [filterSources, tracking] = await Promise.all([
		fetchTransactionFilterSources(userId),
		fetchReconciliationTracking(userId, `${year}-12`, 12),
	]);
	const sluggedFilters = buildSluggedFilters(filterSources);
	const { accountOptions, cardOptions } = buildOptionSets({
		...sluggedFilters,
		payerRows: filterSources.payerRows,
	});

	return (
		<main className="flex flex-col gap-6">
			<PageDescription
				icon={<RiFileSearchLine />}
				title="Conciliação"
				subtitle="Acompanhe mês a mês o que já está conferido com o banco e concilie faturas e extratos."
			/>
			<Tabs defaultValue={tab} className="w-full">
				<TabsList>
					<TabsTrigger value="acompanhamento">Acompanhamento</TabsTrigger>
					<TabsTrigger value="nova">Nova conciliação</TabsTrigger>
				</TabsList>
				<TabsContent value="acompanhamento" className="mt-4">
					<TrackingPanel data={tracking} year={year} />
				</TabsContent>
				<TabsContent value="nova" className="mt-4">
					<ReconciliationPage
						accountOptions={accountOptions}
						cardOptions={cardOptions}
						defaultPeriod={getCurrentPeriod()}
					/>
				</TabsContent>
			</Tabs>
		</main>
	);
}
