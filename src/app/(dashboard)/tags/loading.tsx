import { Skeleton } from "@/shared/components/ui/skeleton";

export default function TagsLoading() {
	return (
		<main className="flex flex-col gap-6">
			<div className="flex items-center justify-between">
				<Skeleton className="h-10 w-48 rounded-md bg-foreground/10" />
				<Skeleton className="h-10 w-32 rounded-md bg-foreground/10" />
			</div>
			<div className="grid grid-cols-1 gap-4 md:grid-cols-2 xl:grid-cols-3">
				{Array.from({ length: 3 }).map((_, i) => (
					<Skeleton key={i} className="h-40 rounded-md bg-foreground/10" />
				))}
			</div>
		</main>
	);
}
