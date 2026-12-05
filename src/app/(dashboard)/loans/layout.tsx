import { RiHandCoinLine } from "@remixicon/react";
import PageDescription from "@/shared/components/page-description";

export const metadata = {
	title: "Empréstimos",
};

export default function RootLayout({
	children,
}: {
	children: React.ReactNode;
}) {
	return (
		<section className="space-y-6">
			<PageDescription
				icon={<RiHandCoinLine />}
				title="Empréstimos"
				subtitle="Dinheiro que a família pegou emprestado: quanto veio, quanto já foi pago e quanto falta."
			/>
			{children}
		</section>
	);
}
