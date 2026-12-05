import { connection } from "next/server";
import { LoansPage } from "@/features/loans/components/loans-page";
import { fetchLoansOverview } from "@/features/loans/queries";
import { getUserId } from "@/shared/lib/auth/server";

export default async function Page() {
	await connection();
	const userId = await getUserId();
	const overview = await fetchLoansOverview(userId);

	return (
		<main className="flex flex-col gap-6">
			<LoansPage overview={overview} />
		</main>
	);
}
