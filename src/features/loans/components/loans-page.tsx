"use client";

import {
	RiAddLine,
	RiArrowDownLine,
	RiArrowUpLine,
	RiDeleteBin5Line,
	RiHandCoinLine,
	RiPencilLine,
} from "@remixicon/react";
import { useState, useTransition } from "react";
import { toast } from "sonner";
import {
	addLoanEntryAction,
	createLoanAction,
	deleteLoanAction,
	registerLoanPaymentAction,
	removeLoanMovementAction,
	updateLoanAction,
} from "@/features/loans/actions";
import type {
	LoanIncomeCandidate,
	LoansOverview,
	LoanView,
} from "@/features/loans/queries";
import { EmptyState } from "@/shared/components/feedback/empty-state";
import { Badge } from "@/shared/components/ui/badge";
import { Button } from "@/shared/components/ui/button";
import {
	Card,
	CardContent,
	CardHeader,
	CardTitle,
} from "@/shared/components/ui/card";
import { Checkbox } from "@/shared/components/ui/checkbox";
import { CurrencyInput } from "@/shared/components/ui/currency-input";
import { DatePicker } from "@/shared/components/ui/date-picker";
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
import { Progress } from "@/shared/components/ui/progress";
import {
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
} from "@/shared/components/ui/select";
import { Textarea } from "@/shared/components/ui/textarea";
import { formatCurrency } from "@/shared/utils/currency";
import { formatDateOnly, toLocalDateString } from "@/shared/utils/date";

type ActionOutcome =
	| { success: true; message: string }
	| { success: false; error: string };

function today() {
	return toLocalDateString(new Date()) ?? "";
}

function useRunAction() {
	const [pending, startTransition] = useTransition();
	const run = (action: () => Promise<ActionOutcome>, onDone?: () => void) =>
		startTransition(async () => {
			const result = await action();
			if (result.success) {
				toast.success(result.message);
				onDone?.();
			} else {
				toast.error(result.error);
			}
		});
	return { pending, run };
}

function money(value: number) {
	return formatCurrency(value);
}

function CandidateList({
	candidates,
	selected,
	onToggle,
}: {
	candidates: LoanIncomeCandidate[];
	selected: string[];
	onToggle: (id: string) => void;
}) {
	if (candidates.length === 0) {
		return (
			<p className="text-sm text-muted-foreground">
				Nenhum lançamento em “Empréstimo” sem vínculo.
			</p>
		);
	}
	return (
		<div className="max-h-56 space-y-1 overflow-y-auto rounded-md border p-2">
			{candidates.map((c) => (
				<label
					key={c.id}
					className="flex cursor-pointer items-center gap-3 rounded px-2 py-1.5 text-sm hover:bg-muted"
				>
					<Checkbox
						checked={selected.includes(c.id)}
						onCheckedChange={() => onToggle(c.id)}
					/>
					<span className="flex-1 truncate">
						{c.name}
						<span className="ml-2 text-xs text-muted-foreground">
							{formatDateOnly(c.date)}
							{c.accountName ? ` · ${c.accountName}` : ""}
						</span>
					</span>
					<span className="tabular-nums">{money(c.amount)}</span>
				</label>
			))}
		</div>
	);
}

function LoanFormDialog({
	open,
	onOpenChange,
	loan,
	candidates,
}: {
	open: boolean;
	onOpenChange: (open: boolean) => void;
	loan?: LoanView;
	candidates: LoanIncomeCandidate[];
}) {
	const [lender, setLender] = useState(loan?.lender ?? "");
	const [description, setDescription] = useState(loan?.description ?? "");
	const [note, setNote] = useState(loan?.note ?? "");
	const [selected, setSelected] = useState<string[]>([]);
	const { pending, run } = useRunAction();

	const submit = () =>
		run(
			() =>
				loan
					? updateLoanAction({
							id: loan.id,
							lender,
							description: description || null,
							note: note || null,
						})
					: createLoanAction({
							lender,
							description: description || null,
							note: note || null,
							incomeTransactionIds: selected,
						}),
			() => onOpenChange(false),
		);

	return (
		<Dialog open={open} onOpenChange={onOpenChange}>
			<DialogContent className="sm:max-w-lg">
				<DialogHeader>
					<DialogTitle>
						{loan ? "Editar empréstimo" : "Novo empréstimo"}
					</DialogTitle>
					<DialogDescription>
						Quem emprestou e de onde veio o dinheiro. O saldo devedor é a soma
						das entradas menos as baixas.
					</DialogDescription>
				</DialogHeader>
				<div className="space-y-4">
					<div className="space-y-2">
						<Label htmlFor="loan-lender">Credor</Label>
						<Input
							id="loan-lender"
							value={lender}
							onChange={(e) => setLender(e.target.value)}
							placeholder="Quem emprestou"
						/>
					</div>
					<div className="space-y-2">
						<Label htmlFor="loan-description">Descrição</Label>
						<Input
							id="loan-description"
							value={description}
							onChange={(e) => setDescription(e.target.value)}
							placeholder="Para que foi o dinheiro"
						/>
					</div>
					{!loan && (
						<div className="space-y-2">
							<Label>Entradas (lançamentos em “Empréstimo”)</Label>
							<CandidateList
								candidates={candidates}
								selected={selected}
								onToggle={(id) =>
									setSelected((prev) =>
										prev.includes(id)
											? prev.filter((x) => x !== id)
											: [...prev, id],
									)
								}
							/>
						</div>
					)}
					<div className="space-y-2">
						<Label htmlFor="loan-note">Anotação</Label>
						<Textarea
							id="loan-note"
							value={note}
							onChange={(e) => setNote(e.target.value)}
							rows={2}
						/>
					</div>
				</div>
				<DialogFooter>
					<Button variant="outline" onClick={() => onOpenChange(false)}>
						Cancelar
					</Button>
					<Button onClick={submit} disabled={pending || !lender.trim()}>
						Salvar
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

function PaymentDialog({
	loan,
	accountOptions,
	onClose,
}: {
	loan: LoanView;
	accountOptions: LoansOverview["accountOptions"];
	onClose: () => void;
}) {
	const [amount, setAmount] = useState(loan.outstanding.toFixed(2));
	const [date, setDate] = useState(today());
	const [accountId, setAccountId] = useState("");
	const [note, setNote] = useState("");
	const { pending, run } = useRunAction();

	const submit = () =>
		run(
			() =>
				registerLoanPaymentAction({
					loanId: loan.id,
					amount: Number(amount),
					date,
					accountId,
					note: note || null,
				}),
			onClose,
		);

	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<DialogContent className="sm:max-w-md">
				<DialogHeader>
					<DialogTitle>Dar baixa: {loan.lender}</DialogTitle>
					<DialogDescription>
						Cria a saída na conta escolhida (categoria “Pagamento de
						empréstimo”) e abate do saldo devedor de {money(loan.outstanding)}.
					</DialogDescription>
				</DialogHeader>
				<div className="space-y-4">
					<div className="grid grid-cols-2 gap-3">
						<div className="space-y-2">
							<Label>Valor</Label>
							<CurrencyInput value={amount} onValueChange={setAmount} />
						</div>
						<div className="space-y-2">
							<Label>Data</Label>
							<DatePicker value={date} onChange={setDate} />
						</div>
					</div>
					<div className="space-y-2">
						<Label>Conta de onde saiu</Label>
						<Select value={accountId} onValueChange={setAccountId}>
							<SelectTrigger className="w-full">
								<SelectValue placeholder="Escolha a conta" />
							</SelectTrigger>
							<SelectContent>
								{accountOptions.map((a) => (
									<SelectItem key={a.value} value={a.value}>
										{a.label}
									</SelectItem>
								))}
							</SelectContent>
						</Select>
					</div>
					<div className="space-y-2">
						<Label>Anotação</Label>
						<Input value={note} onChange={(e) => setNote(e.target.value)} />
					</div>
				</div>
				<DialogFooter>
					<Button variant="outline" onClick={onClose}>
						Cancelar
					</Button>
					<Button
						onClick={submit}
						disabled={pending || !accountId || !date || Number(amount) <= 0}
					>
						Dar baixa
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

function EntryDialog({
	loan,
	candidates,
	onClose,
}: {
	loan: LoanView;
	candidates: LoanIncomeCandidate[];
	onClose: () => void;
}) {
	const [selected, setSelected] = useState<string[]>([]);
	const [amount, setAmount] = useState("");
	const [date, setDate] = useState(today());
	const [note, setNote] = useState("");
	const { pending, run } = useRunAction();

	const submit = () =>
		run(async () => {
			if (selected.length > 0) {
				for (const transactionId of selected) {
					const result = await addLoanEntryAction({
						loanId: loan.id,
						transactionId,
					});
					if (!result.success) return result;
				}
				return { success: true, message: "Entradas vinculadas." };
			}
			return addLoanEntryAction({
				loanId: loan.id,
				amount: Number(amount),
				date,
				note: note || null,
			});
		}, onClose);

	const manual = selected.length === 0;

	return (
		<Dialog open onOpenChange={(open) => !open && onClose()}>
			<DialogContent className="sm:max-w-lg">
				<DialogHeader>
					<DialogTitle>Nova entrada: {loan.lender}</DialogTitle>
					<DialogDescription>
						Vincule um lançamento em “Empréstimo” ou registre um valor que não
						passou pelas suas contas (ex.: a pessoa pagou uma conta por você).
					</DialogDescription>
				</DialogHeader>
				<div className="space-y-4">
					<CandidateList
						candidates={candidates}
						selected={selected}
						onToggle={(id) =>
							setSelected((prev) =>
								prev.includes(id)
									? prev.filter((x) => x !== id)
									: [...prev, id],
							)
						}
					/>
					{manual && (
						<div className="space-y-3 rounded-md border p-3">
							<p className="text-sm font-medium">Ou registre à mão</p>
							<div className="grid grid-cols-2 gap-3">
								<div className="space-y-2">
									<Label>Valor</Label>
									<CurrencyInput value={amount} onValueChange={setAmount} />
								</div>
								<div className="space-y-2">
									<Label>Data</Label>
									<DatePicker value={date} onChange={setDate} />
								</div>
							</div>
							<div className="space-y-2">
								<Label>Anotação</Label>
								<Input value={note} onChange={(e) => setNote(e.target.value)} />
							</div>
						</div>
					)}
				</div>
				<DialogFooter>
					<Button variant="outline" onClick={onClose}>
						Cancelar
					</Button>
					<Button
						onClick={submit}
						disabled={pending || (manual && (Number(amount) <= 0 || !date))}
					>
						Registrar entrada
					</Button>
				</DialogFooter>
			</DialogContent>
		</Dialog>
	);
}

function LoanCard({
	loan,
	onEdit,
	onPay,
	onAddEntry,
}: {
	loan: LoanView;
	onEdit: () => void;
	onPay: () => void;
	onAddEntry: () => void;
}) {
	const { pending, run } = useRunAction();
	const settled = loan.status === "quitado";

	const removeMovement = (movementId: string, isPayment: boolean) => {
		const deleteTransaction =
			isPayment &&
			window.confirm(
				"Remover a baixa. Apagar também o lançamento de saída? (OK apaga, Cancelar mantém o lançamento)",
			);
		run(() => removeLoanMovementAction({ movementId, deleteTransaction }));
	};

	const removeLoan = () => {
		if (
			!window.confirm(
				`Remover o empréstimo de ${loan.lender}? Os lançamentos continuam nas contas.`,
			)
		)
			return;
		run(() => deleteLoanAction({ id: loan.id }));
	};

	return (
		<Card className="w-full">
			<CardHeader className="flex flex-row items-start justify-between gap-3">
				<div className="space-y-1">
					<CardTitle className="flex items-center gap-2 text-base">
						{loan.lender}
						<Badge variant={settled ? "secondary" : "outline"}>
							{settled ? "Quitado" : "Em aberto"}
						</Badge>
					</CardTitle>
					{loan.description && (
						<p className="text-sm text-muted-foreground">{loan.description}</p>
					)}
				</div>
				<div className="flex gap-1">
					<Button
						size="icon"
						variant="ghost"
						onClick={onEdit}
						aria-label="Editar"
					>
						<RiPencilLine className="size-4" />
					</Button>
					<Button
						size="icon"
						variant="ghost"
						onClick={removeLoan}
						disabled={pending}
						aria-label="Remover"
					>
						<RiDeleteBin5Line className="size-4" />
					</Button>
				</div>
			</CardHeader>
			<CardContent className="space-y-4">
				<div className="grid grid-cols-3 gap-3 text-sm">
					<div>
						<p className="text-muted-foreground">Pego</p>
						<p className="font-medium tabular-nums">{money(loan.borrowed)}</p>
					</div>
					<div>
						<p className="text-muted-foreground">Pago</p>
						<p className="font-medium tabular-nums">{money(loan.paid)}</p>
					</div>
					<div>
						<p className="text-muted-foreground">Falta</p>
						<p className="font-semibold tabular-nums">
							{money(loan.outstanding)}
						</p>
					</div>
				</div>
				<Progress value={Math.round(loan.progress * 100)} />

				<div className="divide-y rounded-md border text-sm">
					{loan.movements.length === 0 && (
						<p className="p-3 text-muted-foreground">Nenhum movimento ainda.</p>
					)}
					{loan.movements.map((m) => {
						const isPayment = m.kind === "pagamento";
						return (
							<div key={m.id} className="flex items-center gap-3 px-3 py-2">
								{isPayment ? (
									<RiArrowUpLine className="size-4 shrink-0 text-destructive" />
								) : (
									<RiArrowDownLine className="size-4 shrink-0 text-success" />
								)}
								<div className="min-w-0 flex-1">
									<p className="truncate">
										{isPayment ? "Baixa" : "Entrada"}
										{m.transactionName ? ` · ${m.transactionName}` : ""}
									</p>
									<p className="truncate text-xs text-muted-foreground">
										{formatDateOnly(m.date)}
										{m.accountName ? ` · ${m.accountName}` : ""}
										{!m.transactionId ? " · sem lançamento" : ""}
										{m.note ? ` · ${m.note}` : ""}
									</p>
								</div>
								<span className="tabular-nums">
									{isPayment ? "−" : "+"}
									{money(m.amount)}
								</span>
								<Button
									size="icon"
									variant="ghost"
									className="size-7"
									onClick={() => removeMovement(m.id, isPayment)}
									disabled={pending}
									aria-label="Remover movimento"
								>
									<RiDeleteBin5Line className="size-3.5" />
								</Button>
							</div>
						);
					})}
				</div>

				<div className="flex flex-wrap gap-2">
					<Button onClick={onPay} disabled={settled}>
						<RiHandCoinLine className="size-4" />
						Dar baixa
					</Button>
					<Button variant="outline" onClick={onAddEntry}>
						<RiAddLine className="size-4" />
						Nova entrada
					</Button>
				</div>
				{loan.note && (
					<p className="text-xs text-muted-foreground">{loan.note}</p>
				)}
			</CardContent>
		</Card>
	);
}

type DialogState =
	| { type: "create" }
	| { type: "edit"; loan: LoanView }
	| { type: "pay"; loan: LoanView }
	| { type: "entry"; loan: LoanView }
	| null;

export function LoansPage({ overview }: { overview: LoansOverview }) {
	const [dialog, setDialog] = useState<DialogState>(null);
	const { loans, incomeCandidates, accountOptions, totals } = overview;
	const open = loans.filter((l) => l.status === "aberto");
	const settled = loans.filter((l) => l.status === "quitado");
	const close = () => setDialog(null);

	return (
		<div className="w-full space-y-6">
			<div className="flex flex-wrap items-center justify-between gap-4">
				<div>
					<p className="text-sm text-muted-foreground">Saldo devedor</p>
					<p className="text-2xl font-semibold tabular-nums">
						{money(totals.outstanding)}
					</p>
					<p className="text-xs text-muted-foreground">
						{totals.openCount} empréstimo(s) em aberto
						{incomeCandidates.length > 0
							? ` · ${incomeCandidates.length} entrada(s) em “Empréstimo” sem vínculo`
							: ""}
					</p>
				</div>
				<Button onClick={() => setDialog({ type: "create" })}>
					<RiAddLine className="size-4" />
					Novo empréstimo
				</Button>
			</div>

			{loans.length === 0 ? (
				<EmptyState
					title="Nenhum empréstimo"
					description="Cadastre o dinheiro que alguém te emprestou e vá dando baixa conforme for pagando."
				/>
			) : (
				<>
					<div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
						{open.map((loan) => (
							<LoanCard
								key={loan.id}
								loan={loan}
								onEdit={() => setDialog({ type: "edit", loan })}
								onPay={() => setDialog({ type: "pay", loan })}
								onAddEntry={() => setDialog({ type: "entry", loan })}
							/>
						))}
					</div>
					{settled.length > 0 && (
						<div className="space-y-3">
							<h2 className="text-sm font-medium text-muted-foreground">
								Quitados
							</h2>
							<div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
								{settled.map((loan) => (
									<LoanCard
										key={loan.id}
										loan={loan}
										onEdit={() => setDialog({ type: "edit", loan })}
										onPay={() => setDialog({ type: "pay", loan })}
										onAddEntry={() => setDialog({ type: "entry", loan })}
									/>
								))}
							</div>
						</div>
					)}
				</>
			)}

			{(dialog?.type === "create" || dialog?.type === "edit") && (
				<LoanFormDialog
					key={dialog.type === "edit" ? dialog.loan.id : "new"}
					open
					onOpenChange={(o) => !o && close()}
					loan={dialog.type === "edit" ? dialog.loan : undefined}
					candidates={incomeCandidates}
				/>
			)}
			{dialog?.type === "pay" && (
				<PaymentDialog
					loan={dialog.loan}
					accountOptions={accountOptions}
					onClose={close}
				/>
			)}
			{dialog?.type === "entry" && (
				<EntryDialog
					loan={dialog.loan}
					candidates={incomeCandidates}
					onClose={close}
				/>
			)}
		</div>
	);
}
