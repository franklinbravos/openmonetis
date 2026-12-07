import { RiHashtag } from "@remixicon/react";
import PageDescription from "@/shared/components/page-description";

export const metadata = {
	title: "Tags",
};

export default function RootLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	return (
		<section className="space-y-6">
			<PageDescription
				icon={<RiHashtag />}
				title="Tags"
				subtitle="Marque lançamentos de várias categorias com o mesmo assunto (uma viagem, uma reforma, um evento) e veja quanto custou."
			/>
			{children}
		</section>
	);
}
