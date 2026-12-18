"use client"

import { useEffect, useRef, useState } from "react"
import { Check, Pencil, RefreshCw } from "lucide-react"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { amountInter } from "@/lib/fonts"
import { cn } from "@/lib/utils"

/** Activity row auto-linked to a closed statement payment. */
export type CreditMatchedTransaction = {
  id: string
  dateLabel: string
  payee: string
  amount: number
}

/** One statement the Budget tab can clear into a card payment. */
export type CreditClearingStatement = {
  id: string
  cardLabel: string
  lastFour: string
  cycleLabel: string
  dueDateLabel?: string
  monthName: string
  lastCycleTotalSpend: number
  minDueFromIssuer: number
  availableReserve: number
  /** Issuer login URL from the card account in Compass Money. */
  payUrl?: string
  /** Set once Activity has matched a payment to this statement. */
  matchedTransaction?: CreditMatchedTransaction
}

export type RemainingReserveChoice = "leave" | "stash"

export type CreditClearingDraft = {
  reserveUsed: number
  fromMonthFunds: number
  fromStash: number
  remainingChoice: RemainingReserveChoice
}

/** Plan keeps the row due. Pending is the user's reminder that they sent the payment. */
export type CreditClearingSaveIntent =
  | "plan"
  | "pending"
  | "due"
  | "settle"
  | "undo-settle"

/** Header state. Paid = matched to Activity; settled = funding locked / money applied. */
export type CreditPaymentPlanStatus = "planned" | "pending" | "paid" | "settled"

export function roundCreditMoney(n: number) {
  return Math.round(n * 100) / 100
}

/**
 * Initial payment plan for a closed statement:
 * all reserves → top up from month funds to min due → then Stash if still short.
 * Caps month/stash draws to what's available for planning.
 */
export function initialCreditFundingToMinDue({
  availableReserve,
  minimumDue,
  availableMonthFunds,
  availableStash,
}: {
  availableReserve: number
  minimumDue: number
  availableMonthFunds: number
  availableStash: number
}): Pick<CreditClearingDraft, "reserveUsed" | "fromMonthFunds" | "fromStash"> {
  const reserveUsed = roundCreditMoney(Math.max(0, availableReserve))
  let need = roundCreditMoney(Math.max(0, roundCreditMoney(Math.max(0, minimumDue)) - reserveUsed))
  const fromMonthFunds = roundCreditMoney(Math.min(need, Math.max(0, availableMonthFunds)))
  need = roundCreditMoney(Math.max(0, need - fromMonthFunds))
  const fromStash = roundCreditMoney(Math.min(need, Math.max(0, availableStash)))
  return { reserveUsed, fromMonthFunds, fromStash }
}

export function recommendedCreditClearing(
  statement: CreditClearingStatement,
  caps?: { availableMonthFunds?: number; availableStash?: number },
): CreditClearingDraft {
  const funding = initialCreditFundingToMinDue({
    availableReserve: statement.availableReserve,
    minimumDue: statement.minDueFromIssuer,
    availableMonthFunds: caps?.availableMonthFunds ?? 0,
    availableStash: caps?.availableStash ?? 0,
  })
  return {
    ...funding,
    remainingChoice: "leave",
  }
}

export function clearingPayment(draft: Pick<CreditClearingDraft, "reserveUsed" | "fromMonthFunds" | "fromStash">) {
  return roundCreditMoney(draft.reserveUsed + draft.fromMonthFunds + draft.fromStash)
}

function fmtMoney(n: number) {
  return n.toLocaleString("en-US", { style: "currency", currency: "USD" })
}

function statementCloseLabel(cycleLabel: string) {
  const parts = cycleLabel.split("-").map((part) => part.trim()).filter(Boolean)
  return parts[parts.length - 1] || cycleLabel
}

function cardPillClass(cardLabel: string) {
  const key = cardLabel.trim().toLowerCase()
  if (key.includes("visa")) return "border-sky-300/80 bg-sky-50 text-sky-900"
  if (key.includes("master")) return "border-rose-300/70 bg-rose-50 text-rose-900"
  if (key.includes("discover")) return "border-orange-300/80 bg-orange-50 text-orange-950"
  if (key.includes("amex") || key.includes("american")) return "border-slate-400/70 bg-slate-100 text-slate-800"
  return "border-slate-300/80 bg-stone-50 text-slate-800"
}

function parseMoney(raw: string) {
  const cleaned = raw.replace(/[^0-9.]/g, "")
  if (cleaned === "" || cleaned === ".") return 0
  const n = Number(cleaned)
  if (!Number.isFinite(n)) return 0
  return roundCreditMoney(Math.max(0, n))
}

function draftAmount(value: number) {
  return value === 0 ? "" : value.toFixed(2)
}

function SaveAmountButton({ id, label }: { id: string; label: string }) {
  return (
    <button
      type="button"
      aria-label={label}
      onMouseDown={(event) => event.preventDefault()}
      onClick={() => {
        const field = document.getElementById(id)
        if (field instanceof HTMLInputElement) field.blur()
      }}
      className="cursor-pointer p-0 font-sans text-[11px] font-semibold text-[#0087D2] hover:text-[#006BB3] hover:underline"
    >
      Save
    </button>
  )
}

function DollarInput({
  id,
  value,
  disabled,
  onValue,
  label,
  autoFocus = false,
  allowBlank = false,
  onDismiss,
}: {
  id: string
  value: number | null
  disabled?: boolean
  onValue: (next: number | null) => void
  label: string
  autoFocus?: boolean
  allowBlank?: boolean
  onDismiss?: () => void
}) {
  const inputRef = useRef<HTMLInputElement>(null)
  const skipCommit = useRef(false)
  const textRef = useRef("")
  const [focused, setFocused] = useState(false)
  const [text, setText] = useState("")

  useEffect(() => {
    if (!autoFocus) return
    inputRef.current?.focus()
  }, [autoFocus])

  useEffect(() => {
    if (!focused) return
    inputRef.current?.select()
  }, [focused])

  const showDraft = (next: string) => {
    textRef.current = next
    setText(next)
  }

  return (
    <input
      ref={inputRef}
      id={id}
      data-credit-money=""
      inputMode="decimal"
      aria-label={label}
      disabled={disabled}
      value={focused ? text : value == null ? "" : fmtMoney(value)}
      onFocus={() => {
        setFocused(true)
        showDraft(value == null ? "" : draftAmount(value))
      }}
      onMouseUp={(event) => event.preventDefault()}
      onBlur={() => {
        setFocused(false)
        if (skipCommit.current) {
          skipCommit.current = false
          return
        }
        const raw = textRef.current.trim()
        if (allowBlank && (raw === "" || raw === ".")) {
          onValue(null)
          return
        }
        onValue(parseMoney(raw))
      }}
      onKeyDown={(event) => {
        if (event.key === "Enter") {
          event.preventDefault()
          event.currentTarget.blur()
        }
        if (event.key === "Escape") {
          skipCommit.current = true
          onDismiss?.()
          event.currentTarget.blur()
        }
      }}
      onChange={(event) => {
        showDraft(event.target.value)
      }}
      className={cn(
        "w-[5.75rem] rounded-[2px] border border-slate-300 bg-white px-2 py-1 text-right text-[13px] font-medium tabular-nums text-slate-800 outline-none focus:border-[#0087D2]",
        amountInter.className,
        disabled && "cursor-not-allowed bg-stone-100 text-slate-500",
      )}
    />
  )
}

function normalizePayUrl(raw: string) {
  const trimmed = raw.trim()
  if (!trimmed) return ""
  if (/^https?:\/\//i.test(trimmed)) return trimmed
  return `https://${trimmed}`
}

export function cardPayKey(statement: Pick<CreditClearingStatement, "cardLabel" | "lastFour">) {
  return `${statement.cardLabel.trim().toLowerCase()}:${statement.lastFour}`
}

export function CreditPaymentClearingModal({
  statement,
  open,
  onOpenChange,
  saved,
  status = "planned",
  allowUndoSettle = true,
  onSave,
  onSavePayUrl,
}: {
  statement: CreditClearingStatement | null
  open: boolean
  onOpenChange: (open: boolean) => void
  saved?: CreditClearingDraft | null
  status?: CreditPaymentPlanStatus
  /** False after month rollover — corrections go through admin, not Undo. */
  allowUndoSettle?: boolean
  onSave: (draft: CreditClearingDraft, intent: CreditClearingSaveIntent) => void
  onSavePayUrl?: (cardKey: string, url: string) => void
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="gap-0 rounded-[2px] border border-slate-300 bg-white p-0 shadow-none sm:max-w-lg"
        showCloseButton
        onEscapeKeyDown={(event) => {
          const active = document.activeElement
          if (active instanceof HTMLInputElement && active.hasAttribute("data-credit-money")) {
            event.preventDefault()
          }
        }}
      >
        {statement ? (
          <ClearingForm
            key={`${statement.id}:${open ? "open" : "closed"}:${saved ? "saved" : "new"}:${status}`}
            statement={statement}
            saved={saved ?? null}
            status={status}
            allowUndoSettle={allowUndoSettle}
            onClose={() => onOpenChange(false)}
            onSave={(draft, intent) => {
              onSave(draft, intent)
              if (intent === "plan" || intent === "settle") onOpenChange(false)
            }}
            onSavePayUrl={onSavePayUrl}
          />
        ) : null}
      </DialogContent>
    </Dialog>
  )
}

type SourceEdit = "reserve" | "month" | "stash" | null

function openingSources(statement: CreditClearingStatement, saved: CreditClearingDraft | null) {
  if (!saved) {
    return {
      reserveAmount: roundCreditMoney(statement.availableReserve),
      monthAmount: null as number | null,
      stashAmount: null as number | null,
    }
  }
  return {
    reserveAmount: roundCreditMoney(Math.min(Math.max(0, saved.reserveUsed), statement.availableReserve)),
    monthAmount: saved.fromMonthFunds > 0 ? roundCreditMoney(saved.fromMonthFunds) : null,
    stashAmount: saved.fromStash > 0 ? roundCreditMoney(saved.fromStash) : null,
  }
}

function ClearingForm({
  statement,
  saved,
  status,
  allowUndoSettle,
  onClose,
  onSave,
  onSavePayUrl,
}: {
  statement: CreditClearingStatement
  saved: CreditClearingDraft | null
  status: CreditPaymentPlanStatus
  allowUndoSettle: boolean
  onClose: () => void
  onSave: (draft: CreditClearingDraft, intent: CreditClearingSaveIntent) => void
  onSavePayUrl?: (cardKey: string, url: string) => void
}) {
  const opening = openingSources(statement, saved)
  const newPurchases = statement.lastCycleTotalSpend
  const [reserveAmount, setReserveAmount] = useState(opening.reserveAmount)
  const [monthAmount, setMonthAmount] = useState<number | null>(opening.monthAmount)
  const [stashAmount, setStashAmount] = useState<number | null>(opening.stashAmount)
  const [editing, setEditing] = useState<SourceEdit>(null)
  const [payUrl, setPayUrl] = useState(statement.payUrl?.trim() ?? "")
  const [editingPayUrl, setEditingPayUrl] = useState(false)
  const [payUrlDraft, setPayUrlDraft] = useState("")
  const [confirmingSettle, setConfirmingSettle] = useState(false)
  const [confirmingUndoSettle, setConfirmingUndoSettle] = useState(false)

  const remainingReserve = roundCreditMoney(Math.max(0, statement.availableReserve - reserveAmount))
  const reserveHeldBack = remainingReserve > 0
  const fromMonthFunds = reserveHeldBack ? 0 : monthAmount ?? 0
  const fromStash = reserveHeldBack ? 0 : stashAmount ?? 0
  const payment = clearingPayment({ reserveUsed: reserveAmount, fromMonthFunds, fromStash })
  const appliedToPurchases = roundCreditMoney(Math.min(payment, Math.max(0, newPurchases)))
  const appliedToBalance = roundCreditMoney(Math.max(0, payment - Math.max(0, newPurchases)))
  const purchasesCovered = payment + 0.001 >= newPurchases
  const unpaidPurchases = roundCreditMoney(Math.max(0, newPurchases - payment))
  const minDue = statement.minDueFromIssuer
  const belowMinimum = minDue > 0 && payment + 0.001 < minDue
  const nothingToSave = payment <= 0
  const planLocked = status === "pending" || status === "settled"
  const isPaid = status === "paid"
  const isSettled = status === "settled"
  const matched = statement.matchedTransaction
  const matchedAmount = matched ? roundCreditMoney(matched.amount) : null
  const planMatchesTxn =
    matchedAmount != null && Math.abs(payment - matchedAmount) < 0.005

  const draft = (): CreditClearingDraft => ({
    reserveUsed: reserveAmount,
    fromMonthFunds,
    fromStash,
    remainingChoice: remainingReserve > 0 ? "stash" : "leave",
  })

  const moneyClass = cn(
    "block w-full text-right text-[13px] font-medium tabular-nums text-slate-800",
    amountInter.className,
  )

  return (
    <>
      <DialogHeader className="gap-2 border-b border-slate-200 bg-white px-4 py-3 pr-12 text-left">
        <div className="flex items-center justify-between gap-3">
          <DialogTitle className="flex min-w-0 items-center gap-1.5 font-sans text-[15px] font-bold tracking-tight text-slate-700">
            <span className="shrink-0">Credit Card Payment</span>
            <span className="mx-1 shrink-0 font-normal text-slate-300" aria-hidden>
              |
            </span>
            <span className="truncate text-[13px] font-semibold text-slate-800">{statement.cardLabel}</span>
            <span
              className={cn(
                "inline-flex h-4 shrink-0 items-center rounded-[2px] border px-1 text-[10px] font-medium tabular-nums leading-none",
                amountInter.className,
                cardPillClass(statement.cardLabel),
              )}
            >
              {statement.lastFour}
            </span>
          </DialogTitle>
          <span
            className={cn(
              "font-mono text-[10px] font-semibold uppercase tracking-wide",
              status === "settled"
                ? "text-slate-500"
                : status === "paid"
                  ? "text-emerald-700"
                  : status === "pending"
                    ? "text-orange-700/90"
                    : "text-slate-400",
            )}
          >
            {status === "settled"
              ? "Settled"
              : status === "paid"
                ? "Paid"
                : status === "pending"
                  ? "Payment Pending"
                  : "Payment Due"}
          </span>
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-baseline gap-x-2 gap-y-0.5 font-sans">
          <p className="text-[12px] text-slate-500">{statementCloseLabel(statement.cycleLabel)} Statement</p>
          <span className="text-[12px] text-slate-500">Due</span>
          <span className={cn("text-right text-[12px] font-medium tabular-nums text-slate-800", amountInter.className)}>
            {statement.dueDateLabel ?? "—"}
          </span>
          <p className="text-[12px] text-slate-700">
            New Purchases{" "}
            <span className={cn("tabular-nums font-medium text-slate-800", amountInter.className)}>
              {fmtMoney(newPurchases)}
            </span>
          </p>
          <span className="text-[12px] text-slate-500">Min due</span>
          <span className={cn("text-right text-[12px] tabular-nums text-slate-700", amountInter.className)}>
            {fmtMoney(statement.minDueFromIssuer)}
          </span>
        </div>
      </DialogHeader>

      <div className="space-y-3 bg-white px-4 py-3 font-sans">
        <section className="overflow-hidden rounded-[2px] border border-sky-200 bg-slate-50">
          <h3 className="border-b border-sky-200 bg-sky-100/80 px-3 py-2 text-[13px] font-semibold text-[#0087D2]">
            Payment Plan
          </h3>
          <div className="px-3 py-3">
          <div className="space-y-2.5">
            <div className="grid grid-cols-[minmax(0,1fr)_5.75rem_2.25rem] items-start gap-x-1.5">
              <div className="min-w-0">
                <span className="flex min-w-0 flex-wrap items-center gap-1.5 text-[14px] font-semibold text-slate-900">
                  Pay from Reserves
                  <span
                    className={cn(
                      "inline-flex items-center rounded-[2px] border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] font-medium leading-none tabular-nums text-slate-500",
                      amountInter.className,
                    )}
                  >
                    {fmtMoney(statement.availableReserve)} available
                  </span>
                </span>
                {reserveHeldBack ? (
                  <span
                    className={cn(
                      "mt-1 inline-flex items-center rounded-[2px] border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] font-medium leading-none tabular-nums text-slate-500",
                      amountInter.className,
                    )}
                  >
                    {fmtMoney(remainingReserve)} unused → Stash
                  </span>
                ) : null}
              </div>
              {editing === "reserve" && !planLocked ? (
                <DollarInput
                  id="cc-reserve"
                  autoFocus
                  label="Pay from Reserves"
                  value={reserveAmount}
                  onDismiss={() => setEditing(null)}
                  onValue={(next) => {
                    const amount = Math.min(statement.availableReserve, next ?? 0)
                    setReserveAmount(amount)
                    if (amount + 0.001 < statement.availableReserve) {
                      setMonthAmount(null)
                      setStashAmount(null)
                    }
                    setEditing(null)
                  }}
                />
              ) : (
                <span
                  className={cn(
                    "block w-full text-right text-[18px] font-semibold tabular-nums text-slate-950",
                    amountInter.className,
                  )}
                >
                  {fmtMoney(reserveAmount)}
                </span>
              )}
              <span className="flex w-full items-center gap-0.5 pt-1">
                {planLocked ? null : editing === "reserve" ? (
                  <SaveAmountButton id="cc-reserve" label="Save reserved funds" />
                ) : (
                  <button
                    type="button"
                    aria-label="Edit reserved funds"
                    onClick={() => setEditing("reserve")}
                    className="cursor-pointer p-0 text-[#0087D2] hover:text-[#006BB3]"
                  >
                    <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden />
                  </button>
                )}
                {!planLocked && reserveHeldBack && editing !== "reserve" ? (
                  <button
                    type="button"
                    aria-label="Restore reserved funds"
                    onClick={() => {
                      setReserveAmount(roundCreditMoney(statement.availableReserve))
                      setEditing(null)
                    }}
                    className="cursor-pointer p-0 text-slate-400 hover:text-slate-600"
                  >
                    <RefreshCw className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden />
                  </button>
                ) : null}
              </span>
            </div>

            <div className="mt-4 min-h-[4.75rem] space-y-2.5 pl-3">
              {reserveHeldBack ? null : (
                <>
                  <div className="grid grid-cols-[minmax(0,1fr)_5.75rem_2.25rem] items-center gap-x-1.5">
                    <span className="text-[13px] text-slate-700">Pay from {statement.monthName} Funds</span>
                    {editing === "month" && !planLocked ? (
                      <DollarInput
                        id="cc-month"
                        autoFocus
                        allowBlank
                        label={`Pay from ${statement.monthName} Funds`}
                        value={monthAmount}
                        onDismiss={() => setEditing(null)}
                        onValue={(next) => {
                          setMonthAmount(next != null && next > 0 ? next : null)
                          setEditing(null)
                        }}
                      />
                    ) : monthAmount != null ? (
                      <span className={moneyClass}>{fmtMoney(monthAmount)}</span>
                    ) : planLocked ? (
                      <span className={cn(moneyClass, "text-slate-400")}>{fmtMoney(0)}</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setEditing("month")}
                        className="cursor-pointer justify-self-end text-[12px] font-semibold text-[#0087D2] hover:underline"
                      >
                        + Add
                      </button>
                    )}
                    <span className="flex w-full items-center gap-0.5">
                      {planLocked ? null : editing === "month" ? (
                        <SaveAmountButton id="cc-month" label={`Save ${statement.monthName} Funds`} />
                      ) : monthAmount != null ? (
                        <button
                          type="button"
                          aria-label={`Edit ${statement.monthName} Funds`}
                          onClick={() => setEditing("month")}
                          className="cursor-pointer p-0 text-[#0087D2] hover:text-[#006BB3]"
                        >
                          <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden />
                        </button>
                      ) : null}
                      {!planLocked && monthAmount != null && editing !== "month" ? (
                        <button
                          type="button"
                          aria-label={`Remove ${statement.monthName} Funds`}
                          onClick={() => {
                            setMonthAmount(null)
                            setEditing(null)
                          }}
                          className="cursor-pointer p-0 text-[15px] leading-none text-slate-400 hover:text-slate-600"
                        >
                          ×
                        </button>
                      ) : null}
                    </span>
                  </div>

                  <div className="grid grid-cols-[minmax(0,1fr)_5.75rem_2.25rem] items-center gap-x-1.5">
                    <span className="text-[13px] text-slate-700">Pay from My Stash</span>
                    {editing === "stash" && !planLocked ? (
                      <DollarInput
                        id="cc-stash"
                        autoFocus
                        allowBlank
                        label="Pay from My Stash"
                        value={stashAmount}
                        onDismiss={() => setEditing(null)}
                        onValue={(next) => {
                          setStashAmount(next != null && next > 0 ? next : null)
                          setEditing(null)
                        }}
                      />
                    ) : stashAmount != null ? (
                      <span className={moneyClass}>{fmtMoney(stashAmount)}</span>
                    ) : planLocked ? (
                      <span className={cn(moneyClass, "text-slate-400")}>{fmtMoney(0)}</span>
                    ) : (
                      <button
                        type="button"
                        onClick={() => setEditing("stash")}
                        className="cursor-pointer justify-self-end text-[12px] font-semibold text-[#0087D2] hover:underline"
                      >
                        + Add
                      </button>
                    )}
                    <span className="flex w-full items-center gap-0.5">
                      {planLocked ? null : editing === "stash" ? (
                        <SaveAmountButton id="cc-stash" label="Save My Stash" />
                      ) : stashAmount != null ? (
                        <button
                          type="button"
                          aria-label="Edit My Stash"
                          onClick={() => setEditing("stash")}
                          className="cursor-pointer p-0 text-[#0087D2] hover:text-[#006BB3]"
                        >
                          <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden />
                        </button>
                      ) : null}
                      {!planLocked && stashAmount != null && editing !== "stash" ? (
                        <button
                          type="button"
                          aria-label="Remove My Stash"
                          onClick={() => {
                            setStashAmount(null)
                            setEditing(null)
                          }}
                          className="cursor-pointer p-0 text-[15px] leading-none text-slate-400 hover:text-slate-600"
                        >
                          ×
                        </button>
                      ) : null}
                    </span>
                  </div>
                </>
              )}
            </div>
          </div>

          <div className="mt-2 border-t border-sky-200 pt-2">
            <div className="grid grid-cols-[minmax(0,1fr)_5.75rem_2.25rem] items-baseline gap-x-1.5">
              <span className="text-[13px] font-semibold text-slate-800">Total Payment</span>
              <span className={cn("block text-right text-[22px] font-semibold leading-none tabular-nums text-slate-950", amountInter.className)}>
                {fmtMoney(payment)}
              </span>
              <span aria-hidden />
            </div>
            {belowMinimum ? (
              <p className="mt-1 whitespace-nowrap text-right text-[11px] leading-snug text-rose-700">
                Does not meet minimum due
              </p>
            ) : null}
          </div>
          </div>
        </section>

        <section
          className={cn(
            "overflow-hidden rounded-[2px] border bg-slate-50",
            purchasesCovered ? "border-emerald-200" : "border-orange-200",
          )}
        >
          <h3
            className={cn(
              "border-b px-3 py-2 text-[13px] font-semibold",
              purchasesCovered
                ? "border-emerald-200 bg-emerald-50 text-emerald-700"
                : "border-orange-200 bg-orange-50 text-orange-700/90",
            )}
          >
            How is my payment applied?
          </h3>
          <div className="px-3 py-3">
            {purchasesCovered ? (
              <>
                <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3">
                  <p className="flex min-w-0 items-center gap-1.5 text-[13px] leading-snug text-emerald-700">
                    Paying off new purchases in full
                    <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2.25} aria-hidden />
                  </p>
                  <span className={cn(moneyClass, "text-emerald-700")}>{fmtMoney(appliedToPurchases)}</span>
                </div>
                <div className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3">
                  <p className={cn("text-[13px]", appliedToBalance > 0 ? "text-slate-700" : "text-slate-400")}>
                    Paying down my balance.
                  </p>
                  <span className={cn(moneyClass, appliedToBalance <= 0 && "text-slate-400")}>
                    {fmtMoney(appliedToBalance)}
                  </span>
                </div>
              </>
            ) : (
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-start gap-x-3">
                <div className="min-w-0">
                  <p className="text-[13px] leading-snug text-orange-700/90">Paying toward new purchases</p>
                  <span
                    className={cn(
                      "mt-1 inline-flex items-center rounded-[2px] border border-orange-200 bg-white px-1.5 py-0.5 text-[11px] font-medium leading-none tabular-nums text-orange-700/90",
                      amountInter.className,
                    )}
                  >
                    {fmtMoney(unpaidPurchases)} stays on balance · may accrue interest
                  </span>
                </div>
                <span className={cn(moneyClass, "text-orange-700/90")}>{fmtMoney(appliedToPurchases)}</span>
              </div>
            )}
          </div>
        </section>

        {matched ? (
          <section
            className={cn(
              "overflow-hidden rounded-[2px] border bg-slate-50",
              planMatchesTxn ? "border-slate-200" : "border-orange-200",
            )}
          >
            <h3
              className={cn(
                "border-b px-3 py-2 text-[13px] font-semibold",
                planMatchesTxn
                  ? "border-slate-200 bg-slate-100/80 text-slate-600"
                  : "border-orange-200 bg-orange-50 text-orange-700/90",
              )}
            >
              Matched Transaction
            </h3>
            <div className="space-y-2 px-3 py-3">
              <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3">
                <div className="min-w-0">
                  <p className="text-[13px] font-semibold text-slate-800">{matched.payee}</p>
                  <p className="mt-0.5 text-[12px] text-slate-500">{matched.dateLabel}</p>
                </div>
                <span
                  className={cn(
                    "text-right text-[15px] font-semibold tabular-nums text-slate-900",
                    amountInter.className,
                  )}
                >
                  {fmtMoney(matched.amount)}
                </span>
              </div>
              {planMatchesTxn ? (
                <p className="flex items-center gap-1.5 text-[12px] font-medium text-emerald-700">
                  <Check className="h-3.5 w-3.5 shrink-0" strokeWidth={2.25} aria-hidden />
                  Plan matches the cleared transaction
                </p>
              ) : (
                <p className="text-[12px] leading-snug text-orange-700/90">
                  Edit the payment plan to match the cleared transaction.
                </p>
              )}
            </div>
          </section>
        ) : null}
      </div>

      {confirmingSettle ? (
        <div className="flex items-center justify-between gap-4 border-t border-slate-200 bg-white px-4 py-3 font-sans">
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-bold leading-snug text-[#0087D2]">
              Are you sure you want to SETTLE this payment?
            </p>
            <p className="mt-1 text-[12px] leading-snug text-slate-600">
              This locks the funding split and applies it to this statement.
            </p>
          </div>
          <div className="flex shrink-0 flex-col gap-1.5">
            <button
              type="button"
              onClick={() => setConfirmingSettle(false)}
              className="cursor-pointer rounded-[2px] border border-slate-600 bg-slate-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700"
            >
              No, Go Back
            </button>
            <button
              type="button"
              onClick={() => onSave(draft(), "settle")}
              className="cursor-pointer rounded-[2px] border border-[#0087D2] bg-[#0087D2] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#006BB3]"
            >
              Yes, Settle It
            </button>
          </div>
        </div>
      ) : confirmingUndoSettle ? (
        <div className="flex items-center justify-between gap-4 border-t border-slate-200 bg-white px-4 py-3 font-sans">
          <div className="min-w-0 flex-1">
            <p className="text-[13px] font-bold leading-snug text-red-600">
              Are you sure you want to UNDO this settlement?
            </p>
            <p className="mt-1 text-[12px] leading-snug text-slate-600">
              Funding unlocks so you can edit the plan again.
            </p>
          </div>
          <div className="flex shrink-0 flex-col gap-1.5">
            <button
              type="button"
              onClick={() => setConfirmingUndoSettle(false)}
              className="cursor-pointer rounded-[2px] border border-slate-600 bg-slate-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-slate-700"
            >
              No, Go Back
            </button>
            <button
              type="button"
              onClick={() => {
                setConfirmingUndoSettle(false)
                onSave(draft(), "undo-settle")
              }}
              className="cursor-pointer rounded-[2px] border-red-600 bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
            >
              Yes, Undo It
            </button>
          </div>
        </div>
      ) : isSettled ? (
        <div className="flex flex-col items-center gap-1 border-t border-slate-200 bg-white px-4 py-3 font-sans">
          <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-1">
            <p className="text-[13px] font-semibold leading-snug text-slate-700">
              This card payment has been settled.
            </p>
            {allowUndoSettle ? (
              <button
                type="button"
                onClick={() => setConfirmingUndoSettle(true)}
                className="cursor-pointer p-0 text-[13px] font-semibold text-slate-500 hover:text-slate-700 hover:underline"
              >
                Undo Settlement
              </button>
            ) : null}
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-[2px] border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-stone-50"
            >
              Close
            </button>
          </div>
          {!allowUndoSettle ? (
            <p className="text-center text-[11px] font-medium leading-snug text-slate-500">
              This month is closed. Corrections need an admin adjustment.
            </p>
          ) : null}
        </div>
      ) : (
      <div className="flex items-end justify-end gap-2 border-t border-slate-200 bg-white px-4 py-3">
        <button
          type="button"
          onClick={onClose}
          className="cursor-pointer rounded-[2px] border border-slate-300 bg-white px-3 py-1.5 font-sans text-xs font-semibold text-slate-600 hover:bg-stone-50"
        >
          {planLocked || isPaid ? "Close" : "Cancel"}
        </button>
        {isPaid ? (
          <div className="flex flex-col items-end gap-1">
            {!planMatchesTxn ? (
              <p className="text-[11px] font-medium leading-none text-orange-700/90">Plan mismatch</p>
            ) : null}
            <button
              type="button"
              onClick={() => setConfirmingSettle(true)}
              disabled={!planMatchesTxn || nothingToSave}
              className="cursor-pointer rounded-[2px] border border-[#0087D2] bg-[#0087D2] px-3 py-1.5 font-sans text-xs font-semibold text-white hover:bg-[#006BB3] disabled:cursor-not-allowed disabled:opacity-40"
            >
              Settle payment
            </button>
          </div>
        ) : planLocked ? null : (
          <button
            type="button"
            onClick={() => onSave(draft(), "plan")}
            disabled={nothingToSave}
            className="cursor-pointer rounded-[2px] border border-[#0087D2] bg-[#0087D2] px-3 py-1.5 font-sans text-xs font-semibold text-white hover:bg-[#006BB3] disabled:cursor-not-allowed disabled:opacity-40"
          >
            Save Payment Plan
          </button>
        )}
      </div>
      )}

      {isPaid || isSettled || confirmingSettle || confirmingUndoSettle ? null : planLocked ? (
        <div className="flex items-center justify-center gap-2 border-t border-slate-200 bg-slate-50 px-4 py-3 font-sans">
          <span className="text-[12px] font-semibold text-orange-700/90">Payment Pending</span>
          <button
            type="button"
            onClick={() => onSave(draft(), "due")}
            className="cursor-pointer p-0 text-[12px] font-semibold text-slate-500 hover:text-slate-700 hover:underline"
          >
            Undo
          </button>
        </div>
      ) : (
        <div className="flex items-start justify-between gap-6 border-t border-slate-200 bg-slate-50 px-4 py-3 font-sans">
          <div className="min-w-0 flex-1">
            <p className="text-[12px] font-semibold text-slate-800">Ready to Pay?</p>
            {payUrl ? (
              <p className="mt-0.5 text-[12px] leading-snug text-slate-600">
                Log in and pay at your credit card company{" "}
                <a
                  href={payUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="font-semibold text-[#0087D2] hover:text-[#006BB3] hover:underline"
                >
                  here
                </a>
              </p>
            ) : editingPayUrl ? (
              <div className="mt-1 flex min-w-0 items-center gap-2">
                <input
                  type="url"
                  autoFocus
                  value={payUrlDraft}
                  placeholder="https://..."
                  aria-label="Credit card login URL"
                  onChange={(event) => setPayUrlDraft(event.target.value)}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault()
                      const next = normalizePayUrl(payUrlDraft)
                      if (!next) return
                      setPayUrl(next)
                      setEditingPayUrl(false)
                      onSavePayUrl?.(cardPayKey(statement), next)
                    }
                    if (event.key === "Escape") {
                      setEditingPayUrl(false)
                      setPayUrlDraft("")
                    }
                  }}
                  className="min-w-0 flex-1 rounded-[2px] border border-slate-300 bg-white px-2 py-1 text-[12px] text-slate-800 outline-none focus:border-[#0087D2]"
                />
                <button
                  type="button"
                  onClick={() => {
                    const next = normalizePayUrl(payUrlDraft)
                    if (!next) return
                    setPayUrl(next)
                    setEditingPayUrl(false)
                    onSavePayUrl?.(cardPayKey(statement), next)
                  }}
                  disabled={!payUrlDraft.trim()}
                  className="cursor-pointer shrink-0 p-0 text-[11px] font-semibold text-[#0087D2] hover:text-[#006BB3] hover:underline disabled:cursor-not-allowed disabled:opacity-40"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setEditingPayUrl(false)
                    setPayUrlDraft("")
                  }}
                  className="cursor-pointer shrink-0 p-0 text-[11px] font-semibold text-slate-500 hover:text-slate-700 hover:underline"
                >
                  Cancel
                </button>
              </div>
            ) : (
              <p className="mt-0.5 text-[12px] leading-snug text-slate-600">
                Log in and pay at your credit card company.{" "}
                <button
                  type="button"
                  onClick={() => {
                    setPayUrlDraft("")
                    setEditingPayUrl(true)
                  }}
                  className="cursor-pointer p-0 font-semibold text-[#0087D2] hover:text-[#006BB3] hover:underline"
                >
                  Add login link
                </button>
              </p>
            )}
          </div>
          <div className="shrink-0 text-right">
            <p className="text-[12px] font-semibold text-slate-800">Already Paid?</p>
            <button
              type="button"
              onClick={() => onSave(draft(), "pending")}
              disabled={nothingToSave}
              className="mt-0.5 cursor-pointer p-0 text-[12px] font-semibold leading-snug text-orange-700/90 hover:text-orange-800 hover:underline disabled:cursor-not-allowed disabled:opacity-40"
            >
              Mark as Paid
            </button>
          </div>
        </div>
      )}
    </>
  )
}
