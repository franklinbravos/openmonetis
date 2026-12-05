"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useState } from "react";
import { toast } from "sonner";
import type { AccountData } from "@/features/accounts/queries";
import type { UpdateInput } from "@/features/transactions/actions/core";
import {
	confirmAttachmentUploadClient,
	convertTransactionToInstallmentClient,
	convertTransactionToRecurringClient,
	createMassTransactionsClient,
	deleteMultipleTransactionsClient,
	deleteTransactionBulkClient,
	deleteTransactionClient,
	detachAttachmentBulkClient,
	getPresignedUploadUrlClient,
	toggleTransactionSettlementClient,
	updateTransactionBulkClient,
	updateTransactionClient,
	updateTransactionSplitPairClient,
} from "@/features/transactions/lib/transactions-api-client";
import { ConfirmActionDialog } from "@/shared/components/confirm-action-dialog";
import { Button } from "@/shared/components/ui/button";
import {
	Dialog,
	DialogContent,
	DialogDescription,
	DialogFooter,
	DialogHeader,
	DialogTitle,
} from "@/shared/components/ui/dialog";
import { Input } from "@/shared/components/ui/input";
import { Label } from "@/shared/components/ui/label";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/shared/components/ui/select";
import { formatCurrency } from "@/shared/utils/currency";
import { detectInstallmentFromName } from "@/shared/utils/installment-detection";
import type {
	TransactionsExportContext,
	TransactionsPaginationState,
} from "../../lib/export-types";
import { AnticipateInstallmentsDialog } from "../dialogs/anticipate-installments-dialog/anticipate-installments-dialog";
import { AnticipationHistoryDialog } from "../dialogs/anticipate-installments-dialog/anticipation-history-dialog";
import {
	BulkActionDialog,
	type BulkActionScope,
} from "../dialogs/bulk-action-dialog";
import { BulkImportDialog } from "../dialogs/bulk-import-dialog";
import {
	MassAddDialog,
	type MassAddFormData,
} from "../dialogs/mass-add-dialog";
import { RefundTransactionDialog } from "../dialogs/refund-transaction-dialog";
import {
	type SeriesEditScope,
	SeriesEditScopeDialog,
} from "../dialogs/series-edit-scope-dialog";
import {
	SplitPairDialog,
	type SplitPairScope,
} from "../dialogs/split-pair-dialog";
import { TransactionDetailsDialog } from "../dialogs/transaction-details-dialog";
import { TransactionDialog } from "../dialogs/transaction-dialog/transaction-dialog";
import { TransactionsQuickActions } from "../quick-actions/transactions-quick-actions";
import { TransactionsTable } from "../table/transactions-table";
import {
	TransactionsListProvider,
	useTransactionsList,
} from "../transactions-list-provider";
import type {
	AccountCardFilterOption,
	SelectOption,
	TransactionFilterOption,
	TransactionItem,
} from "../types";

interface TransactionsPageProps {
	viewerUserId?: string;
	financialDataOwnerId: string;
	canEditFinancial: boolean;
	transactions: TransactionItem[];
	payerOptions: SelectOption[];
	splitPayerOptions: SelectOption[];
	defaultPayerId: string | null;
	accountOptions: SelectOption[];
	cardOptions: SelectOption[];
	categoryOptions: SelectOption[];
	payerFilterOptions: TransactionFilterOption[];
	categoryFilterOptions: TransactionFilterOption[];
	accountCardFilterOptions: AccountCardFilterOption[];
	selectedPeriod: string;
	defaultAccountId?: string | null;
	listCardId?: string | null;
	listAccountId?: string | null;
	listPayerId?: string | null;
	matchByPurchaseDateMonth?: boolean;
	estabelecimentos: string[];
	allowCreate?: boolean;
	noteAsColumn?: boolean;
	columnOrder?: string[] | null;
	groupTransactionsByDate?: boolean;
	defaultCardId?: string | null;
	defaultPaymentMethod?: string | null;
	pagination?: TransactionsPaginationState;
	exportContext?: TransactionsExportContext;
	attachmentMaxSizeMb?: number;
	transferAccounts?: AccountData[];
	// Opções específicas para o dialog de importação (quando visualizando dados de outro usuário)
	importPayerOptions?: SelectOption[];
	importSplitPayerOptions?: SelectOption[];
	importDefaultPayerId?: string | null;
	importAccountOptions?: SelectOption[];
	importCardOptions?: SelectOption[];
	importCategoryOptions?: SelectOption[];
	showImportButton?: boolean;
	embeddedInToolbarCard?: boolean;
}

const pluralize = (count: number, singular: string, plural: string) =>
	count === 1 ? singular : plural;

export function TransactionsPage(props: TransactionsPageProps) {
	const pathname = usePathname();
	const searchParams = useSearchParams();
	const listKey = `${pathname}?${searchParams.toString()}`;

	return (
		<TransactionsListProvider
			serverTransactions={props.transactions}
			serverPagination={props.pagination}
			listKey={listKey}
			selectedPeriod={props.selectedPeriod}
			listCardId={props.listCardId}
			listAccountId={props.listAccountId}
			listPayerId={props.listPayerId}
			matchByPurchaseDateMonth={props.matchByPurchaseDateMonth}
			financialDataOwnerId={props.financialDataOwnerId}
			viewerUserId={props.viewerUserId ?? props.financialDataOwnerId}
		>
			<TransactionsPageContent {...props} />
		</TransactionsListProvider>
	);
}

function TransactionsPageContent({
	viewerUserId: _viewerUserId,
	financialDataOwnerId,
	canEditFinancial,
	transactions: _serverTransactions,
	payerOptions,
	splitPayerOptions,
	defaultPayerId,
	accountOptions,
	cardOptions,
	categoryOptions,
	payerFilterOptions,
	categoryFilterOptions,
	accountCardFilterOptions,
	selectedPeriod,
	defaultAccountId,
	listCardId,
	listAccountId,
	listPayerId,
	matchByPurchaseDateMonth,
	estabelecimentos,
	allowCreate = true,
	noteAsColumn = false,
	columnOrder = null,
	groupTransactionsByDate = true,
	defaultCardId,
	defaultPaymentMethod,
	pagination,
	exportContext,
	attachmentMaxSizeMb,
	transferAccounts,
	importPayerOptions,
	importSplitPayerOptions,
	importDefaultPayerId,
	importAccountOptions,
	importCardOptions,
	importCategoryOptions,
	showImportButton = true,
	embeddedInToolbarCard = false,
}: TransactionsPageProps) {
	const {
		transactions: transactionList,
		pagination: livePagination,
		refreshByIds,
		removeByIds,
		patchItem,
	} = useTransactionsList();
	const [selectedTransaction, setSelectedTransaction] =
		useState<TransactionItem | null>(null);
	const [editOpen, setEditOpen] = useState(false);
	const [copyOpen, setCopyOpen] = useState(false);
	const [transactionToCopy, setTransactionToCopy] =
		useState<TransactionItem | null>(null);
	const [importOpen, setImportOpen] = useState(false);
	const [transactionToImport, setTransactionToImport] =
		useState<TransactionItem | null>(null);
	const [massAddOpen, setMassAddOpen] = useState(false);
	const [deleteOpen, setDeleteOpen] = useState(false);
	const [transactionToDelete, setTransactionToDelete] =
		useState<TransactionItem | null>(null);
	const [detailsOpen, setDetailsOpen] = useState(false);
	const [settlementLoadingId, setSettlementLoadingId] = useState<string | null>(
		null,
	);
	const [bulkEditOpen, setBulkEditOpen] = useState(false);
	const [bulkDeleteOpen, setBulkDeleteOpen] = useState(false);
	const [pendingSplitEditData, setPendingSplitEditData] = useState<{
		id: string;
		name: string;
		purchaseDate: string;
		period: string;
		transactionType: string;
		amount: number;
		condition: string;
		paymentMethod: string;
		payerId: string | undefined;
		accountId: string | undefined;
		cardId: string | undefined;
		categoryId: string | undefined;
		note: string;
		isSettled: boolean | null;
		dueDate: string | null;
		boletoPaymentDate: string | null;
		pendingDetachIds: string[];
		pendingUploadFiles: File[];
	} | null>(null);
	const [pendingEditData, setPendingEditData] = useState<{
		id: string;
		purchaseDate: string;
		period: string;
		name: string;
		categoryId: string | undefined;
		note: string;
		payerId: string | undefined;
		accountId: string | undefined;
		cardId: string | undefined;
		amount: number;
		dueDate: string | null;
		boletoPaymentDate: string | null;
		isSettled: boolean | null;
		pendingDetachIds: string[];
		pendingUploadFiles: File[];
		transaction: TransactionItem;
	} | null>(null);
	const [pendingDeleteData, setPendingDeleteData] =
		useState<TransactionItem | null>(null);
	const [multipleBulkDeleteOpen, setMultipleBulkDeleteOpen] = useState(false);
	const [pendingMultipleDeleteData, setPendingMultipleDeleteData] = useState<
		TransactionItem[]
	>([]);
	const [anticipateOpen, setAnticipateOpen] = useState(false);
	const [anticipationHistoryOpen, setAnticipationHistoryOpen] = useState(false);
	const [selectedForAnticipation, setSelectedForAnticipation] =
		useState<TransactionItem | null>(null);
	const [bulkImportOpen, setBulkImportOpen] = useState(false);
	const [transactionsToImport, setTransactionsToImport] = useState<
		TransactionItem[]
	>([]);
	const [refundOpen, setRefundOpen] = useState(false);
	const [transactionToRefund, setTransactionToRefund] =
		useState<TransactionItem | null>(null);
	const [convertInstallmentOpen, setConvertInstallmentOpen] = useState(false);
	const [transactionToConvert, setTransactionToConvert] =
		useState<TransactionItem | null>(null);
	const [installmentCount, setInstallmentCount] = useState("2");
	const [installmentPending, setInstallmentPending] = useState(false);
	const [convertRecurringOpen, setConvertRecurringOpen] = useState(false);
	const [transactionToConvertRecurring, setTransactionToConvertRecurring] =
		useState<TransactionItem | null>(null);
	const [recurrenceCount, setRecurrenceCount] = useState("");
	const [recurrencePending, setRecurrencePending] = useState(false);
	const [seriesEditScopeOpen, setSeriesEditScopeOpen] = useState(false);
	const [pendingSeriesEditTransaction, setPendingSeriesEditTransaction] =
		useState<TransactionItem | null>(null);
	const [seriesEditScope, setSeriesEditScope] = useState<
		SeriesEditScope | undefined
	>(undefined);

	const handleToggleSettlement = async (item: TransactionItem) => {
		if (item.paymentMethod === "Cartão de crédito") {
			toast.info(
				"Pagamentos com cartão são conciliados automaticamente. Ajuste pelo cartão.",
			);
			return;
		}

		const supportedMethods = [
			"Pix",
			"Boleto",
			"Dinheiro",
			"Cartão de débito",
			"Pré-Pago | VR/VA",
			"Transferência bancária",
		];
		if (!supportedMethods.includes(item.paymentMethod)) {
			return;
		}

		const nextValue = !item.isSettled;

		try {
			setSettlementLoadingId(item.id);
			const result = await toggleTransactionSettlementClient(item.id, {
				value: nextValue,
			});

			if (!result.success) {
				throw new Error(result.error);
			}

			toast.success(
				nextValue
					? `"${item.name}" marcado como pago`
					: `"${item.name}" marcado como não pago`,
			);
			patchItem(item.id, { isSettled: nextValue });
		} catch (error) {
			const message =
				error instanceof Error
					? error.message
					: "Não foi possível atualizar o pagamento.";
			toast.error(message);
		} finally {
			setSettlementLoadingId(null);
		}
	};

	const handleDelete = async () => {
		if (!transactionToDelete) {
			return;
		}

		const result = await deleteTransactionClient(transactionToDelete.id);

		if (!result.success) {
			toast.error(result.error);
			throw new Error(result.error);
		}

		toast.success(result.message);
		removeByIds([transactionToDelete.id]);
		setDeleteOpen(false);
	};

	const handleBulkDelete = async (scope: BulkActionScope) => {
		if (!pendingDeleteData) {
			return;
		}

		const result = await deleteTransactionBulkClient({
			id: pendingDeleteData.id,
			scope,
		});

		if (!result.success) {
			toast.error(result.error);
			throw new Error(result.error);
		}

		toast.success(result.message);
		removeByIds([pendingDeleteData.id]);
		setBulkDeleteOpen(false);
		setPendingDeleteData(null);
	};

	const handleBulkEditRequest = (data: {
		id: string;
		purchaseDate: string;
		period: string;
		name: string;
		categoryId: string | undefined;
		note: string;
		payerId: string | undefined;
		accountId: string | undefined;
		cardId: string | undefined;
		amount: number;
		dueDate: string | null;
		boletoPaymentDate: string | null;
		isSettled: boolean | null;
		pendingDetachIds: string[];
		pendingUploadFiles: File[];
	}) => {
		if (!selectedTransaction) {
			return;
		}

		const nextEditData = {
			...data,
			transaction: selectedTransaction,
		};

		setEditOpen(false);

		if (seriesEditScope === "all" || seriesEditScope === "future") {
			setPendingEditData(nextEditData);
			void handleBulkEdit(
				seriesEditScope === "all" ? "all" : "future",
				nextEditData,
			);
			return;
		}

		setPendingEditData(nextEditData);
		setBulkEditOpen(true);
	};

	const handleBulkEdit = async (
		scope: BulkActionScope,
		editData = pendingEditData,
	) => {
		if (!editData) {
			return;
		}

		const result = await updateTransactionBulkClient({
			id: editData.id,
			scope,
			purchaseDate: editData.purchaseDate,
			period: editData.period,
			name: editData.name,
			categoryId: editData.categoryId,
			note: editData.note,
			payerId: editData.payerId,
			accountId: editData.accountId,
			cardId: editData.cardId,
			amount: editData.amount,
			dueDate: editData.dueDate,
			boletoPaymentDate: editData.boletoPaymentDate,
			isSettled: editData.isSettled ?? undefined,
		});

		if (!result.success) {
			toast.error(result.error);
			throw new Error(result.error);
		}

		// Propaga remoções de anexo pendentes com o mesmo escopo
		for (const attachmentId of editData.pendingDetachIds) {
			await detachAttachmentBulkClient({
				attachmentId,
				transactionId: editData.id,
				scope,
			});
		}

		// Faz upload dos arquivos pendentes e confirma com o escopo escolhido
		for (const file of editData.pendingUploadFiles) {
			const presign = await getPresignedUploadUrlClient(editData.id, {
				fileName: file.name,
				mimeType: file.type,
				fileSize: file.size,
			});
			if (presign.success) {
				await fetch(presign.presignedUrl, {
					method: "PUT",
					body: file,
					headers: { "Content-Type": file.type },
				});
				await confirmAttachmentUploadClient(editData.id, {
					uploadToken: presign.uploadToken,
					scope,
				});
			}
		}

		toast.success(result.message);
		void refreshByIds([editData.id]);
		setBulkEditOpen(false);
		setPendingEditData(null);
		setSeriesEditScope(undefined);
	};

	const handleMassAddSubmit = async (data: MassAddFormData) => {
		const result = await createMassTransactionsClient(data);

		if (!result.success) {
			toast.error(result.error);
			throw new Error(result.error);
		}

		toast.success(result.message);
		if (result.data?.ids?.length) {
			void refreshByIds(result.data.ids);
		}
	};

	const handleMultipleBulkDelete = (items: TransactionItem[]) => {
		// Se todos os selecionados são da mesma série (parcelado/recorrente), abrir dialog de escopo
		const withSeries = items.filter((i) => i.seriesId);
		const sameSeries =
			withSeries.length > 0 &&
			withSeries.length === items.length &&
			withSeries.every((i) => i.seriesId === withSeries[0]?.seriesId);
		if (sameSeries && withSeries[0]) {
			setPendingDeleteData(withSeries[0]);
			setBulkDeleteOpen(true);
			return;
		}
		setPendingMultipleDeleteData(items);
		setMultipleBulkDeleteOpen(true);
	};

	const confirmMultipleBulkDelete = async () => {
		if (pendingMultipleDeleteData.length === 0) {
			return;
		}

		const ids = pendingMultipleDeleteData.map((item) => item.id);
		const result = await deleteMultipleTransactionsClient({ ids });

		if (!result.success) {
			toast.error(result.error);
			throw new Error(result.error);
		}

		toast.success(result.message);
		removeByIds(ids);
		setMultipleBulkDeleteOpen(false);
		setPendingMultipleDeleteData([]);
	};

	const handleMassAdd = () => {
		setMassAddOpen(true);
	};

	const handleSplitEditRequest = (
		data: NonNullable<typeof pendingSplitEditData>,
	) => {
		setPendingSplitEditData(data);
		setEditOpen(false);
	};

	const handleSplitEdit = async (scope: SplitPairScope) => {
		if (!pendingSplitEditData) {
			return;
		}

		const payload = {
			id: pendingSplitEditData.id,
			name: pendingSplitEditData.name,
			purchaseDate: pendingSplitEditData.purchaseDate,
			period: pendingSplitEditData.period,
			transactionType:
				pendingSplitEditData.transactionType as UpdateInput["transactionType"],
			amount: pendingSplitEditData.amount,
			condition: pendingSplitEditData.condition as UpdateInput["condition"],
			paymentMethod:
				pendingSplitEditData.paymentMethod as UpdateInput["paymentMethod"],
			payerId: pendingSplitEditData.payerId ?? null,
			accountId: pendingSplitEditData.accountId ?? null,
			cardId: pendingSplitEditData.cardId ?? null,
			categoryId: pendingSplitEditData.categoryId ?? null,
			note: pendingSplitEditData.note,
			isSettled: pendingSplitEditData.isSettled,
			dueDate: pendingSplitEditData.dueDate ?? undefined,
			boletoPaymentDate: pendingSplitEditData.boletoPaymentDate ?? undefined,
			isSplit: false,
		};

		const { id, ...updatePayload } = payload;
		const result =
			scope === "both"
				? await updateTransactionSplitPairClient(id, updatePayload)
				: await updateTransactionClient(id, updatePayload);

		if (!result.success) {
			toast.error(result.error);
			throw new Error(result.error);
		}

		await Promise.all(
			pendingSplitEditData.pendingDetachIds.map((attachmentId) =>
				detachAttachmentBulkClient({
					attachmentId,
					transactionId: pendingSplitEditData.id,
					scope: "current",
				}),
			),
		);

		await Promise.all(
			pendingSplitEditData.pendingUploadFiles.map(async (file) => {
				const presign = await getPresignedUploadUrlClient(
					pendingSplitEditData.id,
					{
						fileName: file.name,
						mimeType: file.type,
						fileSize: file.size,
					},
				);
				if (!presign.success) return;
				await fetch(presign.presignedUrl, {
					method: "PUT",
					body: file,
					headers: { "Content-Type": file.type },
				});
				await confirmAttachmentUploadClient(pendingSplitEditData.id, {
					uploadToken: presign.uploadToken,
					scope: "current",
				});
			}),
		);

		toast.success(result.message);
		void refreshByIds([pendingSplitEditData.id]);
		setPendingSplitEditData(null);
	};

	const openEditDialog = (item: TransactionItem, scope?: SeriesEditScope) => {
		setSelectedTransaction(item);
		setSeriesEditScope(scope);
		setEditOpen(true);
	};

	const handleEdit = (item: TransactionItem) => {
		if (item.seriesId) {
			setPendingSeriesEditTransaction(item);
			setSeriesEditScopeOpen(true);
			return;
		}

		openEditDialog(item);
	};

	const handleSeriesEditScopeConfirm = (scope: SeriesEditScope) => {
		if (!pendingSeriesEditTransaction) {
			return;
		}

		openEditDialog(pendingSeriesEditTransaction, scope);
		setPendingSeriesEditTransaction(null);
	};

	const handleCopy = (item: TransactionItem) => {
		setTransactionToCopy(item);
		setCopyOpen(true);
	};

	const handleImport = (item: TransactionItem) => {
		setTransactionToImport(item);
		setImportOpen(true);
	};

	const handleBulkImport = (items: TransactionItem[]) => {
		setTransactionsToImport(items);
		setBulkImportOpen(true);
	};

	const handleConfirmDelete = (item: TransactionItem) => {
		if (item.seriesId) {
			setPendingDeleteData(item);
			setBulkDeleteOpen(true);
		} else {
			setTransactionToDelete(item);
			setDeleteOpen(true);
		}
	};

	const handleViewDetails = (item: TransactionItem) => {
		setSelectedTransaction(item);
		setDetailsOpen(true);
	};

	const handleRefund = (item: TransactionItem) => {
		setTransactionToRefund(item);
		setRefundOpen(true);
	};

	const handleConvertToInstallment = (item: TransactionItem) => {
		const detectedInstallment = detectInstallmentFromName(item.name);
		setTransactionToConvert(item);
		setInstallmentCount(String(detectedInstallment?.installmentCount ?? 2));
		setConvertInstallmentOpen(true);
	};

	const confirmConvertToInstallment = async () => {
		if (!transactionToConvert) {
			return;
		}

		const count = Number(installmentCount);
		if (!Number.isInteger(count) || count < 2 || count > 60) {
			toast.error("Informe um parcelamento entre 2 e 60 parcelas.");
			return;
		}

		try {
			setInstallmentPending(true);
			const result = await convertTransactionToInstallmentClient(
				transactionToConvert.id,
				{ installmentCount: count },
			);

			if (!result.success) {
				toast.error(result.error);
				return;
			}

			toast.success(result.message);
			void refreshByIds([transactionToConvert.id]);
			setConvertInstallmentOpen(false);
			setTransactionToConvert(null);
		} finally {
			setInstallmentPending(false);
		}
	};

	const handleConvertToRecurring = (item: TransactionItem) => {
		setTransactionToConvertRecurring(item);
		setRecurrenceCount("");
		setConvertRecurringOpen(true);
	};

	const confirmConvertToRecurring = async () => {
		if (!transactionToConvertRecurring) {
			return;
		}

		const count = recurrenceCount ? Number(recurrenceCount) : null;
		if (
			count != null &&
			(!Number.isInteger(count) || count < 2 || count > 60)
		) {
			toast.error("Informe uma recorrência entre 2 e 60 meses.");
			return;
		}

		try {
			setRecurrencePending(true);
			const result = await convertTransactionToRecurringClient(
				transactionToConvertRecurring.id,
				{ recurrenceCount: count },
			);

			if (!result.success) {
				toast.error(result.error);
				return;
			}

			toast.success(result.message);
			void refreshByIds([transactionToConvertRecurring.id]);
			setConvertRecurringOpen(false);
			setTransactionToConvertRecurring(null);
		} finally {
			setRecurrencePending(false);
		}
	};

	const parsedInstallmentCount = Number(installmentCount);
	const installmentSummary =
		transactionToConvert &&
		Number.isInteger(parsedInstallmentCount) &&
		parsedInstallmentCount >= 2 &&
		parsedInstallmentCount <= 60
			? {
					total: formatCurrency(Math.abs(transactionToConvert.amount)),
					installmentValue: formatCurrency(
						Math.abs(transactionToConvert.amount) / parsedInstallmentCount,
					),
					count: parsedInstallmentCount,
					createdCount: parsedInstallmentCount - 1,
				}
			: null;

	const parsedRecurrenceCount = recurrenceCount
		? Number(recurrenceCount)
		: null;
	const recurringSummary =
		transactionToConvertRecurring &&
		(parsedRecurrenceCount == null ||
			(Number.isInteger(parsedRecurrenceCount) &&
				parsedRecurrenceCount >= 2 &&
				parsedRecurrenceCount <= 60))
			? {
					amount: formatCurrency(
						Math.abs(transactionToConvertRecurring.amount),
					),
					count: parsedRecurrenceCount,
					createdCount:
						parsedRecurrenceCount != null ? parsedRecurrenceCount - 1 : null,
					openEnded: parsedRecurrenceCount == null,
				}
			: null;

	const handleAnticipate = (item: TransactionItem) => {
		setSelectedForAnticipation(item);
		setAnticipateOpen(true);
	};

	const handleViewAnticipationHistory = (item: TransactionItem) => {
		setSelectedForAnticipation(item);
		setAnticipationHistoryOpen(true);
	};

	const createSlot = allowCreate ? (
		<TransactionsQuickActions
			payerOptions={payerOptions}
			splitPayerOptions={splitPayerOptions}
			defaultPayerId={defaultPayerId}
			accountOptions={accountOptions}
			cardOptions={cardOptions}
			categoryOptions={categoryOptions}
			estabelecimentos={estabelecimentos}
			selectedPeriod={selectedPeriod}
			defaultAccountId={defaultAccountId}
			defaultCardId={defaultCardId}
			defaultPaymentMethod={defaultPaymentMethod}
			attachmentMaxSizeMb={attachmentMaxSizeMb}
			transferAccounts={transferAccounts}
		/>
	) : null;

	return (
		<>
			<TransactionsTable
				data={transactionList}
				financialDataOwnerId={financialDataOwnerId}
				canEditFinancial={canEditFinancial}
				noteAsColumn={noteAsColumn}
				columnOrder={columnOrder}
				groupTransactionsByDate={groupTransactionsByDate}
				payerFilterOptions={payerFilterOptions}
				categoryFilterOptions={categoryFilterOptions}
				accountCardFilterOptions={accountCardFilterOptions}
				selectedPeriod={selectedPeriod}
				pagination={livePagination ?? pagination}
				exportContext={exportContext}
				createSlot={createSlot}
				onMassAdd={allowCreate ? handleMassAdd : undefined}
				onEdit={handleEdit}
				onCopy={handleCopy}
				onImport={handleImport}
				onConfirmDelete={handleConfirmDelete}
				onBulkDelete={handleMultipleBulkDelete}
				onBulkImport={handleBulkImport}
				onViewDetails={handleViewDetails}
				onRefund={handleRefund}
				onConvertToInstallment={handleConvertToInstallment}
				onConvertToRecurring={handleConvertToRecurring}
				onToggleSettlement={handleToggleSettlement}
				onAnticipate={handleAnticipate}
				onViewAnticipationHistory={handleViewAnticipationHistory}
				isSettlementLoading={(id) => settlementLoadingId === id}
				showImportButton={showImportButton}
				embeddedInToolbarCard={embeddedInToolbarCard}
			/>

			<TransactionDialog
				mode="create"
				open={copyOpen && !!transactionToCopy}
				onOpenChange={(open) => {
					setCopyOpen(open);
					if (!open) {
						setTransactionToCopy(null);
					}
				}}
				payerOptions={payerOptions}
				splitPayerOptions={splitPayerOptions}
				defaultPayerId={defaultPayerId}
				accountOptions={accountOptions}
				cardOptions={cardOptions}
				categoryOptions={categoryOptions}
				estabelecimentos={estabelecimentos}
				transaction={transactionToCopy ?? undefined}
				defaultPeriod={selectedPeriod}
				defaultAccountId={defaultAccountId}
				maxSizeMb={attachmentMaxSizeMb}
			/>

			<TransactionDialog
				mode="create"
				open={importOpen && !!transactionToImport}
				onOpenChange={(open) => {
					setImportOpen(open);
					if (!open) {
						setTransactionToImport(null);
					}
				}}
				payerOptions={importPayerOptions ?? payerOptions}
				splitPayerOptions={importSplitPayerOptions ?? splitPayerOptions}
				defaultPayerId={importDefaultPayerId ?? defaultPayerId}
				accountOptions={importAccountOptions ?? accountOptions}
				cardOptions={importCardOptions ?? cardOptions}
				categoryOptions={importCategoryOptions ?? categoryOptions}
				estabelecimentos={estabelecimentos}
				transaction={transactionToImport ?? undefined}
				defaultPeriod={selectedPeriod}
				defaultAccountId={defaultAccountId}
				isImporting={true}
				maxSizeMb={attachmentMaxSizeMb}
			/>

			<BulkImportDialog
				open={bulkImportOpen && transactionsToImport.length > 0}
				onOpenChange={setBulkImportOpen}
				items={transactionsToImport}
				payerOptions={importPayerOptions ?? payerOptions}
				accountOptions={importAccountOptions ?? accountOptions}
				cardOptions={importCardOptions ?? cardOptions}
				categoryOptions={importCategoryOptions ?? categoryOptions}
				defaultPayerId={importDefaultPayerId ?? defaultPayerId}
			/>

			<TransactionDialog
				mode="update"
				open={editOpen && !!selectedTransaction}
				onOpenChange={(open) => {
					setEditOpen(open);
					if (!open) {
						setSeriesEditScope(undefined);
					}
				}}
				payerOptions={payerOptions}
				splitPayerOptions={splitPayerOptions}
				defaultPayerId={defaultPayerId}
				accountOptions={accountOptions}
				cardOptions={cardOptions}
				categoryOptions={categoryOptions}
				estabelecimentos={estabelecimentos}
				transaction={selectedTransaction ?? undefined}
				defaultPeriod={selectedPeriod}
				defaultAccountId={defaultAccountId}
				seriesEditScope={seriesEditScope}
				onBulkEditRequest={handleBulkEditRequest}
				onSplitEditRequest={handleSplitEditRequest}
				maxSizeMb={attachmentMaxSizeMb}
			/>

			<TransactionDetailsDialog
				open={detailsOpen && !!selectedTransaction}
				onOpenChange={(open) => {
					setDetailsOpen(open);
					if (!open) {
						setSelectedTransaction(null);
					}
				}}
				transaction={detailsOpen ? selectedTransaction : null}
				onEdit={handleEdit}
			/>

			<RefundTransactionDialog
				open={refundOpen && !!transactionToRefund}
				onOpenChange={(open) => {
					setRefundOpen(open);
					if (!open) {
						setTransactionToRefund(null);
					}
				}}
				transaction={transactionToRefund}
				cardOptions={cardOptions}
			/>

			<ConfirmActionDialog
				open={deleteOpen && !!transactionToDelete}
				onOpenChange={setDeleteOpen}
				title={
					transactionToDelete
						? `Remover lançamento "${transactionToDelete.name}"?`
						: "Remover lançamento?"
				}
				description="Essa ação é irreversível e removerá o lançamento de forma permanente."
				confirmLabel="Remover"
				pendingLabel="Removendo..."
				confirmVariant="destructive"
				onConfirm={handleDelete}
				disabled={!transactionToDelete}
			/>

			<Dialog
				open={convertInstallmentOpen && !!transactionToConvert}
				onOpenChange={(open) => {
					setConvertInstallmentOpen(open);
					if (!open) {
						setTransactionToConvert(null);
					}
				}}
			>
				<DialogContent className="sm:max-w-md">
					<DialogHeader>
						<DialogTitle>Converter em parcelamento?</DialogTitle>
						<DialogDescription>
							O lançamento atual será mantido como a primeira parcela e os
							próximos meses serão criados automaticamente.
						</DialogDescription>
					</DialogHeader>

					<div className="space-y-2">
						<Label htmlFor="installmentCount">Parcelar em</Label>
						<Input
							id="installmentCount"
							type="number"
							min={2}
							max={60}
							value={installmentCount}
							onChange={(event) => setInstallmentCount(event.target.value)}
						/>
						<p className="text-muted-foreground text-sm">
							Use o total de parcelas da série, incluindo este lançamento.
						</p>
						{installmentSummary ? (
							<p className="rounded-md border bg-muted/40 px-3 py-2 text-muted-foreground text-sm">
								Resumo: {installmentSummary.total} será dividido em{" "}
								{installmentSummary.count} parcelas de aproximadamente{" "}
								{installmentSummary.installmentValue}. Este lançamento vira a
								primeira parcela e {installmentSummary.createdCount}{" "}
								{pluralize(
									installmentSummary.createdCount,
									"nova parcela será criada",
									"novas parcelas serão criadas",
								)}
								.
							</p>
						) : null}
					</div>

					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							onClick={() => setConvertInstallmentOpen(false)}
							disabled={installmentPending}
						>
							Cancelar
						</Button>
						<Button
							type="button"
							onClick={confirmConvertToInstallment}
							disabled={installmentPending}
						>
							{installmentPending ? "Convertendo..." : "Converter"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			<Dialog
				open={convertRecurringOpen && !!transactionToConvertRecurring}
				onOpenChange={(open) => {
					setConvertRecurringOpen(open);
					if (!open) {
						setTransactionToConvertRecurring(null);
					}
				}}
			>
				<DialogContent className="sm:max-w-md">
					<DialogHeader>
						<DialogTitle>Converter em recorrente?</DialogTitle>
						<DialogDescription>
							O lançamento atual será mantido como a primeira recorrência. Com
							prazo definido, os meses seguintes são criados de uma vez; sem
							prazo, novos meses aparecem conforme você navegar.
						</DialogDescription>
					</DialogHeader>

					<div className="space-y-2">
						<Label htmlFor="convert-recurrence-duration">Duração</Label>
						<Select
							value={recurrenceCount || "__open__"}
							onValueChange={(value) =>
								setRecurrenceCount(value === "__open__" ? "" : value)
							}
						>
							<SelectTrigger
								id="convert-recurrence-duration"
								className="w-full"
							>
								<SelectValue placeholder="Selecione">
									{recurrenceCount
										? `${recurrenceCount} meses`
										: "Sem prazo definido"}
								</SelectValue>
							</SelectTrigger>
							<SelectContent>
								<SelectItem value="__open__">Sem prazo definido</SelectItem>
								{[...Array(59)].map((_, index) => {
									const count = index + 2;
									return (
										<SelectItem key={count} value={String(count)}>
											{count} meses
										</SelectItem>
									);
								})}
							</SelectContent>
						</Select>
						{recurringSummary?.openEnded ? (
							<p className="rounded-md border bg-muted/40 px-3 py-2 text-muted-foreground text-sm">
								Resumo: recorrência aberta de {recurringSummary.amount} por mês,
								ideal para aluguel e despesas sem data de término.
							</p>
						) : recurringSummary ? (
							<p className="rounded-md border bg-muted/40 px-3 py-2 text-muted-foreground text-sm">
								Resumo: este lançamento vira a primeira recorrência e{" "}
								{recurringSummary.createdCount}{" "}
								{pluralize(
									recurringSummary.createdCount ?? 0,
									"novo lançamento mensal será criado",
									"novos lançamentos mensais serão criados",
								)}{" "}
								com valor de {recurringSummary.amount}.
							</p>
						) : null}
					</div>

					<DialogFooter>
						<Button
							type="button"
							variant="outline"
							onClick={() => setConvertRecurringOpen(false)}
							disabled={recurrencePending}
						>
							Cancelar
						</Button>
						<Button
							type="button"
							onClick={confirmConvertToRecurring}
							disabled={recurrencePending}
						>
							{recurrencePending ? "Convertendo..." : "Converter"}
						</Button>
					</DialogFooter>
				</DialogContent>
			</Dialog>

			<SeriesEditScopeDialog
				open={seriesEditScopeOpen && !!pendingSeriesEditTransaction}
				onOpenChange={(open) => {
					setSeriesEditScopeOpen(open);
					if (!open) {
						setPendingSeriesEditTransaction(null);
					}
				}}
				seriesType={
					pendingSeriesEditTransaction?.condition === "Parcelado"
						? "installment"
						: "recurring"
				}
				currentNumber={
					pendingSeriesEditTransaction?.currentInstallment ?? undefined
				}
				totalCount={
					pendingSeriesEditTransaction?.installmentCount ??
					pendingSeriesEditTransaction?.recurrenceCount ??
					undefined
				}
				onConfirm={handleSeriesEditScopeConfirm}
			/>

			<BulkActionDialog
				open={bulkDeleteOpen && !!pendingDeleteData}
				onOpenChange={setBulkDeleteOpen}
				actionType="delete"
				seriesType={
					pendingDeleteData?.condition === "Parcelado"
						? "installment"
						: "recurring"
				}
				currentNumber={pendingDeleteData?.currentInstallment ?? undefined}
				totalCount={
					pendingDeleteData?.installmentCount ??
					pendingDeleteData?.recurrenceCount ??
					undefined
				}
				onConfirm={handleBulkDelete}
			/>

			<BulkActionDialog
				open={bulkEditOpen && !!pendingEditData}
				onOpenChange={setBulkEditOpen}
				actionType="edit"
				seriesType={
					pendingEditData?.transaction.condition === "Parcelado"
						? "installment"
						: "recurring"
				}
				currentNumber={
					pendingEditData?.transaction.currentInstallment ?? undefined
				}
				totalCount={
					pendingEditData?.transaction.installmentCount ??
					pendingEditData?.transaction.recurrenceCount ??
					undefined
				}
				onConfirm={handleBulkEdit}
			/>

			<SplitPairDialog
				open={pendingSplitEditData !== null}
				onOpenChange={(open) => {
					if (!open) setPendingSplitEditData(null);
				}}
				onConfirm={handleSplitEdit}
			/>

			{allowCreate && massAddOpen ? (
				<MassAddDialog
					open={massAddOpen}
					onOpenChange={setMassAddOpen}
					onSubmit={handleMassAddSubmit}
					payerOptions={payerOptions}
					accountOptions={accountOptions}
					cardOptions={cardOptions}
					categoryOptions={categoryOptions}
					estabelecimentos={estabelecimentos}
					selectedPeriod={selectedPeriod}
					defaultPayerId={defaultPayerId}
					defaultCardId={defaultCardId}
				/>
			) : null}

			<ConfirmActionDialog
				open={multipleBulkDeleteOpen && pendingMultipleDeleteData.length > 0}
				onOpenChange={setMultipleBulkDeleteOpen}
				title={`Remover ${pendingMultipleDeleteData.length} ${
					pendingMultipleDeleteData.length === 1 ? "lançamento" : "lançamentos"
				}?`}
				description="Essa ação é irreversível e removerá os lançamentos selecionados de forma permanente."
				confirmLabel="Remover"
				pendingLabel="Removendo..."
				confirmVariant="destructive"
				onConfirm={confirmMultipleBulkDelete}
				disabled={pendingMultipleDeleteData.length === 0}
			/>

			{/* Dialogs de Antecipação */}
			{selectedForAnticipation && (
				<AnticipateInstallmentsDialog
					open={anticipateOpen}
					onOpenChange={setAnticipateOpen}
					seriesId={selectedForAnticipation.seriesId as string}
					lancamentoName={selectedForAnticipation.name}
					categorias={categoryOptions.map((c) => ({
						id: c.value,
						name: c.label,
						icon: c.icon ?? null,
					}))}
					pagadores={payerOptions.map((p) => ({
						id: p.value,
						name: p.label,
					}))}
					defaultPeriod={selectedPeriod}
				/>
			)}

			{selectedForAnticipation && (
				<AnticipationHistoryDialog
					open={anticipationHistoryOpen}
					onOpenChange={setAnticipationHistoryOpen}
					seriesId={selectedForAnticipation.seriesId as string}
					lancamentoName={selectedForAnticipation.name}
				/>
			)}
		</>
	);
}
