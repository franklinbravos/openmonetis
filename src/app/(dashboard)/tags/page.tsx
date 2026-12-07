import { connection } from "next/server";
import { TagsPage } from "@/features/tags/components/tags-page";
import { fetchTagsOverview } from "@/features/tags/queries";
import { getUserId } from "@/shared/lib/auth/server";

export default async function Page() {
	await connection();
	const userId = await getUserId();
	const tags = await fetchTagsOverview(userId);

	return (
		<main className="flex flex-col gap-6">
			<TagsPage tags={tags} />
		</main>
	);
}
