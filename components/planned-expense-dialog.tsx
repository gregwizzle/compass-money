"use client"

import { useMemo, useState } from "react"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DEFAULT_BUDGET_YEAR,
  MONTH_LABELS,
  getMonthStripFlags,
  monthLongNameFromLabel,
  type MonthLabel,
} from "@/lib/budget-month"
import { amountInter } from "@/lib/fonts"
import {
  SAVINGS_POTS,
  decodeSource,
  encodeSource,
  isMonthCategory,
  isMonthSource,
  useLifeExtras,
} from "@/lib/life-extras"
import { cn } from "@/lib/utils"

function isClosedMonth(monthIndex: number) {
  return getMonthStripFlags(monthIndex, { budgetYear: DEFAULT_BUDGET_YEAR }).isArchived
}

const INPUT_CLASS =
  "h-9 rounded-[2px] border border-slate-300 bg-white px-3 text-[14px] font-medium text-slate-800 outline-none focus:border-[#0087D2]"
const SELECT_CLASS =
  "h-9 rounded-[2px] border border-slate-300 bg-white px-2 text-[13px] text-slate-800 outline-none focus:border-[#0087D2] disabled:cursor-not-allowed disabled:bg-stone-50 disabled:text-slate-500"
const LABEL_CLASS = "flex flex-col gap-1 text-[12px] font-medium text-slate-500"
const SECONDARY_BUTTON_CLASS =
  "cursor-pointer rounded-[2px] border border-slate-300 px-3 py-1.5 font-sans text-xs font-semibold text-slate-600 hover:bg-stone-50"

/**
 * Add / edit a Life & Extras planned expense from Captain's Chair.
 * `itemId` null opens a new item expected in `defaultMonthIndex`; new items
 * are Stash / Savings only (month bills come from + New Bill).
 * Drafts load on mount, so give each open session its own `key`.
 */
export function PlannedExpenseDialog({
  open,
  onOpenChange,
  itemId,
  defaultMonthIndex,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  itemId: string | null
  defaultMonthIndex: number
}) {
  const { plannedExpenses, addPlannedExpense, updatePlannedExpense, removePlannedExpense } =
    useLifeExtras()
  const original = itemId ? plannedExpenses.find((item) => item.id === itemId) : undefined

  const [initial] = useState(() =>
    original
      ? {
          name: original.name,
          plan: String(original.plan),
          source: encodeSource(original.source),
          expected: (original.monthIndex === null
            ? ""
            : MONTH_LABELS[original.monthIndex]!) as "" | MonthLabel,
          day: original.day ? String(original.day) : "",
        }
      : {
          name: "",
          plan: "",
          source: "stash",
          expected: MONTH_LABELS[defaultMonthIndex]! as "" | MonthLabel,
          day: "",
        },
  )
  const [name, setName] = useState(initial.name)
  const [plan, setPlan] = useState(initial.plan)
  const [source, setSource] = useState(initial.source)
  const [expected, setExpected] = useState(initial.expected)
  const [day, setDay] = useState(initial.day)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const baseline = useMemo(() => JSON.stringify(initial), [initial])

  const parsedSource = decodeSource(source)
  const onMonth = isMonthSource(parsedSource)
  const monthKind: "bill" | "category" =
    original && isMonthCategory(original) && onMonth ? "category" : "bill"
  const monthName = onMonth ? monthLongNameFromLabel(MONTH_LABELS[parsedSource.monthIndex]!) : ""
  const originalSource = original ? encodeSource(original.source) : null
  const movingToMonth = onMonth && original !== undefined && !isMonthSource(original.source)
  const planAmount = Math.max(0, Number.parseInt(plan || "0", 10) || 0)

  const snapshot = useMemo(
    () => JSON.stringify({ name, plan, source, expected, day }),
    [name, plan, source, expected, day],
  )
  const dirty = snapshot !== baseline

  const monthBlocked = onMonth
    ? isClosedMonth(parsedSource.monthIndex) && originalSource !== source
    : expected !== "" &&
      isClosedMonth(MONTH_LABELS.indexOf(expected)) &&
      original?.monthIndex !== MONTH_LABELS.indexOf(expected)

  const canSave = name.trim().length > 0 && planAmount > 0 && !monthBlocked && (!original || dirty)

  const selectSource = (value: string) => {
    setSource(value)
    const next = decodeSource(value)
    if (isMonthSource(next)) setExpected(MONTH_LABELS[next.monthIndex]!)
  }

  const save = () => {
    if (!canSave) return
    const expectedIndex = expected ? MONTH_LABELS.indexOf(expected) : -1
    const parsedDay = day.trim()
      ? Math.min(31, Math.max(1, Number.parseInt(day, 10) || 1))
      : null
    const payload = {
      name: name.trim(),
      plan: planAmount,
      source: parsedSource,
      monthIndex: onMonth ? parsedSource.monthIndex : expectedIndex >= 0 ? expectedIndex : null,
      day: onMonth && monthKind === "category" ? null : parsedDay,
      monthKind: onMonth ? monthKind : undefined,
    }
    if (original) updatePlannedExpense(original.id, payload)
    else addPlannedExpense({ ...payload, spent: 0, done: false })
    onOpenChange(false)
  }

  const toggleDone = () => {
    if (!original) return
    updatePlannedExpense(original.id, { done: !original.done })
    onOpenChange(false)
  }

  const remove = () => {
    if (!original) return
    removePlannedExpense(original.id)
    onOpenChange(false)
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent
        className="gap-3 rounded-[2px] border border-slate-300 bg-white p-4 shadow-none sm:max-w-md"
        showCloseButton
      >
        <DialogHeader className="gap-1">
          <DialogTitle className="font-sans text-[15px] font-bold tracking-tight text-slate-700">
            {original ? "Edit Planned Spending" : "Planned Spending"}
          </DialogTitle>
        </DialogHeader>

        {confirmDelete && original ? (
          <>
            <div className="font-sans text-[13px] leading-snug text-slate-600">
              <p className="font-semibold text-slate-800">
                Remove {original.name} from your {DEFAULT_BUDGET_YEAR} plan?
              </p>
              {onMonth ? (
                <p className="mt-1.5">It will also be removed from {monthName} on Captain&apos;s Chair.</p>
              ) : null}
            </div>
            <DialogFooter className="gap-2 sm:justify-end">
              <button type="button" onClick={() => setConfirmDelete(false)} className={SECONDARY_BUTTON_CLASS}>
                No, Go Back
              </button>
              <button
                type="button"
                onClick={remove}
                className="cursor-pointer rounded-[2px] border border-rose-600 bg-rose-600 px-3 py-1.5 font-sans text-xs font-semibold text-white hover:bg-rose-700"
              >
                Yes, Remove
              </button>
            </DialogFooter>
          </>
        ) : (
          <>
            <div className="flex flex-col gap-3 font-sans">
              <label className={LABEL_CLASS}>
                Name
                <input value={name} onChange={(event) => setName(event.target.value)} className={INPUT_CLASS} />
              </label>
              <label className={LABEL_CLASS}>
                {onMonth && monthKind === "bill" ? "Amount" : "Plan"}
                <input
                  value={plan}
                  onChange={(event) => setPlan(event.target.value.replace(/[^\d]/g, ""))}
                  inputMode="numeric"
                  className={cn(INPUT_CLASS, "text-[15px] font-semibold tabular-nums", amountInter.className)}
                />
              </label>
              <label className={LABEL_CLASS}>
                Pay From
                <select value={source} onChange={(event) => selectSource(event.target.value)} className={SELECT_CLASS}>
                  <option value="stash">Stash</option>
                  <optgroup label="Savings">
                    {SAVINGS_POTS.map((pot) => (
                      <option key={pot.id} value={`savings:${pot.id}`}>
                        {pot.name}
                      </option>
                    ))}
                  </optgroup>
                  {original ? (
                    <optgroup label="A month's budget">
                      {MONTH_LABELS.map((label, monthIndex) => {
                        const value = `month:${monthIndex}`
                        const closed = isClosedMonth(monthIndex) && originalSource !== value
                        return (
                          <option key={label} value={value} disabled={closed}>
                            {monthLongNameFromLabel(label)}
                            {closed ? " (closed)" : ""}
                          </option>
                        )
                      })}
                    </optgroup>
                  ) : null}
                </select>
                {onMonth ? (
                  <span
                    className={cn(
                      "text-[11.5px] font-normal leading-snug",
                      movingToMonth ? "font-medium text-amber-700" : "text-slate-500",
                    )}
                  >
                    {movingToMonth
                      ? `Moves to Bills in the ${monthName} budget.`
                      : monthKind === "bill"
                        ? `Shows up as a one-time Bill in ${monthName}.`
                        : `A Living Expense for ${monthName} only. Closes with the month.`}
                  </span>
                ) : null}
              </label>
              {!(onMonth && monthKind === "category") ? (
                <div className="grid grid-cols-2 gap-3">
                  <label className={LABEL_CLASS}>
                    {onMonth ? "Due" : "Expected"}
                    <select
                      value={expected}
                      onChange={(event) => setExpected(event.target.value as "" | MonthLabel)}
                      disabled={onMonth}
                      className={SELECT_CLASS}
                    >
                      <option value="">Anytime</option>
                      {MONTH_LABELS.map((label, monthIndex) => {
                        const closed = isClosedMonth(monthIndex) && original?.monthIndex !== monthIndex
                        return (
                          <option key={label} value={label} disabled={closed}>
                            {monthLongNameFromLabel(label)}
                          </option>
                        )
                      })}
                    </select>
                  </label>
                  <label className={LABEL_CLASS}>
                    Day
                    <input
                      value={day}
                      onChange={(event) => setDay(event.target.value.replace(/[^\d]/g, "").slice(0, 2))}
                      inputMode="numeric"
                      placeholder="Optional"
                      className={cn(INPUT_CLASS, "text-[13px] font-normal tabular-nums", amountInter.className)}
                    />
                  </label>
                </div>
              ) : null}
            </div>
            <DialogFooter className="gap-2 sm:justify-between">
              {original ? (
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmDelete(true)}
                    className="cursor-pointer rounded-[2px] border border-rose-200 px-3 py-1.5 font-sans text-xs font-semibold text-rose-600 hover:bg-rose-50"
                  >
                    Delete
                  </button>
                  {original.source.kind !== "month" ? (
                    <button type="button" onClick={toggleDone} className={SECONDARY_BUTTON_CLASS}>
                      {original.done ? "Reopen" : "Mark Done"}
                    </button>
                  ) : null}
                </div>
              ) : (
                <span />
              )}
              <div className="flex gap-2">
                <button type="button" onClick={() => onOpenChange(false)} className={SECONDARY_BUTTON_CLASS}>
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={save}
                  disabled={!canSave}
                  className={cn(
                    "rounded-[2px] border px-3 py-1.5 font-sans text-xs font-semibold",
                    canSave
                      ? "cursor-pointer border-[#0087D2] bg-[#0087D2] text-white hover:bg-[#006BB3]"
                      : "cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400",
                  )}
                >
                  Save
                </button>
              </div>
            </DialogFooter>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}
