"use client"

import { createContext, useContext, useMemo, useState, type ReactNode } from "react"

export type PlannedStashSpendingApplyTo = "timeline-bill" | "direct-stash"

export type PlannedStashSpending = {
  id: string
  name: string
  amount: number
  monthIndex: number
  day: number
  applyTo: PlannedStashSpendingApplyTo
}

const INITIAL_STASH_SPENDING: PlannedStashSpending[] = [
  {
    id: "vacation",
    name: "Vacation",
    amount: 1500,
    monthIndex: 6,
    day: 10,
    applyTo: "direct-stash",
  },
  {
    id: "car-repair",
    name: "Car Repair",
    amount: 800,
    monthIndex: 3,
    day: 12,
    applyTo: "direct-stash",
  },
  {
    id: "new-oven",
    name: "New Oven",
    amount: 1200,
    monthIndex: 11,
    day: 8,
    applyTo: "direct-stash",
  },
  {
    id: "christmas-spending",
    name: "Christmas spending",
    amount: 450,
    monthIndex: 11,
    day: 20,
    applyTo: "direct-stash",
  },
]

type PlannedStashSpendingContextValue = {
  stashSpending: PlannedStashSpending[]
  addStashSpending: (input: Omit<PlannedStashSpending, "id">) => void
  updateStashSpending: (id: string, patch: Omit<PlannedStashSpending, "id">) => void
  removeStashSpending: (id: string) => void
}

const PlannedStashSpendingContext = createContext<PlannedStashSpendingContextValue | null>(null)

export function PlannedStashSpendingProvider({ children }: { children: ReactNode }) {
  const [stashSpending, setStashSpending] = useState<PlannedStashSpending[]>(INITIAL_STASH_SPENDING)

  const value = useMemo<PlannedStashSpendingContextValue>(
    () => ({
      stashSpending,
      addStashSpending: (input) => {
        setStashSpending((current) => [
          ...current,
          { ...input, id: `stash-spending-${Date.now()}` },
        ])
      },
      updateStashSpending: (id, patch) => {
        setStashSpending((current) =>
          current.map((item) => (item.id === id ? { ...item, ...patch, id } : item)),
        )
      },
      removeStashSpending: (id) => {
        setStashSpending((current) => current.filter((item) => item.id !== id))
      },
    }),
    [stashSpending],
  )

  return (
    <PlannedStashSpendingContext.Provider value={value}>
      {children}
    </PlannedStashSpendingContext.Provider>
  )
}

export function usePlannedStashSpending() {
  const value = useContext(PlannedStashSpendingContext)
  if (!value) {
    throw new Error("usePlannedStashSpending must be used within PlannedStashSpendingProvider")
  }
  return value
}
