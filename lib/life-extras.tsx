"use client"

import { createContext, useContext, useMemo, useState, type ReactNode } from "react"

export type LifeExtrasSource =
  | { kind: "stash" }
  | { kind: "savings"; potId: string }
  | { kind: "month"; monthIndex: number }

export type SavingsPot = {
  id: string
  name: string
}

/**
 * Non-recurring spending for the budget year. Behavior follows the source:
 * Stash / Savings items are Plan | Spent buckets the user marks Done;
 * month items are a one-time Bill (`monthKind: "bill"`) or a month-only
 * Living Expense (`monthKind: "category"`) in that month on Captain's Chair.
 */
export type PlannedExpense = {
  id: string
  name: string
  plan: number
  spent: number
  source: LifeExtrasSource
  /** Expected month; null = anytime. Always the source month for month items. */
  monthIndex: number | null
  /** Optional day; the due day for month bills. */
  day: number | null
  /** Stash / Savings: marked Done. Month bills: Paid. */
  done: boolean
  monthKind?: "bill" | "category"
}

export const SAVINGS_POTS: SavingsPot[] = [
  { id: "emergency", name: "Emergency Fund" },
  { id: "house", name: "House Down Payment" },
  { id: "travel", name: "Travel Fund" },
]

/** Demo total of swipes assigned straight to Stash without a planned item. */
export const UNPLANNED_STASH_SPENT = 240

const INITIAL_PLANNED_EXPENSES: PlannedExpense[] = [
  {
    id: "car-repair",
    name: "Car Repair",
    plan: 800,
    spent: 846,
    source: { kind: "stash" },
    monthIndex: 3,
    day: 12,
    done: true,
  },
  {
    id: "water-heater",
    name: "Water Heater",
    plan: 1100,
    spent: 1065,
    source: { kind: "savings", potId: "emergency" },
    monthIndex: 5,
    day: null,
    done: true,
  },
  {
    id: "summer-vacation",
    name: "Summer Vacation",
    plan: 2500,
    spent: 2780,
    source: { kind: "stash" },
    monthIndex: 6,
    day: null,
    done: false,
  },
  {
    id: "football-registration",
    name: "Football Registration",
    plan: 180,
    spent: 180,
    source: { kind: "month", monthIndex: 7 },
    monthIndex: 7,
    day: 15,
    done: true,
    monthKind: "bill",
  },
  {
    id: "back-to-school",
    name: "Back-to-School",
    plan: 300,
    spent: 285,
    source: { kind: "month", monthIndex: 7 },
    monthIndex: 7,
    day: null,
    done: false,
    monthKind: "category",
  },
  {
    id: "new-laptop",
    name: "New Laptop",
    plan: 1400,
    spent: 0,
    source: { kind: "stash" },
    monthIndex: 9,
    day: null,
    done: false,
  },
  {
    id: "new-oven",
    name: "New Oven",
    plan: 1200,
    spent: 0,
    source: { kind: "stash" },
    monthIndex: 11,
    day: 8,
    done: false,
  },
  {
    id: "holidays",
    name: "Holidays & Gifts",
    plan: 1000,
    spent: 940,
    source: { kind: "stash" },
    monthIndex: 11,
    day: null,
    done: false,
  },
  {
    id: "holiday-party",
    name: "Holiday Party",
    plan: 250,
    spent: 0,
    source: { kind: "month", monthIndex: 11 },
    monthIndex: 11,
    day: 19,
    done: false,
    monthKind: "bill",
  },
  {
    id: "home-projects",
    name: "Home Projects",
    plan: 2500,
    spent: 650,
    source: { kind: "stash" },
    monthIndex: null,
    day: null,
    done: false,
  },
  {
    id: "wedding-travel",
    name: "Wedding Travel",
    plan: 1500,
    spent: 0,
    source: { kind: "savings", potId: "travel" },
    monthIndex: null,
    day: null,
    done: false,
  },
]

export function isMonthSource(
  source: LifeExtrasSource,
): source is { kind: "month"; monthIndex: number } {
  return source.kind === "month"
}

export function isMonthBill(item: PlannedExpense) {
  return item.source.kind === "month" && item.monthKind !== "category"
}

export function isMonthCategory(item: PlannedExpense) {
  return item.source.kind === "month" && item.monthKind === "category"
}

/** Select-friendly value: "stash" | "savings:{potId}" | "month:{index}". */
export function encodeSource(source: LifeExtrasSource) {
  if (source.kind === "stash") return "stash"
  if (source.kind === "savings") return `savings:${source.potId}`
  return `month:${source.monthIndex}`
}

export function decodeSource(value: string): LifeExtrasSource {
  if (value.startsWith("savings:")) return { kind: "savings", potId: value.slice("savings:".length) }
  if (value.startsWith("month:")) {
    const monthIndex = Number.parseInt(value.slice("month:".length), 10)
    return { kind: "month", monthIndex: Number.isFinite(monthIndex) ? monthIndex : 0 }
  }
  return { kind: "stash" }
}

export function savingsPotName(potId: string) {
  return SAVINGS_POTS.find((pot) => pot.id === potId)?.name ?? "Savings"
}

type LifeExtrasContextValue = {
  plannedExpenses: PlannedExpense[]
  addPlannedExpense: (input: Omit<PlannedExpense, "id">) => void
  updatePlannedExpense: (id: string, patch: Partial<Omit<PlannedExpense, "id">>) => void
  removePlannedExpense: (id: string) => void
}

const LifeExtrasContext = createContext<LifeExtrasContextValue | null>(null)

export function LifeExtrasProvider({ children }: { children: ReactNode }) {
  const [plannedExpenses, setPlannedExpenses] =
    useState<PlannedExpense[]>(INITIAL_PLANNED_EXPENSES)

  const value = useMemo<LifeExtrasContextValue>(
    () => ({
      plannedExpenses,
      addPlannedExpense: (input) => {
        setPlannedExpenses((current) => [
          ...current,
          { ...input, id: `planned-${Date.now()}` },
        ])
      },
      updatePlannedExpense: (id, patch) => {
        setPlannedExpenses((current) =>
          current.map((item) => (item.id === id ? { ...item, ...patch, id } : item)),
        )
      },
      removePlannedExpense: (id) => {
        setPlannedExpenses((current) => current.filter((item) => item.id !== id))
      },
    }),
    [plannedExpenses],
  )

  return <LifeExtrasContext.Provider value={value}>{children}</LifeExtrasContext.Provider>
}

export function useLifeExtras() {
  const value = useContext(LifeExtrasContext)
  if (!value) {
    throw new Error("useLifeExtras must be used within LifeExtrasProvider")
  }
  return value
}
