"use server";

import { and, asc, eq, inArray, isNull, sql } from "drizzle-orm";
import { attachments, transactionAttachments, transactions } from "@/db/schema";
import {
	PAYMENT_METHODS,
	TRANSACTION_CONDITIONS,
	TRANSACTION_TYPES,
} from "@/features/transactions/lib/constants";
import { ACCOUNT_AUTO_INVOICE_NOTE_PREFIX } from "@/shared/lib/accounts/constants";
import { handleActionError } from "@/shared/lib/actions/helpers";
import { getUser } from "@/shared/lib/auth/server";
import { db } from "@/shared/lib/db";
import { assertFinancialEditAccess } from "@/shared/lib/payers/financial-access";
import {
	buildEntriesByPayer,
	sendPayerAutoEmails,
} from "@/shared/lib/payers/notifications";
import type { ActionResult } from "@/shared/lib/types/actions";
import { addMonthsToDate, parseLocalDateString } from "@/shared/utils/date";
import {
	addMonthsToPeriod,
	comparePeriods,
	getPreviousPeriod,
	parsePeriod,
} from "@/shared/utils/period";
import {
	buildTemplateFromTransaction,
	deleteRecurringSeriesState,
	isOpenRecurrence,
	loadRecurringSeriesState,
	setRecurringSeriesEndPeriod,
	setRecurringSeriesTemplate,
	syncOpenRecurrencesAfterDelete,
} from "../lib/recurring-series";
import { cleanupAttachmentsAfterTransactionDelete } from "./attachments";
import {
	centsToDecimalString,
	type DeleteBulkInput,
	type DeleteMultipleInput,
	deleteBulkSchema,
	deleteMultipleSchema,
	fetchOwnedAccountIds,
	fetchOwnedCardIds,
	fetchOwnedCategoryIds,
	fetchOwnedPayerIds,
	formatPaidInvoicePeriods,
	getPaidInvoicePeriods,
	isInitialBalanceTransaction,
	type MassAddInput,
	massAddSchema,
	resolvePeriod,
	resolveUserLabel,
	revalidate,
	type TransactionInsert,
	type UpdateBulkInput,
	updateBulkSchema,
	validateAllOwnership,
} from "./core";

const getPeriodOffset = (basePeriod: string, targetPeriod: string) => {
	const base = parsePeriod(basePeriod);
	const target = parsePeriod(targetPeriod);
	return (target.year - base.year) * 12 + (target.month - base.month);
};

type ProtectedTransactionCandidate = {
	note: string | null;
	transactionType: string | null;
	condition: string | null;
	paymentMethod: string | null;
};

const isProtectedTransaction = (
	record: ProtectedTransactionCandidate,
): boolean =>
	Boolean(record.note?.startsWith(ACCOUNT_AUTO_INVOICE_NOTE_PREFIX)) ||
	isInitialBalanceTransaction(record);

/**
 * Mantém o gerador de recorrências sem fim coerente com a exclusão:
 * - current/period: o mês vira exceção (não é recriado);
 * - future: a série passa a terminar no mês anterior;
 * - all: o estado da série é apagado junto.
 */
async function syncRecurrenceAfterScopedDelete(
	dataOwnerUserId: string,
	existing: {
		seriesId: string | null;
		period: string;
		condition: string;
		recurrenceCount: number | null;
	},
	scope: DeleteBulkInput["scope"],
	deletedRows: Parameters<typeof syncOpenRecurrencesAfterDelete>[1],
) {
	if (!isOpenRecurrence(existing)) return;

	if (scope === "current" || scope === "period") {
		await syncOpenRecurrencesAfterDelete(dataOwnerUserId, deletedRows);
		return;
	}

	const [remaining] = await db
		.select({ count: sql<number>`count(*)::int` })
		.from(transactions)
		.where(
			and(
				eq(transactions.userId, dataOwnerUserId),
				eq(transactions.seriesId, existing.seriesId),
			),
		);

	if (scope === "all" || !remaining || remaining.count === 0) {
		await deleteRecurringSeriesState(dataOwnerUserId, existing.seriesId);
		return;
	}

	const newEnd = getPreviousPeriod(existing.period);
	const state = (
		await loadRecurringSeriesState(dataOwnerUserId, [existing.seriesId])
	).get(existing.seriesId);
	if (state?.endPeriod && comparePeriods(state.endPeriod, newEnd) <= 0) {
		return;
	}
	await setRecurringSeriesEndPeriod(dataOwnerUserId, existing.seriesId, newEnd);
}

export async function deleteTransactionBulkAction(
	input: DeleteBulkInput,
): Promise<ActionResult> {
	try {
		const user = await getUser();
		const { dataOwnerUserId } = await assertFinancialEditAccess(user.id);
		const data = deleteBulkSchema.parse(input);

		const existing = await db.query.transactions.findFirst({
			columns: {
				id: true,
				name: true,
				seriesId: true,
				period: true,
				condition: true,
				recurrenceCount: true,
				transactionType: true,
				paymentMethod: true,
				note: true,
			},
			where: and(
				eq(transactions.id, data.id),
				eq(transactions.userId, dataOwnerUserId),
			),
		});

		if (!existing) {
			return { success: false, error: "Lançamento não encontrado." };
		}

		if (!existing.seriesId) {
			return {
				success: false,
				error: "Este lançamento não faz parte de uma série.",
			};
		}

		if (isProtectedTransaction(existing)) {
			return {
				success: false,
				error: "Lançamentos protegidos não podem ser removidos em massa.",
			};
		}

		let scopeFilter: ReturnType<typeof and>;
		let successMessage: string;

		if (data.scope === "current") {
			scopeFilter = eq(transactions.id, data.id);
			successMessage = "Lançamento removido com sucesso.";
		} else if (data.scope === "period") {
			scopeFilter = and(
				eq(transactions.seriesId, existing.seriesId),
				eq(transactions.period, existing.period ?? ""),
			);
			successMessage = "Todos os lançamentos do período foram removidos.";
		} else if (data.scope === "future") {
			scopeFilter = and(
				eq(transactions.seriesId, existing.seriesId),
				sql`${transactions.period} >= ${existing.period}`,
			);
			successMessage = "Lançamentos removidos com sucesso.";
		} else if (data.scope === "all") {
			scopeFilter = eq(transactions.seriesId, existing.seriesId);
			successMessage = "Todos os lançamentos da série foram removidos.";
		} else {
			return { success: false, error: "Escopo de ação inválido." };
		}

		const targetRows = await db
			.select({
				id: transactions.id,
				seriesId: transactions.seriesId,
				period: transactions.period,
				payerId: transactions.payerId,
				condition: transactions.condition,
				recurrenceCount: transactions.recurrenceCount,
			})
			.from(transactions)
			.where(and(scopeFilter, eq(transactions.userId, dataOwnerUserId)));

		const targetIds = targetRows.map((r) => r.id);

		if (targetIds.length === 0) {
			return { success: false, error: "Nenhum lançamento encontrado." };
		}

		const linkedAttachments = await db
			.select({ id: attachments.id, fileKey: attachments.fileKey })
			.from(transactionAttachments)
			.innerJoin(
				attachments,
				eq(transactionAttachments.attachmentId, attachments.id),
			)
			.where(inArray(transactionAttachments.transactionId, targetIds));

		await db
			.delete(transactions)
			.where(
				and(
					inArray(transactions.id, targetIds),
					eq(transactions.userId, dataOwnerUserId),
				),
			);

		await cleanupAttachmentsAfterTransactionDelete(
			linkedAttachments,
			dataOwnerUserId,
		);

		await syncRecurrenceAfterScopedDelete(
			dataOwnerUserId,
			existing,
			data.scope,
			targetRows,
		);

		revalidate(user.id);
		return { success: true, message: successMessage };
	} catch (error) {
		return handleActionError(error);
	}
}

/**
 * Recorrência sem fim editada "daqui para frente" (ou inteira): grava o
 * lançamento editado como modelo da série, para que os meses gerados depois
 * venham com os valores novos (valor, conta, cartão, categoria, nome,
 * anotação e dia; a forma de pagamento acompanha a do lançamento editado).
 */
async function refreshRecurringTemplate(
	dataOwnerUserId: string,
	existing: {
		seriesId: string | null;
		condition: string;
		recurrenceCount: number | null;
		payerId: string | null;
	},
	editedId: string,
) {
	if (!isOpenRecurrence(existing)) return;

	const edited = await db.query.transactions.findFirst({
		where: and(
			eq(transactions.id, editedId),
			eq(transactions.userId, dataOwnerUserId),
		),
	});
	if (!edited) return;

	await setRecurringSeriesTemplate(
		dataOwnerUserId,
		existing.seriesId,
		existing.payerId,
		{
			...buildTemplateFromTransaction(edited),
			payerId: edited.payerId,
		},
	);
}

export async function updateTransactionBulkAction(
	input: UpdateBulkInput,
): Promise<ActionResult> {
	try {
		const user = await getUser();
		const { dataOwnerUserId } = await assertFinancialEditAccess(user.id);
		const data = updateBulkSchema.parse(input);

		const ownershipError = await validateAllOwnership(user.id, {
			payerId: data.payerId,
			categoryId: data.categoryId,
			accountId: data.accountId,
			cardId: data.cardId,
		});
		if (ownershipError) {
			return { success: false, error: ownershipError };
		}

		const existing = await db.query.transactions.findFirst({
			columns: {
				id: true,
				name: true,
				seriesId: true,
				period: true,
				condition: true,
				transactionType: true,
				paymentMethod: true,
				purchaseDate: true,
				payerId: true,
				cardId: true,
				note: true,
				recurrenceCount: true,
			},
			where: and(
				eq(transactions.id, data.id),
				eq(transactions.userId, dataOwnerUserId),
			),
		});

		if (!existing) {
			return { success: false, error: "Lançamento não encontrado." };
		}

		if (!existing.seriesId) {
			return {
				success: false,
				error: "Este lançamento não faz parte de uma série.",
			};
		}

		if (isProtectedTransaction(existing)) {
			return {
				success: false,
				error: "Lançamentos protegidos não podem ser atualizados em massa.",
			};
		}

		const baseUpdatePayload: Record<string, unknown> = {
			name: data.name,
			categoryId: data.categoryId ?? null,
			note: data.note ?? null,
			// "period" atualiza todos os pagadores do mês — preserva o payerId de cada linha
			...(data.scope !== "period" && { payerId: data.payerId ?? null }),
			accountId: data.accountId ?? null,
			cardId: data.cardId ?? null,
			...(data.isSettled !== undefined && { isSettled: data.isSettled }),
		};

		if (data.amount !== undefined) {
			const amountSign: 1 | -1 =
				existing.transactionType === "Despesa" ? -1 : 1;
			const amountCents = Math.round(Math.abs(data.amount) * 100);
			baseUpdatePayload.amount = centsToDecimalString(amountCents * amountSign);
		}

		const hasDueDateUpdate = data.dueDate !== undefined;
		const hasBoletoPaymentDateUpdate = data.boletoPaymentDate !== undefined;
		const hasPurchaseDateUpdate = data.purchaseDate !== undefined;
		const hasPeriodUpdate = data.period !== undefined;

		const baseDueDate =
			hasDueDateUpdate && data.dueDate
				? parseLocalDateString(data.dueDate)
				: hasDueDateUpdate
					? null
					: undefined;

		const baseBoletoPaymentDate =
			hasBoletoPaymentDateUpdate && data.boletoPaymentDate
				? parseLocalDateString(data.boletoPaymentDate)
				: hasBoletoPaymentDateUpdate
					? null
					: undefined;
		const referencePurchaseDate = existing.purchaseDate ?? null;
		const basePurchaseDate =
			hasPurchaseDateUpdate && data.purchaseDate
				? parseLocalDateString(data.purchaseDate)
				: undefined;
		const basePeriod = hasPeriodUpdate ? data.period : undefined;
		const targetCardId = data.cardId ?? existing.cardId ?? null;

		const buildDueDateForRecord = (recordPurchaseDate: Date | null) => {
			if (!hasDueDateUpdate) {
				return undefined;
			}

			if (!baseDueDate) {
				return null;
			}

			if (!referencePurchaseDate || !recordPurchaseDate) {
				return baseDueDate;
			}

			const monthDiff =
				(recordPurchaseDate.getFullYear() -
					referencePurchaseDate.getFullYear()) *
					12 +
				(recordPurchaseDate.getMonth() - referencePurchaseDate.getMonth());

			return addMonthsToDate(baseDueDate, monthDiff);
		};

		const buildPurchaseDateForRecord = (record: {
			purchaseDate: Date | null;
			period: string;
		}) => {
			if (!basePurchaseDate) {
				return undefined;
			}

			if (existing.condition === "Recorrente" && existing.period) {
				const offset = getPeriodOffset(existing.period, record.period);
				return addMonthsToDate(basePurchaseDate, offset);
			}

			return basePurchaseDate;
		};

		const buildPeriodForRecord = (record: { period: string }) => {
			if (!basePeriod) {
				return undefined;
			}

			if (existing.period) {
				const offset = getPeriodOffset(existing.period, record.period);
				return addMonthsToPeriod(basePeriod, offset);
			}

			return basePeriod;
		};

		const serializeDateKey = (value: Date | null | undefined) => {
			if (value === undefined) {
				return "undefined";
			}
			if (value === null) {
				return "null";
			}
			return String(value.getTime());
		};

		const ensureTargetInvoicesAreOpen = async (
			records: Array<{ period: string }>,
		) => {
			if (
				existing.paymentMethod !== "Cartão de crédito" ||
				!targetCardId ||
				(!hasPurchaseDateUpdate &&
					!hasPeriodUpdate &&
					data.cardId === undefined)
			) {
				return null;
			}

			const movedPeriods = new Set<string>();

			for (const record of records) {
				const targetPeriodForRecord =
					buildPeriodForRecord(record) ?? record.period;
				const cardChanged = targetCardId !== existing.cardId;
				const periodChanged = targetPeriodForRecord !== record.period;

				if (cardChanged || periodChanged) {
					movedPeriods.add(targetPeriodForRecord);
				}
			}

			if (movedPeriods.size === 0) {
				return null;
			}

			const paidPeriods = await getPaidInvoicePeriods(
				dataOwnerUserId,
				targetCardId,
				[...movedPeriods],
			);

			if (paidPeriods.length === 0) {
				return null;
			}

			return `As faturas dos meses ${formatPaidInvoicePeriods(
				paidPeriods,
			)} já estão pagas. Desfaça o pagamento antes de mover este lançamento.`;
		};

		const applyUpdates = async (
			records: Array<{ id: string; purchaseDate: Date | null; period: string }>,
		) => {
			if (records.length === 0) {
				return;
			}

			const groupedPayloads = new Map<
				string,
				{
					ids: string[];
					payload: Record<string, unknown>;
				}
			>();

			for (const record of records) {
				const dueDateForRecord = buildDueDateForRecord(record.purchaseDate);
				const purchaseDateForRecord = buildPurchaseDateForRecord(record);
				const periodForRecord = buildPeriodForRecord(record);
				const perRecordPayload: Record<string, unknown> = {
					...baseUpdatePayload,
				};

				if (purchaseDateForRecord !== undefined) {
					perRecordPayload.purchaseDate = purchaseDateForRecord;
				}

				if (periodForRecord !== undefined) {
					perRecordPayload.period = periodForRecord;
				}

				if (dueDateForRecord !== undefined) {
					perRecordPayload.dueDate = dueDateForRecord;
				}

				if (hasBoletoPaymentDateUpdate) {
					perRecordPayload.boletoPaymentDate = baseBoletoPaymentDate ?? null;
				}

				const groupKey = [
					serializeDateKey(purchaseDateForRecord),
					periodForRecord ?? "undefined",
					serializeDateKey(dueDateForRecord),
					serializeDateKey(
						hasBoletoPaymentDateUpdate
							? (baseBoletoPaymentDate ?? null)
							: undefined,
					),
				].join("|");

				const group = groupedPayloads.get(groupKey);
				if (group) {
					group.ids.push(record.id);
					continue;
				}

				groupedPayloads.set(groupKey, {
					ids: [record.id],
					payload: perRecordPayload,
				});
			}

			await db.transaction(async (tx: typeof db) => {
				for (const group of groupedPayloads.values()) {
					await tx
						.update(transactions)
						.set(group.payload)
						.where(
							and(
								inArray(transactions.id, group.ids),
								eq(transactions.userId, dataOwnerUserId),
							),
						);
				}
			});
		};

		if (data.scope === "current") {
			const currentRecords = [
				{
					id: data.id,
					purchaseDate: existing.purchaseDate ?? null,
					period: existing.period,
				},
			];
			const invoiceError = await ensureTargetInvoicesAreOpen(currentRecords);
			if (invoiceError) {
				return { success: false, error: invoiceError };
			}

			await applyUpdates(currentRecords);

			revalidate(user.id);
			return { success: true, message: "Lançamento atualizado com sucesso." };
		}

		if (data.scope === "period") {
			if (!existing.period) {
				return {
					success: false,
					error: "Período do lançamento não encontrado.",
				};
			}

			const periodLancamentos = await db.query.transactions.findMany({
				columns: { id: true, purchaseDate: true, period: true },
				where: and(
					eq(transactions.seriesId, existing.seriesId),
					eq(transactions.userId, dataOwnerUserId),
					eq(transactions.period, existing.period),
				),
				orderBy: asc(transactions.purchaseDate),
			});

			const invoiceError = await ensureTargetInvoicesAreOpen(periodLancamentos);
			if (invoiceError) {
				return { success: false, error: invoiceError };
			}

			await applyUpdates(
				periodLancamentos.map((item: (typeof periodLancamentos)[number]) => ({
					id: item.id,
					purchaseDate: item.purchaseDate ?? null,
					period: item.period,
				})),
			);

			revalidate(user.id);
			return {
				success: true,
				message: "Todos os lançamentos do período foram atualizados.",
			};
		}

		const payerIdFilter = existing.payerId
			? eq(transactions.payerId, existing.payerId)
			: isNull(transactions.payerId);

		if (data.scope === "future") {
			const futureLancamentos = await db.query.transactions.findMany({
				columns: {
					id: true,
					purchaseDate: true,
					period: true,
				},
				where: and(
					eq(transactions.seriesId, existing.seriesId),
					eq(transactions.userId, dataOwnerUserId),
					sql`${transactions.period} >= ${existing.period}`,
					payerIdFilter,
				),
				orderBy: asc(transactions.purchaseDate),
			});

			const invoiceError = await ensureTargetInvoicesAreOpen(futureLancamentos);
			if (invoiceError) {
				return { success: false, error: invoiceError };
			}

			await applyUpdates(
				futureLancamentos.map((item: (typeof futureLancamentos)[number]) => ({
					id: item.id,
					purchaseDate: item.purchaseDate ?? null,
					period: item.period,
				})),
			);

			await refreshRecurringTemplate(dataOwnerUserId, existing, data.id);

			revalidate(user.id);
			return {
				success: true,
				message: "Lançamentos atualizados com sucesso.",
			};
		}

		if (data.scope === "all") {
			const allLancamentos = await db.query.transactions.findMany({
				columns: {
					id: true,
					purchaseDate: true,
					period: true,
				},
				where: and(
					eq(transactions.seriesId, existing.seriesId),
					eq(transactions.userId, dataOwnerUserId),
					payerIdFilter,
				),
				orderBy: asc(transactions.purchaseDate),
			});

			const invoiceError = await ensureTargetInvoicesAreOpen(allLancamentos);
			if (invoiceError) {
				return { success: false, error: invoiceError };
			}

			await applyUpdates(
				allLancamentos.map((item: (typeof allLancamentos)[number]) => ({
					id: item.id,
					purchaseDate: item.purchaseDate ?? null,
					period: item.period,
				})),
			);

			await refreshRecurringTemplate(dataOwnerUserId, existing, data.id);

			revalidate(user.id);
			return {
				success: true,
				message: "Todos os lançamentos da série foram atualizados.",
			};
		}

		return { success: false, error: "Escopo de ação inválido." };
	} catch (error) {
		return handleActionError(error);
	}
}

export async function createMassTransactionsAction(
	input: MassAddInput,
): Promise<ActionResult<{ ids: string[] }>> {
	try {
		const user = await getUser();
		const { dataOwnerUserId } = await assertFinancialEditAccess(user.id);
		const data = massAddSchema.parse(input);

		const uniquePayerIds = new Set<string>();
		const uniqueCategoryIds = new Set<string>();
		for (const transaction of data.transactions) {
			if (transaction.payerId) uniquePayerIds.add(transaction.payerId);
			if (transaction.categoryId) uniqueCategoryIds.add(transaction.categoryId);
		}

		const [ownedAccountIds, ownedCardIds, ownedPayerIds, ownedCategoryIds] =
			await Promise.all([
				fetchOwnedAccountIds(user.id, [data.fixedFields.accountId]),
				fetchOwnedCardIds(user.id, [data.fixedFields.cardId]),
				fetchOwnedPayerIds(user.id, [...uniquePayerIds]),
				fetchOwnedCategoryIds(user.id, [...uniqueCategoryIds]),
			]);

		if (
			data.fixedFields.accountId &&
			!ownedAccountIds.has(data.fixedFields.accountId)
		) {
			return { success: false, error: "Conta não encontrada." };
		}
		if (data.fixedFields.cardId && !ownedCardIds.has(data.fixedFields.cardId)) {
			return { success: false, error: "Cartão não encontrado." };
		}

		const invalidPayers = new Set(
			[...uniquePayerIds].filter((id) => !ownedPayerIds.has(id)),
		);
		const invalidCategories = new Set(
			[...uniqueCategoryIds].filter((id) => !ownedCategoryIds.has(id)),
		);

		for (let i = 0; i < data.transactions.length; i++) {
			const transaction = data.transactions[i];
			if (transaction.payerId && invalidPayers.has(transaction.payerId)) {
				return {
					success: false,
					error: `Pessoa não encontrado na transação ${i + 1}.`,
				};
			}
			if (
				transaction.categoryId &&
				invalidCategories.has(transaction.categoryId)
			) {
				return {
					success: false,
					error: `Categoria não encontrada na transação ${i + 1}.`,
				};
			}
		}

		const defaultTransactionType = TRANSACTION_TYPES[0];
		const defaultCondition = TRANSACTION_CONDITIONS[0];
		const defaultPaymentMethod = PAYMENT_METHODS[0];

		const allRecords: TransactionInsert[] = [];
		const notificationData: Array<{
			payerId: string | null;
			name: string | null;
			amount: string | null;
			transactionType: string | null;
			paymentMethod: string | null;
			condition: string | null;
			purchaseDate: Date | null;
			period: string | null;
			note: string | null;
		}> = [];

		for (const transaction of data.transactions) {
			const transactionType =
				data.fixedFields.transactionType ?? defaultTransactionType;
			const condition = data.fixedFields.condition ?? defaultCondition;
			const paymentMethod =
				data.fixedFields.paymentMethod ?? defaultPaymentMethod;
			const payerId = transaction.payerId ?? null;
			const accountId =
				paymentMethod === "Cartão de crédito"
					? null
					: (data.fixedFields.accountId ?? null);
			const cardId =
				paymentMethod === "Cartão de crédito"
					? (data.fixedFields.cardId ?? null)
					: null;
			const categoryId = transaction.categoryId ?? null;

			const period =
				data.fixedFields.period ?? resolvePeriod(transaction.purchaseDate);
			const purchaseDate = parseLocalDateString(transaction.purchaseDate);
			const amountSign: 1 | -1 = transactionType === "Despesa" ? -1 : 1;
			const totalCents = Math.round(Math.abs(transaction.amount) * 100);
			const amount = centsToDecimalString(totalCents * amountSign);
			const isSettled = paymentMethod === "Cartão de crédito" ? null : false;

			const record: TransactionInsert = {
				name: transaction.name,
				purchaseDate,
				period,
				transactionType,
				amount,
				condition,
				paymentMethod,
				payerId,
				accountId,
				cardId,
				categoryId,
				note: null,
				installmentCount: null,
				recurrenceCount: null,
				currentInstallment: null,
				isSettled,
				isDivided: false,
				dueDate: null,
				boletoPaymentDate: null,
				userId: dataOwnerUserId,
				seriesId: null,
			};

			allRecords.push(record);

			notificationData.push({
				payerId,
				name: transaction.name,
				amount,
				transactionType,
				paymentMethod,
				condition,
				purchaseDate,
				period,
				note: null,
			});
		}

		if (!allRecords.length) {
			throw new Error("Não foi possível criar os lançamentos solicitados.");
		}

		const inserted = await db.transaction(async (tx: typeof db) => {
			return tx
				.insert(transactions)
				.values(allRecords)
				.returning({ id: transactions.id });
		});

		const notificationEntries = buildEntriesByPayer(notificationData);

		if (notificationEntries.size > 0) {
			await sendPayerAutoEmails({
				userLabel: resolveUserLabel(user),
				action: "created",
				entriesByPayer: notificationEntries,
			});
		}

		revalidate(user.id);

		const count = inserted.length;
		return {
			success: true,
			message: `${count} ${
				count === 1 ? "lançamento criado" : "lançamentos criados"
			} com sucesso.`,
			data: { ids: inserted.map((row) => row.id) },
		};
	} catch (error) {
		return handleActionError(error) as ActionResult<{ ids: string[] }>;
	}
}

export async function deleteMultipleTransactionsAction(
	input: DeleteMultipleInput,
): Promise<ActionResult> {
	try {
		const user = await getUser();
		const { dataOwnerUserId } = await assertFinancialEditAccess(user.id);
		const data = deleteMultipleSchema.parse(input);

		const existing = await db.query.transactions.findMany({
			columns: {
				id: true,
				name: true,
				payerId: true,
				amount: true,
				transactionType: true,
				paymentMethod: true,
				condition: true,
				purchaseDate: true,
				period: true,
				note: true,
				seriesId: true,
				recurrenceCount: true,
			},
			where: and(
				inArray(transactions.id, data.ids),
				eq(transactions.userId, dataOwnerUserId),
			),
		});

		if (existing.length === 0) {
			return { success: false, error: "Nenhum lançamento encontrado." };
		}

		if (existing.some(isProtectedTransaction)) {
			return {
				success: false,
				error: "Lançamentos protegidos não podem ser removidos em massa.",
			};
		}

		const linkedAttachments = await db
			.select({ id: attachments.id, fileKey: attachments.fileKey })
			.from(transactionAttachments)
			.innerJoin(
				attachments,
				eq(transactionAttachments.attachmentId, attachments.id),
			)
			.where(inArray(transactionAttachments.transactionId, data.ids));

		await db
			.delete(transactions)
			.where(
				and(
					inArray(transactions.id, data.ids),
					eq(transactions.userId, dataOwnerUserId),
				),
			);

		await cleanupAttachmentsAfterTransactionDelete(
			linkedAttachments,
			dataOwnerUserId,
		);

		await syncOpenRecurrencesAfterDelete(dataOwnerUserId, existing);

		const notificationData = existing
			.filter(
				(
					item: (typeof existing)[number],
				): item is typeof item & {
					payerId: NonNullable<typeof item.payerId>;
				} => Boolean(item.payerId),
			)
			.map((item: (typeof existing)[number]) => ({
				payerId: item.payerId,
				name: item.name ?? null,
				amount: item.amount ?? null,
				transactionType: item.transactionType ?? null,
				paymentMethod: item.paymentMethod ?? null,
				condition: item.condition ?? null,
				purchaseDate: item.purchaseDate ?? null,
				period: item.period ?? null,
				note: item.note ?? null,
			}));

		if (notificationData.length > 0) {
			const notificationEntries = buildEntriesByPayer(notificationData);

			await sendPayerAutoEmails({
				userLabel: resolveUserLabel(user),
				action: "deleted",
				entriesByPayer: notificationEntries,
			});
		}

		revalidate(user.id);

		const count = existing.length;
		return {
			success: true,
			message: `${count} ${
				count === 1 ? "lançamento removido" : "lançamentos removidos"
			} com sucesso.`,
		};
	} catch (error) {
		return handleActionError(error);
	}
}
