"use client"

import { createContext, useCallback, useContext, useMemo, useState, type ReactNode } from "react"

/** Demo stash before any credit-card clearing moves money in or out. */
export const STASH_STARTING_BALANCE = 4200

type StashBalanceContextValue = {
  stashBalance: number
  adjustStash: (delta: number) => void
}

const StashBalanceContext = createContext<StashBalanceContextValue | null>(null)

export function StashBalanceProvider({ children }: { children: ReactNode }) {
  const [stashBalance, setStashBalance] = useState(STASH_STARTING_BALANCE)
  const adjustStash = useCallback((delta: number) => {
    if (!delta) return
    setStashBalance((current) => Math.round((current + delta) * 100) / 100)
  }, [])
  const value = useMemo(() => ({ stashBalance, adjustStash }), [stashBalance, adjustStash])
  return <StashBalanceContext.Provider value={value}>{children}</StashBalanceContext.Provider>
}

export function useStashBalance() {
  const value = useContext(StashBalanceContext)
  if (!value) {
    throw new Error("useStashBalance must be used within StashBalanceProvider")
  }
  return value
}
