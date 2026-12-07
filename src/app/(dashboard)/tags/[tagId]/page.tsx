import { notFound } from "next/navigation";
import { connection } from "next/server";
import { TagDetailPage } from "@/features/tags/components/tag-detail-page";
import { fetchTagDetail } from "@/features/tags/queries";
import { getUserId } from "@/shared/lib/auth/server";

const UUID_RE =
	/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export default async function Page({
	params,
}: {
	params: Promise<{ tagId: string }>;
}) {
	await connection();
	const { tagId } = await params;
	if (!UUID_RE.test(tagId)) notFound();
	const userId = await getUserId();
	const detail = await fetchTagDetail(userId, tagId);
	if (!detail) notFound();

	return (
		<main className="flex flex-col gap-6">
			<TagDetailPage detail={detail} />
		</main>
	);
}
