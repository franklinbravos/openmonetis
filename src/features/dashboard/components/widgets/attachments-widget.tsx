"use client";

import {
	RiAttachmentLine,
	RiBankCardLine,
	RiBankLine,
	RiDownloadLine,
	RiFileLine,
	RiFilePdf2Line,
	RiImageLine,
} from "@remixicon/react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import { AttachmentPreview } from "@/features/attachments/components/attachment-preview";
import type { AttachmentForPeriod } from "@/features/attachments/queries";
import { dashboardWidgetListStyles as styles } from "@/features/dashboard/components/dashboard-widget-list-styles";
import type { PeriodDocument } from "@/features/dashboard/lib/period-documents-queries";
import { getImportBatchDownloadUrlClient } from "@/features/transactions/lib/import-api-client";
import {
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from "@/shared/components/ui/tooltip";
import { WidgetEmptyState } from "@/shared/components/widgets/widget-empty-state";
import { formatDateOnly } from "@/shared/utils/date";
import { formatBytes } from "@/shared/utils/number";

type AttachmentsSnapshot = {
	totalCount: number;
	totalBytes: number;
	imageCount: number;
	pdfCount: number;
	recentAttachments: AttachmentForPeriod[];
	/** Faturas e extratos do histórico de importações que cobrem o mês. */
	documents?: PeriodDocument[];
};

function DocumentRow({ document }: { document: PeriodDocument }) {
	const [isPending, startTransition] = useTransition();
	const Icon = document.kind === "invoice" ? RiBankCardLine : RiBankLine;
	const title = `${document.kind === "invoice" ? "Fatura" : "Extrato"} ${document.ownerName}`;

	return (
		<li>
			<button
				type="button"
				disabled={isPending}
				onClick={() => {
					startTransition(async () => {
						try {
							const result = await getImportBatchDownloadUrlClient(
								document.batchId,
							);
							if (!result.success) {
								toast.error(result.error);
								return;
							}
							window.open(result.url, "_blank", "noopener,noreferrer");
						} catch {
							toast.error("Não foi possível gerar o link de download.");
						}
					});
				}}
				className={`${styles.row} w-full text-left`}
				aria-label={`Baixar ${title}`}
			>
				<div className="shrink-0">
					<Icon className="size-6 text-primary" />
				</div>
				<div className={styles.textStack}>
					<span className={`${styles.title} block truncate`}>{title}</span>
					<span className={`${styles.meta} block truncate`}>
						{document.fileName}
					</span>
				</div>
				<div className={styles.trailing}>
					<span className="flex items-center justify-end gap-1 text-xs leading-4 text-muted-foreground">
						<RiDownloadLine className="size-3.5" aria-hidden />
						{isPending
							? "Abrindo…"
							: document.imported
								? "Importado"
								: "Arquivo"}
					</span>
					{document.fileSize ? (
						<span className="block text-xs leading-4 text-muted-foreground/60">
							{formatBytes(document.fileSize)}
						</span>
					) : null}
				</div>
			</button>
		</li>
	);
}

type AttachmentsWidgetProps = {
	snapshot: AttachmentsSnapshot;
};

export function AttachmentsWidget({ snapshot }: AttachmentsWidgetProps) {
	const [selectedIndex, setSelectedIndex] = useState(-1);

	const documents = snapshot.documents ?? [];

	if (snapshot.totalCount === 0 && documents.length === 0) {
		return (
			<WidgetEmptyState
				icon={<RiAttachmentLine className="size-6 text-muted-foreground" />}
				title="Nenhum anexo no período"
				description="Guarde faturas e extratos ou adicione comprovantes nos seus lançamentos para vê-los aqui."
			/>
		);
	}

	return (
		<>
			{documents.length > 0 ? (
				<div className="mb-3">
					<p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
						Faturas e extratos ({documents.length})
					</p>
					<ul className="flex flex-col">
						{documents.map((document) => (
							<DocumentRow key={document.batchId} document={document} />
						))}
					</ul>
				</div>
			) : null}
			{snapshot.totalCount > 0 && documents.length > 0 ? (
				<p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
					Comprovantes ({snapshot.totalCount})
				</p>
			) : null}
			{snapshot.totalCount > 0 ? (
				<>
					<div className="mb-2 flex flex-wrap gap-2">
						<span className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs text-muted-foreground">
							<RiAttachmentLine className="size-3.5" />
							{snapshot.totalCount}{" "}
							{snapshot.totalCount === 1 ? "anexo" : "anexos"}
						</span>
						<span className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs text-muted-foreground">
							{formatBytes(snapshot.totalBytes)}
						</span>
						{snapshot.imageCount > 0 && (
							<span className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs text-muted-foreground">
								<RiImageLine className="size-3.5 text-info" />
								{snapshot.imageCount}
							</span>
						)}
						{snapshot.pdfCount > 0 && (
							<span className="inline-flex items-center gap-1 rounded-full border px-2 py-0.5 text-xs text-muted-foreground">
								<RiFilePdf2Line className="size-3.5 text-destructive" />
								{snapshot.pdfCount}
							</span>
						)}
					</div>

					<ul className="flex flex-col">
						{snapshot.recentAttachments.map((attachment, index) => {
							const isPdf = attachment.mimeType === "application/pdf";
							const isImage = attachment.mimeType.startsWith("image/");

							return (
								<li
									key={`${attachment.attachmentId}-${attachment.transactionId}`}
								>
									<button
										type="button"
										onClick={() => setSelectedIndex(index)}
										className={`${styles.row} w-full text-left`}
									>
										<div className="shrink-0">
											{isPdf && (
												<RiFilePdf2Line className="size-6 text-destructive" />
											)}
											{isImage && <RiImageLine className="size-6 text-info" />}
											{!isPdf && !isImage && (
												<RiFileLine className="size-6 text-muted-foreground" />
											)}
										</div>
										<div className={styles.textStack}>
											<Tooltip>
												<TooltipTrigger asChild>
													<span
														className={`${styles.title} block hover:underline`}
													>
														{attachment.fileName}
													</span>
												</TooltipTrigger>
												<TooltipContent
													side="top"
													className="max-w-xs break-all"
												>
													{attachment.fileName}
												</TooltipContent>
											</Tooltip>
											<span className={`${styles.meta} block truncate`}>
												{attachment.transactionName}
											</span>
										</div>
										<div className={styles.trailing}>
											<span className="block text-xs leading-4 text-muted-foreground">
												{formatDateOnly(attachment.purchaseDate, {
													day: "2-digit",
													month: "2-digit",
												}) ?? "—"}
											</span>
											<span className="block text-xs leading-4 text-muted-foreground/60">
												{formatBytes(attachment.fileSize)}
											</span>
										</div>
									</button>
								</li>
							);
						})}
					</ul>
				</>
			) : null}

			<AttachmentPreview
				attachments={snapshot.recentAttachments}
				selectedIndex={selectedIndex}
				onClose={() => setSelectedIndex(-1)}
			/>
		</>
	);
}
