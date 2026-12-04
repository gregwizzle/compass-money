"use client"

import { useEffect, useRef, useState } from "react"
import { Check, Pencil, RefreshCw } from "lucide-react"
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { amountInter } from "@/lib/fonts"
import { cn } from "@/lib/utils"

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
}

export type RemainingReserveChoice = "leave" | "stash"

export type CreditClearingDraft = {
  reserveUsed: number
  fromMonthFunds: number
  fromStash: number
  remainingChoice: RemainingReserveChoice
}

/** Plan keeps the row due. Pending is the user's reminder that they sent the payment. */
export type CreditClearingSaveIntent = "plan" | "pending" | "due"

/** Header state. Paid is the later match to a real Activity transaction. */
export type CreditPaymentPlanStatus = "planned" | "pending" | "paid"

export function roundCreditMoney(n: number) {
  return Math.round(n * 100) / 100
}

export function recommendedCreditClearing(statement: CreditClearingStatement): CreditClearingDraft {
  const reserveUsed = statement.availableReserve
  return {
    reserveUsed: roundCreditMoney(reserveUsed),
    fromMonthFunds: 0,
    fromStash: 0,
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
      className="cursor-pointer p-0 text-[#0087D2] hover:text-[#006BB3]"
    >
      <Check className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden />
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

export function CreditPaymentClearingModal({
  statement,
  open,
  onOpenChange,
  saved,
  status = "planned",
  onSave,
}: {
  statement: CreditClearingStatement | null
  open: boolean
  onOpenChange: (open: boolean) => void
  saved?: CreditClearingDraft | null
  status?: CreditPaymentPlanStatus
  onSave: (draft: CreditClearingDraft, intent: CreditClearingSaveIntent) => void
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
            key={`${statement.id}:${open ? "open" : "closed"}:${saved ? "saved" : "new"}`}
            statement={statement}
            saved={saved ?? null}
            status={status}
            onClose={() => onOpenChange(false)}
            onSave={(draft, intent) => {
              onSave(draft, intent)
              if (intent === "plan") onOpenChange(false)
            }}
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
  onClose,
  onSave,
}: {
  statement: CreditClearingStatement
  saved: CreditClearingDraft | null
  status: CreditPaymentPlanStatus
  onClose: () => void
  onSave: (draft: CreditClearingDraft, intent: CreditClearingSaveIntent) => void
}) {
  const opening = openingSources(statement, saved)
  const newPurchases = statement.lastCycleTotalSpend
  const [reserveAmount, setReserveAmount] = useState(opening.reserveAmount)
  const [monthAmount, setMonthAmount] = useState<number | null>(opening.monthAmount)
  const [stashAmount, setStashAmount] = useState<number | null>(opening.stashAmount)
  const [editing, setEditing] = useState<SourceEdit>(null)

  const fromMonthFunds = monthAmount ?? 0
  const fromStash = stashAmount ?? 0
  const payment = clearingPayment({ reserveUsed: reserveAmount, fromMonthFunds, fromStash })
  const remainingReserve = roundCreditMoney(Math.max(0, statement.availableReserve - reserveAmount))
  const appliedToPurchases = roundCreditMoney(Math.min(payment, Math.max(0, newPurchases)))
  const appliedToBalance = roundCreditMoney(Math.max(0, payment - Math.max(0, newPurchases)))
  const purchasesCovered = payment + 0.001 >= newPurchases
  const unpaidPurchases = roundCreditMoney(Math.max(0, newPurchases - payment))
  const reserveHeldBack = remainingReserve > 0
  const minDue = statement.minDueFromIssuer
  const belowMinimum = minDue > 0 && payment + 0.001 < minDue
  const shortOfMinimum = roundCreditMoney(Math.max(0, minDue - payment))
  const nothingToSave = payment <= 0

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
          <DialogTitle className="font-sans text-[15px] font-bold tracking-tight text-slate-700">
            Credit Card Payment
          </DialogTitle>
          <span
            className={cn(
              "font-mono text-[10px] font-semibold uppercase tracking-wide",
              status === "paid"
                ? "text-emerald-700"
                : status === "pending"
                  ? "text-orange-700/90"
                  : "text-slate-400",
            )}
          >
            {status === "paid" ? "Paid" : status === "pending" ? "Pending" : "Planned"}
          </span>
        </div>
        <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-baseline gap-x-2 gap-y-0.5 font-sans">
          <p className="flex min-w-0 items-center gap-1.5 text-[13px] font-semibold text-slate-800">
            <span className="truncate">{statement.cardLabel}</span>
            <span
              className={cn(
                "inline-flex h-4 shrink-0 items-center rounded-[2px] border px-1 text-[10px] font-medium tabular-nums leading-none",
                amountInter.className,
                cardPillClass(statement.cardLabel),
              )}
            >
              {statement.lastFour}
            </span>
          </p>
          <span className="text-[12px] text-slate-500">Due</span>
          <span className={cn("text-right text-[12px] font-medium tabular-nums text-slate-800", amountInter.className)}>
            {statement.dueDateLabel ?? "—"}
          </span>
          <p className="text-[12px] text-slate-500">{statementCloseLabel(statement.cycleLabel)} Statement</p>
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
            <div className="grid grid-cols-[minmax(0,1fr)_5.75rem_2.25rem] items-center gap-x-1.5">
              <span className="flex min-w-0 flex-wrap items-center gap-1.5 text-[13px] text-slate-700">
                Pay from Reserved Funds
                <span
                  className={cn(
                    "inline-flex items-center rounded-[2px] border border-slate-200 bg-white px-1.5 py-0.5 text-[11px] font-medium leading-none tabular-nums text-slate-500",
                    amountInter.className,
                  )}
                >
                  {fmtMoney(statement.availableReserve)}
                </span>
              </span>
              {editing === "reserve" ? (
                <DollarInput
                  id="cc-reserve"
                  autoFocus
                  label="Pay from Reserved Funds"
                  value={reserveAmount}
                  onDismiss={() => setEditing(null)}
                  onValue={(next) => {
                    setReserveAmount(Math.min(statement.availableReserve, next ?? 0))
                    setEditing(null)
                  }}
                />
              ) : (
                <span className={moneyClass}>{fmtMoney(reserveAmount)}</span>
              )}
              <span className="flex w-full items-center gap-0.5">
                {editing === "reserve" ? (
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
                {reserveHeldBack && editing !== "reserve" ? (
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

            <div className="grid grid-cols-[minmax(0,1fr)_5.75rem_2.25rem] items-center gap-x-1.5">
              <span className="text-[13px] text-slate-700">Pay from {statement.monthName} Funds</span>
              {reserveHeldBack && monthAmount == null && editing !== "month" ? (
                <span className="col-span-2 block w-full whitespace-nowrap text-right text-[12px] leading-none text-slate-400">
                  Use reserve first
                </span>
              ) : (
                <>
                  {editing === "month" ? (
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
                    {editing === "month" ? (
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
                    {monthAmount != null && editing !== "month" ? (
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
                </>
              )}
            </div>

            <div className="grid grid-cols-[minmax(0,1fr)_5.75rem_2.25rem] items-center gap-x-1.5">
              <span className="text-[13px] text-slate-700">Pay from My Stash</span>
              {reserveHeldBack && stashAmount == null && editing !== "stash" ? (
                <span className="col-span-2 block w-full whitespace-nowrap text-right text-[12px] leading-none text-slate-400">
                  Use reserve first
                </span>
              ) : (
                <>
                  {editing === "stash" ? (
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
                    {editing === "stash" ? (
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
                    {stashAmount != null && editing !== "stash" ? (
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
                </>
              )}
            </div>
          </div>

          <div className="mt-2 flex items-baseline justify-between gap-3 border-t border-sky-200 pt-2">
            <span className="text-[13px] font-semibold text-slate-800">Total Payment</span>
            <span className={cn("text-[22px] font-semibold leading-none tabular-nums text-slate-950", amountInter.className)}>
              {fmtMoney(payment)}
            </span>
          </div>
          </div>
        </section>

        {reserveHeldBack ? (
          <p className="text-[12px] leading-snug text-slate-400">
            Remaining{" "}
            <span className={cn("tabular-nums", amountInter.className)}>{fmtMoney(remainingReserve)}</span> in reserve
            will move to your Stash
          </p>
        ) : null}

        <section className="overflow-hidden rounded-[2px] border border-orange-200 bg-slate-50">
          <h3 className="border-b border-orange-200 bg-orange-100/90 px-3 py-2 text-[13px] font-semibold text-orange-700/90">
            How is my payment applied?
          </h3>
          <div className="px-3 py-3">
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3">
              <p className="text-[13px] leading-snug text-slate-700">
                Applying to my{" "}
                <span className={cn("tabular-nums font-medium text-slate-900", amountInter.className)}>
                  {fmtMoney(newPurchases)}
                </span>{" "}
                New Purchases this month
              </p>
              <span className={moneyClass}>{fmtMoney(appliedToPurchases)}</span>
            </div>
            {purchasesCovered ? (
              <div className="mt-4 grid grid-cols-[minmax(0,1fr)_auto] items-baseline gap-x-3">
                <p className="text-[13px] text-slate-700">Paying down my balance.</p>
                <span className={moneyClass}>{fmtMoney(appliedToBalance)}</span>
              </div>
            ) : (
              <p className="mt-4 text-[13px] leading-snug text-slate-700">
                Your {statement.cardLabel} balance will increase by{" "}
                <span className={cn("tabular-nums font-medium text-slate-900", amountInter.className)}>
                  {fmtMoney(unpaidPurchases)}
                </span>
                .
              </p>
            )}
            <p className={cn("mt-3 text-[12px] leading-snug", purchasesCovered ? "text-emerald-700" : "text-amber-900")}>
              {purchasesCovered
                ? "You are paying off your New Purchases in Full. Way to go!"
                : "Leaving that unpaid can cost you interest."}
            </p>
          </div>
        </section>

        {belowMinimum ? (
          <p className="text-[12px] leading-snug text-rose-700">
            This payment is{" "}
            <span className={cn("font-medium tabular-nums", amountInter.className)}>{fmtMoney(shortOfMinimum)}</span>{" "}
            short of the{" "}
            <span className={cn("font-medium tabular-nums", amountInter.className)}>{fmtMoney(minDue)}</span> minimum
            due.
          </p>
        ) : null}
      </div>

      <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-white px-4 py-3">
        <div className="flex items-center gap-2">
          {status === "paid" ? null : status === "pending" ? (
            <button
              type="button"
              onClick={() => onSave(draft(), "due")}
              disabled={nothingToSave}
              className="cursor-pointer rounded-[2px] border border-slate-300 bg-white px-3 py-1.5 font-sans text-xs font-semibold text-slate-600 hover:bg-stone-50 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Back to Due
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onSave(draft(), "pending")}
              disabled={nothingToSave}
              className="cursor-pointer rounded-[2px] border border-orange-300 bg-orange-50 px-3 py-1.5 font-sans text-xs font-semibold text-orange-800 hover:bg-orange-100 disabled:cursor-not-allowed disabled:opacity-40"
            >
              Mark as Paid
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-[2px] border border-slate-300 bg-white px-3 py-1.5 font-sans text-xs font-semibold text-slate-600 hover:bg-stone-50"
          >
            Close
          </button>
          <button
            type="button"
            onClick={() => onSave(draft(), "plan")}
            disabled={nothingToSave}
            className="cursor-pointer rounded-[2px] border border-[#0087D2] bg-[#0087D2] px-3 py-1.5 font-sans text-xs font-semibold text-white hover:bg-[#006BB3] disabled:cursor-not-allowed disabled:opacity-40"
          >
            Save
          </button>
        </div>
      </div>
    </>
  )
}
