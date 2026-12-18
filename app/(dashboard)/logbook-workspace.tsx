"use client"

import { useMemo, useRef, useState, type ReactNode } from "react"
import { useRouter } from "next/navigation"
import { ArrowDown, ArrowRight, ChartColumn, ChevronRight, ChevronUp, ChevronsRight, CircleAlert, ClipboardList, Clock, CreditCard, FileText, Info, Lock, Pencil, RefreshCw, ShipWheel, Sparkles, Star, X } from "lucide-react"
import { ReceivedCheckIcon } from "@/components/received-check-icon"
import { TimelineIncomeTankCard } from "@/components/timeline-income-tank-card"
import {
  TimelineCreditPaymentsCard,
  TimelineRecentActivityCard,
  TimelineSnapshotCard,
} from "@/components/timeline-snapshot-cards"
import { useLogbookCardModals, type LogbookActivitySave } from "@/components/logbook-timeline-modals"
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { YearForecastPanel } from "@/components/year-forecast-panel"
import { useMonthSelection } from "@/hooks/use-month-selection"
import {
  DEFAULT_BUDGET_YEAR,
  MONTH_LABELS,
  getMonthStripFlags,
  monthIndexFromLabel,
  monthLongNameFromLabel,
  type MonthLabel,
} from "@/lib/budget-month"
import {
  SNAPSHOT_AS_OF_DAY,
  SNAPSHOT_BILLS,
  SNAPSHOT_LIVING,
  SNAPSHOT_STARTING_FUNDS,
  type SnapshotBill,
  type SnapshotLivingLine,
} from "@/lib/snapshot-demo-data"
import { SNAPSHOT_LIVING_GLYPH } from "@/lib/snapshot-living-glyphs"
import { amountInter, myJourneyNav } from "@/lib/fonts"
import { usePlannedStashSpending, type PlannedStashSpendingApplyTo } from "@/lib/planned-stash-spending"
import {
  CreditPaymentClearingModal,
  cardPayKey,
  clearingPayment,
  initialCreditFundingToMinDue,
  type CreditClearingDraft,
  type CreditClearingSaveIntent,
  type CreditClearingStatement,
  type CreditPaymentPlanStatus,
} from "@/components/credit-payment-clearing-modal"
import { useStashBalance } from "@/lib/stash-balance"
import { cn } from "@/lib/utils"

type LogbookTab = "snapshot" | "plan" | "activity" | "cashout" | "income-tank"
type BillStatus = "paid" | "autodraft" | "pay" | "pending"

/** Demo settlement state for closed statements on the CC Payments card. */
type CreditDemoStatus = "due" | "pending" | "paid" | "settled"

type CreditCycle = {
  id: string
  tier: 1 | 2
  cardLabel: string
  lastFour: string
  cycleLabel: string
  newSpending: number
  reservedPaymentFunds: number
  dueDateLabel?: string
  minimumDue: number
  /** Sample-only override so paid / settled rows are visible without Activity matches. */
  demoStatus?: CreditDemoStatus
}

type LogTxn = {
  id: string
  day: number
  merchant: string
  amount: number
  /** Living envelope id, `reserve:{cycleId}`, or null when uncategorized. */
  categoryId: string | null
  /** Bill-linked expenses are excluded from the virtual Unassigned liability. */
  billId?: string
}

type SavedCreditClearing = {
  reserveUsed: number
  fromMonthFunds: number
  fromStash: number
  remainingToStash: number
  payment: number
  /** User reminder that they sent the payment. Settlement waits for a real Activity match. */
  markedPending: boolean
  /** Ledger finalized after plan matched the Activity payment. */
  settled?: boolean
}

type IncomeLine = {
  id: string
  label: string
  expectedDate: string
  amount: number
  cleared: boolean
}

const TABS: { id: LogbookTab; label: string }[] = [
  { id: "plan", label: "Budget" },
  { id: "activity", label: "Activity" },
  { id: "cashout", label: "Cashout" },
]

const CARD_CLASS = "rounded-[2px] border border-slate-200 bg-white p-5"
const SECTION_RULE = "mb-3 flex items-baseline justify-between gap-3 border-b border-slate-100 pb-2"

const BILL_PENDING_IDS = new Set(["software", "music", "extra-7", "extra-19"])

/** Tier 1 closed statements (due) plus Tier 2 open cycles (building, 1:1 reserved). */
const BASE_CREDIT_CYCLES: CreditCycle[] = [
  {
    id: "discover-cycle-2",
    tier: 1,
    cardLabel: "Discover",
    lastFour: "2468",
    cycleLabel: "Jan 18 - Feb 17",
    newSpending: 200,
    reservedPaymentFunds: 45,
    dueDateLabel: "Nov 2",
    minimumDue: 120,
  },
  {
    id: "visa-cycle-1",
    tier: 1,
    cardLabel: "Visa",
    lastFour: "1234",
    cycleLabel: "Jan 12 - Feb 11",
    newSpending: 700,
    reservedPaymentFunds: 700,
    dueDateLabel: "Nov 18",
    minimumDue: 45,
  },
  {
    id: "mastercard-cycle-4",
    tier: 1,
    cardLabel: "Mastercard",
    lastFour: "5678",
    cycleLabel: "Jan 20 - Feb 19",
    newSpending: 10,
    reservedPaymentFunds: 0,
    dueDateLabel: "Nov 24",
    minimumDue: 45,
  },
  {
    id: "amex-cycle-dec",
    tier: 1,
    cardLabel: "Amex",
    lastFour: "9012",
    cycleLabel: "Oct 18 - Nov 17",
    newSpending: 480,
    reservedPaymentFunds: 480,
    dueDateLabel: "Dec 16",
    minimumDue: 40,
  },
  {
    id: "visa-cycle-dec",
    tier: 1,
    cardLabel: "Visa",
    lastFour: "7781",
    cycleLabel: "Oct 27 - Nov 26",
    newSpending: 220,
    reservedPaymentFunds: 60,
    dueDateLabel: "Dec 21",
    minimumDue: 75,
  },
  {
    id: "citi-cycle-dec-paid",
    tier: 1,
    cardLabel: "Citi",
    lastFour: "4410",
    cycleLabel: "Oct 8 - Nov 7",
    newSpending: 310,
    reservedPaymentFunds: 310,
    dueDateLabel: "Dec 5",
    minimumDue: 35,
    demoStatus: "paid",
  },
  {
    id: "chase-cycle-dec-settled",
    tier: 1,
    cardLabel: "Chase",
    lastFour: "8822",
    cycleLabel: "Oct 3 - Nov 2",
    newSpending: 155,
    reservedPaymentFunds: 155,
    dueDateLabel: "Dec 8",
    minimumDue: 25,
    demoStatus: "settled",
  },
  {
    id: "visa-open",
    tier: 2,
    cardLabel: "Visa",
    lastFour: "1234",
    cycleLabel: "Feb 12 - Mar 11",
    newSpending: 186,
    reservedPaymentFunds: 186,
    minimumDue: 0,
  },
  {
    id: "discover-open",
    tier: 2,
    cardLabel: "Discover",
    lastFour: "2468",
    cycleLabel: "Feb 18 - Mar 17",
    newSpending: 95,
    reservedPaymentFunds: 95,
    minimumDue: 0,
  },
  {
    id: "mastercard-open",
    tier: 2,
    cardLabel: "Mastercard",
    lastFour: "5678",
    cycleLabel: "Feb 20 - Mar 19",
    newSpending: 42,
    reservedPaymentFunds: 42,
    minimumDue: 0,
  },
]

/** Six stored living categories. Unassigned is computed, never stored here. */
const LIVING_FUNDS: SnapshotLivingLine[] = [
  ...SNAPSHOT_LIVING,
  { id: "curveballs", name: "Curveballs", shortName: "Curveballs", target: 0, spent: 0 },
]

const MONTH_ACTIVITY: LogTxn[] = [
  { id: "u1", day: 22, merchant: "Corner Market", amount: 34, categoryId: null },
  { id: "u2", day: 19, merchant: "City Transit", amount: 12, categoryId: null },
  { id: "u3", day: 16, merchant: "Night Market", amount: 48, categoryId: null },
  { id: "c1", day: 21, merchant: "Kroger", amount: 64, categoryId: "groceries" },
  { id: "c2", day: 18, merchant: "Shell", amount: 41, categoryId: "gas" },
  { id: "c3", day: 15, merchant: "Local Cafe", amount: 16, categoryId: "dining" },
  { id: "c4", day: 14, merchant: "Pharmacy", amount: 22, categoryId: "personal" },
  { id: "c5", day: 11, merchant: "Concert tickets", amount: 80, categoryId: "vibe" },
  { id: "u4", day: 10, merchant: "Hardware Store", amount: 27, categoryId: null },
  { id: "u5", day: 10, merchant: "Bookstore", amount: 18, categoryId: null },
  { id: "c6", day: 9, merchant: "Whole Foods", amount: 91, categoryId: "groceries" },
  { id: "c7", day: 7, merchant: "Pizza night", amount: 28, categoryId: "dining" },
  { id: "c8", day: 4, merchant: "Target", amount: 19, categoryId: "vibe" },
  { id: "c9", day: 2, merchant: "Uber", amount: 15, categoryId: "gas" },
]

const EXTRA_BILL_NAMES = [
  "Student Loan",
  "Health Insurance",
  "Dental Insurance",
  "Life Insurance",
  "Natural Gas",
  "Trash & Recycling",
  "Renters Insurance",
  "Streaming Bundle",
  "Cloud Storage",
  "Domain & Hosting",
  "Phone Insurance",
  "Parking Permit",
  "Toll Pass",
  "Childcare",
  "Pet Care",
  "Lawn Service",
  "Security System",
  "Storage Unit",
  "Union Dues",
  "Professional License",
  "Newspaper",
  "Charity Pledge",
  "Alimony",
  "529 Contribution",
  "HSA Contribution",
  "Gym Class Pack",
  "Internet Backup",
  "Water Softener",
  "HOA Special",
  "Warranty Plan",
  "Identity Protection",
  "Roadside Assist",
  "Software Suite",
  "Music Family Plan",
  "News Subscription",
  "Postage Meter",
  "PO Box",
]

const ESCROW_SETTLEMENTS = [
  {
    id: "e1",
    when: "Oct 5",
    card: "Visa · 1234",
    amount: 640,
    note: "Statement payment released from escrow",
  },
  {
    id: "e2",
    when: "Oct 2",
    card: "Discover · 2468",
    amount: 210,
    note: "Statement payment released from escrow",
  },
]

const PLAN_BILLS: SnapshotBill[] = [
  ...SNAPSHOT_BILLS,
  ...EXTRA_BILL_NAMES.map((name, i) => ({
    id: `extra-${i}`,
    listName: name,
    dueDay: (i % 28) + 1,
    amount: 12 + ((i * 17) % 180),
    paymentMode: (i % 5 === 0 ? "manual" : "autodraft") as SnapshotBill["paymentMode"],
  })),
].sort((a, b) => a.dueDay - b.dueDay || a.listName.localeCompare(b.listName))

function fmtDollars(n: number) {
  return `$${Math.abs(n).toLocaleString()}`
}

/** Right-hand amount: the actual payment once it is known, otherwise the budget. */
function billRowAmount(bill: SnapshotBill, status: BillStatus) {
  if (status === "paid" && bill.actualAmount != null) return bill.actualAmount
  return bill.amount
}

/** Quiet note when a finalized payment missed the budget. Absent when they match or the bill is still open. */
function billVarianceNote(bill: SnapshotBill, status: BillStatus) {
  if (status !== "paid" || bill.actualAmount == null || bill.actualAmount === bill.amount) return null
  const over = bill.actualAmount > bill.amount
  return {
    dollars: fmtDollars(bill.actualAmount - bill.amount),
    words: over ? " over budget" : " under budget",
  }
}

function fmtSignedDollars(n: number) {
  const sign = n < 0 ? "-" : ""
  return `${sign}${fmtDollars(n)}`
}

/** Category, Budget, Spent, Available. Shared so the header, rows, and total line up. */
const livingExpenseCols =
  "grid w-full grid-cols-[minmax(0,1fr)_5.75rem_4rem_5.25rem] items-center gap-x-1.5"

/**
 * Card · Payment · funding pills.
 * Both side columns share leftover width so Payment stays aligned; funding
 * uses minmax(0,1fr) + wrap so pills cannot overflow the card edge.
 */
const creditPayCols =
  "grid w-full min-w-0 grid-cols-[minmax(0,1fr)_4.75rem_minmax(0,1fr)] items-center gap-x-3"

const creditFundingPillClass =
  "inline-flex items-center rounded-[2px] border border-slate-200 bg-white px-1.5 py-0.5 text-[10px] font-medium leading-none tabular-nums text-slate-500"

/** Label, amount, and pencil/Save column — matches CC payment funding rows. */
/** CC-style money row: label | amount | pencil. */
const livingEditCols = "grid grid-cols-[minmax(0,1fr)_5.75rem_2.25rem] items-center gap-x-1.5"

/** Same shell as the Now tab cards: slate border and a light drop shadow. */
const budgetCardShell = "rounded-sm border border-slate-300/70 bg-white shadow-sm"

/** Plan-line hover: thicker blue ring and a pale sky wash, without shifting the card. */
const planCardLinkStyle = {
  borderColor: "#0087D2",
  backgroundColor: "#f0f9ff",
  boxShadow: "0 0 0 2px #0087D2",
} as const

/** Quiet network tint for the last-four card pill. */
function creditNetworkPillClass(cardLabel: string) {
  const key = cardLabel.trim().toLowerCase()
  if (key.includes("visa")) return "border-sky-300/80 bg-sky-50 text-sky-900"
  if (key.includes("master")) return "border-rose-300/70 bg-rose-50 text-rose-900"
  if (key.includes("discover")) return "border-orange-300/80 bg-orange-50 text-orange-950"
  if (key.includes("amex") || key.includes("american")) return "border-slate-400/70 bg-slate-100 text-slate-800"
  if (key.includes("citi")) return "border-blue-300/80 bg-blue-50 text-blue-950"
  if (key.includes("chase")) return "border-indigo-300/70 bg-indigo-50 text-indigo-950"
  return "border-slate-300/80 bg-stone-50 text-slate-800"
}

/** Soft blue row highlight from the Now tab, with a little room inside the edge. */
const budgetRowHover =
  "-mx-2 rounded-md px-2 transition-colors duration-150 hover:bg-sky-50/90 hover:shadow-[inset_0_0_0_1px_rgba(2,132,199,0.22)]"

/** Wide enough for "Sep 28" so bill names stay clear of the date. */
const billDateCol = "w-[3.75rem] shrink-0"

function reserveKey(cycleId: string) {
  return `reserve:${cycleId}`
}

function effectiveCategory(
  txn: LogTxn,
  assignments: Record<string, string | null>,
): string | null {
  if (Object.prototype.hasOwnProperty.call(assignments, txn.id)) return assignments[txn.id]
  return txn.categoryId
}

function creditDueSortKey(dueDateLabel: string) {
  const parts = dueDateLabel.trim().split(/\s+/).filter(Boolean)
  if (parts.length >= 2) {
    const month = parts[0]!.charAt(0).toUpperCase() + parts[0]!.slice(1).toLowerCase()
    const t = new Date(`${month} ${parts[1]}, ${DEFAULT_BUDGET_YEAR}`).getTime()
    return Number.isNaN(t) ? 0 : t
  }
  return 0
}

function fmtCreditDueDisplay(dueDateLabel: string) {
  const parts = dueDateLabel.trim().split(/\s+/).filter(Boolean)
  if (parts.length >= 2) {
    const month = parts[0]!.charAt(0).toUpperCase() + parts[0]!.slice(1).toLowerCase()
    return `${month} ${parts[1]}`
  }
  return dueDateLabel.trim()
}

function parseCreditDue(dueDateLabel: string): { monthIndex: number; day: number } | null {
  const parts = dueDateLabel.trim().split(/\s+/).filter(Boolean)
  if (parts.length < 2) return null
  const token = parts[0]!.slice(0, 3)
  const month = token.charAt(0).toUpperCase() + token.slice(1).toLowerCase()
  const monthIndex = MONTH_LABELS.indexOf(month as MonthLabel)
  const day = Number.parseInt(parts[1]!, 10)
  if (monthIndex < 0 || !Number.isFinite(day)) return null
  return { monthIndex, day }
}

/** Same cutoff as bills: a due date on or before the as-of day has already been paid. */
function creditPaymentIsPaid(
  due: { monthIndex: number; day: number },
  selectedMonthIndex: number,
  flags: { isArchived: boolean; isFuture: boolean },
) {
  if (due.monthIndex !== selectedMonthIndex) return false
  if (flags.isArchived) return true
  if (flags.isFuture) return false
  return due.day <= SNAPSHOT_AS_OF_DAY
}

function tier1Status(cycle: CreditCycle) {
  const reserved = cycle.reservedPaymentFunds
  const minDue = cycle.minimumDue
  if (reserved >= minDue && reserved > 0) {
    return { amount: reserved, label: "Reserved", tone: "text-emerald-700" }
  }
  if (reserved > 0 && reserved < minDue) {
    return { amount: minDue - reserved, label: "Short", tone: "text-rose-600" }
  }
  return { amount: minDue, label: "Needed", tone: "text-amber-700" }
}

function getBillStatus(bill: SnapshotBill, asOfDay: number): BillStatus {
  if (bill.dueDay <= asOfDay) return "paid"
  if (BILL_PENDING_IDS.has(bill.id)) return "pending"
  if (bill.paymentMode === "manual") return "pay"
  return "autodraft"
}

function monthGaugeStatusLabel(flags: {
  isLive: boolean
  isArchived: boolean
  isFuture: boolean
}) {
  if (flags.isArchived) return "Closed"
  if (flags.isFuture) return "Upcoming"
  return "Current"
}

function incomeForMonth(month: MonthLabel): IncomeLine[] {
  return [
    { id: "pay-1", label: "Employer — direct deposit", expectedDate: `${month} 1`, amount: 2800, cleared: true },
    { id: "rental", label: "Rental income", expectedDate: `${month} 5`, amount: 450, cleared: true },
    { id: "pay-2", label: "Employer — direct deposit", expectedDate: `${month} 15`, amount: 2800, cleared: false },
    { id: "side", label: "Freelance (invoice)", expectedDate: `${month} 26`, amount: 600, cleared: false },
    { id: "pay-3", label: "Employer — direct deposit", expectedDate: `${month} 29`, amount: 2800, cleared: false },
  ]
}

function Leader({
  left,
  right,
  rightClassName,
  meta,
}: {
  left: ReactNode
  right: ReactNode
  rightClassName?: string
  meta?: ReactNode
}) {
  return (
    <div className="min-w-0 py-0.5">
      <div className="flex min-w-0 items-baseline text-sm">
        <span className="min-w-0 truncate text-slate-800">{left}</span>
        <span className="mx-2 min-w-[1.25rem] flex-1 border-b border-dotted border-slate-300" aria-hidden />
        <span className={cn("shrink-0 text-right font-mono tabular-nums", rightClassName)}>{right}</span>
      </div>
      {meta ? <p className="text-[11px] italic leading-snug text-slate-400">{meta}</p> : null}
    </div>
  )
}

function CategorySelect({
  value,
  onChange,
  options,
  label,
}: {
  value: string | null
  onChange: (next: string | null) => void
  options: { id: string; label: string }[]
  label: string
}) {
  return (
    <select
      aria-label={label}
      value={value ?? ""}
      onChange={(event) => onChange(event.target.value ? event.target.value : null)}
      className={cn(
        "max-w-[12.5rem] cursor-pointer rounded-[2px] border px-1.5 py-0.5 font-mono text-[11px] tabular-nums outline-none",
        value
          ? "border-slate-200 bg-white text-slate-700"
          : "border-rose-200 bg-amber-50 text-rose-700",
      )}
    >
      <option value="">[Assign ▾]</option>
      {options.map((option) => (
        <option key={option.id} value={option.id}>
          {option.label}
        </option>
      ))}
    </select>
  )
}

function AnnualMonthGauge({
  selectedMonth,
  allYearSelected,
  onSelectMonth,
  onSelectAllYear,
  budgetYear = DEFAULT_BUDGET_YEAR,
}: {
  selectedMonth: MonthLabel
  allYearSelected: boolean
  onSelectMonth: (month: MonthLabel) => void
  onSelectAllYear: () => void
  budgetYear?: number
}) {
  return (
    <div
      className="flex w-full min-w-0 items-center justify-end gap-0.5 bg-transparent font-sans"
      role="navigation"
      aria-label="Time scope"
    >
      {MONTH_LABELS.map((month, monthIndex) => {
        const flags = getMonthStripFlags(monthIndex, { budgetYear })
        const isSelected = !allYearSelected && selectedMonth === month
        const tooltip = `${monthLongNameFromLabel(month)} · ${monthGaugeStatusLabel(flags)}`
        return (
          <button
            key={month}
            type="button"
            onClick={() => onSelectMonth(month)}
            title={tooltip}
            aria-label={tooltip}
            aria-pressed={isSelected}
            className={cn(
              "shrink-0 cursor-pointer rounded-[2px] border px-2 py-1 text-[13px] font-medium transition-colors",
              isSelected
                ? "border-[#0087D2] bg-sky-100/80 font-semibold text-slate-600"
                : flags.isLive
                  ? "border-transparent bg-transparent text-slate-800 hover:bg-stone-200/60"
                  : flags.isFuture
                    ? "border-transparent bg-transparent text-slate-700 hover:bg-stone-200/60"
                    : "border-transparent bg-transparent text-slate-400 hover:bg-stone-200/60 hover:text-slate-600",
            )}
          >
            <span className="inline-flex items-center justify-center">
              {flags.isArchived ? (
                <Lock
                  className="mr-1 h-2.5 w-2.5 shrink-0 opacity-75"
                  strokeWidth={2}
                  aria-hidden
                />
              ) : null}
              {flags.isLive ? (
                <Star
                  className="mr-1 h-[11px] w-[11px] shrink-0 fill-amber-500 text-amber-500"
                  aria-hidden
                />
              ) : null}
              <span>{month}</span>
            </span>
          </button>
        )
      })}
      <span className="mx-1 h-3.5 w-px shrink-0 bg-stone-300" aria-hidden />
      <button
        type="button"
        onClick={onSelectAllYear}
        title={`All ${budgetYear}`}
        aria-label={`All ${budgetYear} forecast`}
        aria-pressed={allYearSelected}
        className={cn(
          "shrink-0 cursor-pointer rounded-[2px] border px-2 py-1 text-[13px] font-medium transition-colors",
          allYearSelected
            ? "border-[#0087D2] bg-sky-100/80 font-semibold text-slate-600"
            : "border-transparent bg-transparent text-slate-600 hover:bg-stone-200/60",
        )}
      >
        All {budgetYear}
      </button>
    </div>
  )
}

function BillStatusGutter({ status }: { status: BillStatus }) {
  if (status === "paid") {
    return (
      <span className="inline-flex w-[4.5rem] shrink-0 items-center justify-end gap-1 font-mono text-[10px] uppercase tracking-wide text-emerald-700">
        <ReceivedCheckIcon className="h-3.5 w-3.5 text-emerald-600" />
        Paid
      </span>
    )
  }
  if (status === "autodraft") {
    return (
      <span className="inline-flex w-[4.5rem] shrink-0 items-center justify-end gap-1 font-mono text-[10px] uppercase tracking-wide text-slate-700">
        <RefreshCw className="h-3 w-3 stroke-[1.8]" aria-hidden />
        Auto
      </span>
    )
  }
  if (status === "pay") {
    return (
      <span className="inline-flex w-[4.5rem] shrink-0 items-center justify-end font-mono text-[10px] font-semibold uppercase tracking-wide text-[#0087D2]">
        Pay
      </span>
    )
  }
  return (
    <span className="inline-flex w-[4.5rem] shrink-0 items-center justify-end font-mono text-[10px] font-semibold uppercase tracking-wide text-orange-700/90">
      Pending
    </span>
  )
}

function PlanDetailsDialog({
  open,
  onOpenChange,
  monthName,
  prevMonthName,
  livingLines,
  creditPayments,
  expectedCashout,
  daysToCashout,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  monthName: string
  prevMonthName: string
  livingLines: SnapshotLivingLine[]
  creditPayments: { id: string; label: string; additionalNeeded: number }[]
  expectedCashout: number
  daysToCashout: number
}) {
  const paidTotal = SNAPSHOT_BILLS.filter((bill) => bill.dueDay <= SNAPSHOT_AS_OF_DAY).reduce(
    (sum, bill) => sum + bill.amount,
    0,
  )
  const upcomingTotal = SNAPSHOT_BILLS.filter((bill) => bill.dueDay > SNAPSHOT_AS_OF_DAY).reduce(
    (sum, bill) => sum + bill.amount,
    0,
  )
  const billTotal = paidTotal + upcomingTotal
  const livingRows = livingLines.map((line) => ({
    id: line.id,
    label: line.name,
    amount: line.target,
    overage: Math.max(0, line.spent - line.target),
  }))
  const livingSubtotal = livingRows.reduce((sum, line) => sum + line.amount + line.overage, 0)
  const creditAdditionalTotal = creditPayments.reduce((sum, row) => sum + row.additionalNeeded, 0)
  const creditAdditionalRows = creditPayments.filter((row) => row.additionalNeeded > 0)
  const showCreditAdditional = creditAdditionalTotal > 0
  const cashoutStep = showCreditAdditional ? 5 : 4
  const cashoutShort = expectedCashout < 0

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[min(920px,94vh)] gap-0 overflow-hidden border-slate-200 bg-white p-0 sm:max-w-md">
        <div className="px-6 pb-4 pt-6">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold tracking-tight text-slate-800">
              {monthName} Plan Details
            </DialogTitle>
          </DialogHeader>
        </div>
        <div className="flex flex-col gap-6 border-y border-slate-100 bg-slate-50 px-6 py-6">
          <div className="flex items-start gap-4">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-200 text-sm font-bold text-slate-600">
              1
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-3">
                <h4 className="text-sm font-bold text-slate-600">Starting Funds</h4>
                <span className={cn("text-sm font-semibold tabular-nums text-slate-600", amountInter.className)}>
                  {fmtDollars(SNAPSHOT_STARTING_FUNDS)}
                </span>
              </div>
              <p className="mt-1 text-sm text-slate-600">
                The income you made in {prevMonthName} was set aside to fund {monthName}&apos;s Bills and Expenses
              </p>
            </div>
          </div>

          <div className="flex items-start gap-4">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0087D2]/20 text-sm font-bold text-[#0087D2]">
              2
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-3">
                <h4 className="text-sm font-bold text-[#0087D2]">Bills</h4>
                <span className={cn("text-sm font-semibold tabular-nums text-slate-900", amountInter.className)}>
                  {fmtDollars(billTotal)}
                </span>
              </div>
              <div className="mt-1.5 flex flex-col gap-1 border-l border-slate-200 pl-3">
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-[13px] text-slate-600">Paid Bills</span>
                  <span className={cn("pr-4 text-[13px] tabular-nums text-slate-600", amountInter.className)}>
                    {fmtDollars(paidTotal)}
                  </span>
                </div>
                <div className="flex items-baseline justify-between gap-3">
                  <span className="text-[13px] text-slate-600">Upcoming Bills</span>
                  <span className={cn("pr-4 text-[13px] tabular-nums text-slate-600", amountInter.className)}>
                    {fmtDollars(upcomingTotal)}
                  </span>
                </div>
              </div>
            </div>
          </div>

          <div className="flex items-start gap-4">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-orange-100/90 text-sm font-bold text-orange-700/90">
              3
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-3">
                <h4 className="text-sm font-bold text-orange-700/90">Living Expenses</h4>
                <span className={cn("text-sm font-semibold tabular-nums text-slate-900", amountInter.className)}>
                  {fmtDollars(livingSubtotal)}
                </span>
              </div>
              <ul className="mt-1.5 flex flex-col gap-1 border-l border-orange-200 pl-3">
                {livingRows.map((row) => (
                  <li key={row.id} className="flex flex-col gap-1">
                    <div className="flex items-baseline justify-between gap-3">
                      <span className="min-w-0 text-[13px] text-slate-600">{row.label}</span>
                      <span className={cn("shrink-0 pr-4 text-[13px] tabular-nums text-slate-600", amountInter.className)}>
                        {fmtDollars(row.amount)}
                      </span>
                    </div>
                    {row.overage > 0 ? (
                      <div className="flex items-baseline justify-between gap-3 pl-4">
                        <span className="min-w-0 text-[13px] italic text-slate-500">overage</span>
                        <span
                          style={{ fontStyle: "italic" }}
                          className={cn("shrink-0 pr-4 text-[13px] tabular-nums text-slate-600", amountInter.className)}
                        >
                          {fmtDollars(row.overage)}
                        </span>
                      </div>
                    ) : null}
                  </li>
                ))}
              </ul>
            </div>
          </div>

          {showCreditAdditional ? (
            <div className="flex items-start gap-4">
              <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-sky-100 text-sm font-bold text-[#0087D2]">
                4
              </div>
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-3">
                  <h4 className="text-sm font-bold text-[#0087D2]">
                    Additional Needed for Credit Card Payments
                  </h4>
                  <span className={cn("shrink-0 text-sm font-semibold tabular-nums text-slate-900", amountInter.className)}>
                    {fmtDollars(creditAdditionalTotal)}
                  </span>
                </div>
                <ul className="mt-1.5 flex flex-col gap-1 border-l border-sky-200 pl-3">
                  {creditAdditionalRows.map((row) => (
                    <li key={row.id} className="flex items-baseline justify-between gap-3">
                      <span className="min-w-0 text-[13px] text-slate-600">{row.label}</span>
                      <span className={cn("shrink-0 pr-4 text-[13px] tabular-nums text-slate-600", amountInter.className)}>
                        {fmtDollars(row.additionalNeeded)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          ) : null}

          <div className="flex items-start gap-4">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-sm font-bold text-emerald-700">
              {cashoutStep}
            </div>
            <div className="min-w-0 flex-1">
              <div className="flex items-baseline justify-between gap-3">
                <h4 className="text-sm font-bold text-emerald-700">
                  Expected Cashout
                  <span className="ml-1.5 font-normal italic text-emerald-700/70">
                    · in {daysToCashout} day{daysToCashout === 1 ? "" : "s"}
                  </span>
                </h4>
                <span
                  className={cn(
                    "shrink-0 text-sm font-semibold tabular-nums",
                    amountInter.className,
                    cashoutShort ? "text-rose-700" : "text-emerald-700",
                  )}
                >
                  {cashoutShort ? fmtSignedDollars(expectedCashout) : fmtDollars(expectedCashout)}
                </span>
              </div>
              <p className="mt-1 text-sm text-slate-600">
                {cashoutShort
                  ? "Your current budget exceeds Starting Funds. You might want to tighten up spending this month—any shortfall will need to be covered from your Stash."
                  : "You are on track to deposit these unused funds into your Stash at the end of the month."}
              </p>
            </div>
          </div>
        </div>
        <DialogFooter className="items-center border-t border-slate-100 bg-white px-6 py-4 sm:justify-between">
          <p className={cn("flex items-center gap-1.5 text-lg font-medium italic text-orange-700/90", myJourneyNav.className)}>
            {cashoutShort ? "Looks like a tight month - You can do this!" : "Planning for success"}
            <Sparkles className="h-4 w-4 text-orange-700/80" aria-hidden />
          </p>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="cursor-pointer rounded border border-slate-300 bg-white px-4 py-2 text-sm font-semibold uppercase tracking-wide text-slate-600 transition-colors hover:bg-slate-50"
          >
            Close
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

function CreditPaymentDetailsDialog({
  open,
  onOpenChange,
  monthName,
}: {
  open: boolean
  onOpenChange: (open: boolean) => void
  monthName: string
}) {
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[min(920px,94vh)] gap-0 overflow-hidden border-slate-200 bg-white p-0 sm:max-w-lg">
        <div className="px-6 pb-4 pt-6">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold tracking-tight text-slate-800">
              Credit Card Payments due in {monthName}
            </DialogTitle>
          </DialogHeader>
        </div>
        <div className="flex flex-col gap-6 border-y border-slate-100 bg-slate-50 px-6 py-6">
          <div className="flex items-start gap-4">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-[#0087D2]/20 text-sm font-bold text-[#0087D2]">
              1
            </div>
            <div className="min-w-0 flex-1">
              <h4 className="text-sm font-bold text-[#0087D2]">Payment Plan</h4>
              <p className="mt-1 text-sm leading-relaxed text-slate-600">
                What you plan to send the issuer. You can adjust it when you open the payment.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-4">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-orange-100/90 text-sm font-bold text-orange-700/90">
              2
            </div>
            <div className="min-w-0 flex-1">
              <h4 className="text-sm font-bold text-orange-700/90">From Your Reserves</h4>
              <p className="mt-1 text-sm leading-relaxed text-slate-600">
                As you were spending on the card, we were pulling money from your Living Expenses and
                Bills funds to cover those new purchases and placing it into a reserve. This is YOUR
                MONEY already set aside previously to apply to this CC payment.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-4">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-emerald-100 text-sm font-bold text-emerald-700">
              3
            </div>
            <div className="min-w-0 flex-1">
              <h4 className="text-sm font-bold text-emerald-700">Extra Payments</h4>
              <p className="mt-1 text-sm leading-relaxed text-slate-600">
                Additional payments from your {monthName} funds or your Stash.
              </p>
            </div>
          </div>

          <div className="flex items-start gap-4">
            <div className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-slate-200 text-sm font-bold text-slate-600">
              4
            </div>
            <div className="min-w-0 flex-1">
              <h4 className="text-sm font-bold text-slate-600">Status</h4>
              <div className="mt-1.5 grid grid-cols-[auto_minmax(0,1fr)] items-center gap-x-3 gap-y-2 text-sm leading-relaxed text-slate-600">
                <span className="inline-flex h-6 items-center justify-center rounded-[2px] border border-slate-300 bg-slate-100 px-2 text-[10px] font-bold uppercase tracking-wide text-slate-600">
                  Due
                </span>
                <p>Statement is closed. Payment is due.</p>
                <span className="inline-flex h-6 items-center justify-center rounded-[2px] border border-orange-200 bg-orange-50 px-2 text-[10px] font-bold uppercase tracking-wide text-orange-700/90">
                  Pending
                </span>
                <p>You marked it as a reminder that you&apos;ve initiated payment with the CC company.</p>
                <span className="inline-flex h-6 items-center justify-center rounded-[2px] border border-emerald-200 bg-emerald-50 px-2 text-[10px] font-bold uppercase tracking-wide text-emerald-700">
                  Paid
                </span>
                <p>A payment transaction has been matched to this statement.</p>
                <span className="inline-flex h-6 items-center justify-center rounded-[2px] border border-slate-300 bg-slate-100 px-2 text-[10px] font-bold uppercase tracking-wide text-slate-600">
                  Settled
                </span>
                <p>The funding split is locked and applied. This statement is done.</p>
              </div>
            </div>
          </div>
        </div>
        <DialogFooter className="items-center border-t border-slate-100 bg-white px-6 py-4 sm:justify-between">
          <p className={cn("flex items-center gap-1.5 text-lg font-medium italic text-orange-700/90", myJourneyNav.className)}>
            You&apos;ve already done the hard part.
            <Sparkles className="h-4 w-4 text-orange-700/80" aria-hidden />
          </p>
          <button
            type="button"
            onClick={() => onOpenChange(false)}
            className="cursor-pointer rounded border border-slate-300 bg-white px-4 py-2 text-sm font-semibold uppercase tracking-wide text-slate-600 transition-colors hover:bg-slate-50"
          >
            Close
          </button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/**
 * Logbook inside the 1280px Surgical Cockpit.
 * Folder tabs stay on the canvas. Nothing on this page opens a drawer or modal.
 */
export function LogbookWorkspace({ mode = "chair" }: { mode?: "chair" | "now" }) {
  const router = useRouter()
  const { selectedMonth, setSelectedMonth } = useMonthSelection()
  const { stashBalance, adjustStash } = useStashBalance()
  const [allYearSelected, setAllYearSelected] = useState(false)
  const [activeTab, setActiveTab] = useState<LogbookTab>(mode === "now" ? "snapshot" : "plan")
  const [activityFocus, setActivityFocus] = useState<"all" | "unassigned">("all")

  const selectMonth = (month: MonthLabel) => {
    setSelectedMonth(month)
    setAllYearSelected(false)
    setActiveTab(mode === "now" ? "snapshot" : "plan")
    setActivityFocus("all")
  }

  const selectAllYear = () => {
    setAllYearSelected(true)
  }
  const [assignments, setAssignments] = useState<Record<string, string | null>>({})
  const [activityOverrides, setActivityOverrides] = useState<Record<string, LogbookActivitySave>>({})
  const [budgets, setBudgets] = useState<Record<string, number>>({})
  const [billsReviewed, setBillsReviewed] = useState(false)
  const [planDetailsOpen, setPlanDetailsOpen] = useState(false)
  const [billsTotalInfoOpen, setBillsTotalInfoOpen] = useState(false)
  const [plannedSpendingInfoOpen, setPlannedSpendingInfoOpen] = useState(false)
  const { stashSpending, addStashSpending, updateStashSpending } = usePlannedStashSpending()
  const [purchaseOpen, setPurchaseOpen] = useState(false)
  const [purchaseEditId, setPurchaseEditId] = useState<string | null>(null)
  const [purchaseName, setPurchaseName] = useState("")
  const [purchaseAmount, setPurchaseAmount] = useState("")
  const [purchaseMonth, setPurchaseMonth] = useState<MonthLabel>("Dec")
  const [purchaseDay, setPurchaseDay] = useState("1")
  const [purchaseApplyTo, setPurchaseApplyTo] = useState<PlannedStashSpendingApplyTo>("direct-stash")
  const [creditPaymentDetailsOpen, setCreditPaymentDetailsOpen] = useState(false)
  const [clearingStatement, setClearingStatement] = useState<CreditClearingStatement | null>(null)
  const [savedClearings, setSavedClearings] = useState<Record<string, SavedCreditClearing>>({})
  const [cardPayUrls, setCardPayUrls] = useState<Record<string, string>>({})
  const [planCardLink, setPlanCardLink] = useState<"bills" | "living" | "credit" | null>(null)
  const [shortfallAck, setShortfallAck] = useState(false)
  const [lockNote, setLockNote] = useState<string | null>(null)
  const [billPaidOverrides] = useState<Record<string, boolean>>({})
  const [billAmountOverrides, setBillAmountOverrides] = useState<Record<string, number>>({})
  const [billDueOverrides, setBillDueOverrides] = useState<Record<string, number>>({})
  const [billModeOverrides, setBillModeOverrides] = useState<
    Record<string, SnapshotBill["paymentMode"]>
  >({})
  const [livingEditId, setLivingEditId] = useState<string | null>(null)
  const [livingTargetDraft, setLivingTargetDraft] = useState("")
  const [livingTargetEditText, setLivingTargetEditText] = useState("")
  const [livingNameDraft, setLivingNameDraft] = useState("")
  const [renamingLiving, setRenamingLiving] = useState(false)
  const livingNameAtRenameStart = useRef("")
  const skipLivingRenameCancel = useRef(false)
  const [editingLivingTarget, setEditingLivingTarget] = useState(false)
  const skipLivingTargetCancel = useRef(false)
  const [livingDeleteOpen, setLivingDeleteOpen] = useState(false)
  const [removedLivingIds, setRemovedLivingIds] = useState<Partial<Record<MonthLabel, string[]>>>({})
  const [livingNameOverrides, setLivingNameOverrides] = useState<Record<string, string>>({})
  const [paidBillsCollapsed, setPaidBillsCollapsed] = useState(true)
  const [addedBills, setAddedBills] = useState<SnapshotBill[]>([])
  const [newBillOpen, setNewBillOpen] = useState(false)
  const [newBillName, setNewBillName] = useState("")
  const [newBillAmount, setNewBillAmount] = useState("")
  const [newBillDue, setNewBillDue] = useState("")
  const [newBillRecurring, setNewBillRecurring] = useState(true)
  const [addedLivingByMonth, setAddedLivingByMonth] = useState<
    Partial<Record<MonthLabel, SnapshotLivingLine[]>>
  >({})
  const [newExpenseOpen, setNewExpenseOpen] = useState(false)
  const [newExpenseName, setNewExpenseName] = useState("")
  const [newExpenseFunded, setNewExpenseFunded] = useState("0")
  const [newExpenseFundedEditText, setNewExpenseFundedEditText] = useState("0")
  const [editingNewExpenseFunded, setEditingNewExpenseFunded] = useState(false)
  const skipNewExpenseFundedCancel = useRef(false)
  const [billEditId, setBillEditId] = useState<string | null>(null)
  const [billAmountDraft, setBillAmountDraft] = useState("")
  const [billDueDraft, setBillDueDraft] = useState("")
  const [billRecurringDraft, setBillRecurringDraft] = useState(true)

  const monthName = monthLongNameFromLabel(selectedMonth)
  const monthAbbrev = selectedMonth
  const selectedMonthIndex = monthIndexFromLabel(selectedMonth) ?? 0
  const selectedMonthFlags = getMonthStripFlags(selectedMonthIndex, {
    budgetYear: DEFAULT_BUDGET_YEAR,
  })
  const isArchivedMonth = selectedMonthFlags.isArchived
  const nextMonthLabel = monthLongNameFromLabel(
    MONTH_LABELS[(selectedMonthIndex + 1) % 12] as MonthLabel,
  )
  const prevMonthName = monthLongNameFromLabel(
    MONTH_LABELS[(selectedMonthIndex + 11) % 12] as MonthLabel,
  )
  const daysToCashout = useMemo(() => {
    const now = new Date()
    const day = Math.min(now.getDate(), new Date(DEFAULT_BUDGET_YEAR, selectedMonthIndex + 1, 0).getDate())
    const anchor = new Date(DEFAULT_BUDGET_YEAR, selectedMonthIndex, day)
    const nextFirst = new Date(DEFAULT_BUDGET_YEAR, selectedMonthIndex + 1, 1)
    return Math.max(0, Math.ceil((nextFirst.getTime() - anchor.getTime()) / (24 * 60 * 60 * 1000)))
  }, [selectedMonthIndex])

  const monthStashSpending = useMemo(
    () =>
      stashSpending
        .filter((item) => item.monthIndex === selectedMonthIndex)
        .sort((a, b) => a.day - b.day || a.name.localeCompare(b.name)),
    [stashSpending, selectedMonthIndex],
  )

  const openStashSpending = (id?: string) => {
    const existing = id ? stashSpending.find((item) => item.id === id) : undefined
    setPurchaseEditId(existing?.id ?? null)
    setPurchaseName(existing?.name ?? "")
    setPurchaseAmount(existing ? String(existing.amount) : "")
    setPurchaseMonth(existing ? (MONTH_LABELS[existing.monthIndex] ?? selectedMonth) : selectedMonth)
    setPurchaseDay(existing ? String(existing.day) : "1")
    setPurchaseApplyTo(existing?.applyTo ?? "direct-stash")
    setPurchaseOpen(true)
  }

  const saveStashSpending = () => {
    const name = purchaseName.trim()
    const amount = Number.parseInt(purchaseAmount || "0", 10)
    if (!name || !Number.isFinite(amount) || amount <= 0) return
    const monthIndex = monthIndexFromLabel(purchaseMonth) ?? selectedMonthIndex
    const day = Math.min(31, Math.max(1, Number.parseInt(purchaseDay || "1", 10) || 1))
    const closed = getMonthStripFlags(monthIndex, { budgetYear: DEFAULT_BUDGET_YEAR }).isArchived
    if (closed) {
      const original = purchaseEditId ? stashSpending.find((item) => item.id === purchaseEditId) : undefined
      if (!original || original.monthIndex !== monthIndex) return
    }
    const payload = { name, amount, monthIndex, day, applyTo: purchaseApplyTo }
    if (purchaseEditId) updateStashSpending(purchaseEditId, payload)
    else addStashSpending(payload)
    setPurchaseOpen(false)
  }

  const assignCategory = (txnId: string, categoryId: string | null) => {
    setAssignments((current) => ({ ...current, [txnId]: categoryId }))
    setActivityOverrides((current) => {
      if (!current[txnId]) return current
      const next = { ...current }
      delete next[txnId]
      return next
    })
    setLockNote(null)
  }

  const saveActivityFromModal = (rowId: string, patch: LogbookActivitySave) => {
    setAssignments((current) => ({ ...current, [rowId]: patch.categoryId }))
    setActivityOverrides((current) => ({ ...current, [rowId]: patch }))
    setLockNote(null)
  }

  const displayCategory = (txn: LogTxn) => activityOverrides[txn.id]?.categoryId ?? effectiveCategory(txn, assignments)

  const countsTowardMonth = (txn: LogTxn) => {
    const patch = activityOverrides[txn.id]
    if (!patch) return true
    return !patch.fromStash && patch.budgetMonthLabel === selectedMonth
  }

  const setLivingBudget = (id: string, budgeted: number) => {
    setBudgets((current) => ({ ...current, [id]: budgeted }))
  }

  const cycles = useMemo(() => {
    return BASE_CREDIT_CYCLES.map((cycle) => {
      const key = reserveKey(cycle.id)
      let reserveDelta = 0
      let spendDelta = 0
      for (const txn of MONTH_ACTIVITY) {
        const effective = countsTowardMonth(txn) ? displayCategory(txn) : null
        if (effective === key) {
          reserveDelta += txn.amount
          if (cycle.tier === 2) spendDelta += txn.amount
        }
        if (txn.categoryId === key) {
          reserveDelta -= txn.amount
          if (cycle.tier === 2) spendDelta -= txn.amount
        }
      }
      return {
        ...cycle,
        newSpending: cycle.newSpending + spendDelta,
        reservedPaymentFunds: cycle.reservedPaymentFunds + reserveDelta,
      }
    })
  }, [activityOverrides, assignments, selectedMonth])

  const livingLines = useMemo(() => {
    const removed = new Set(removedLivingIds[selectedMonth] ?? [])
    const withMonthState = (line: SnapshotLivingLine) => {
      let delta = 0
      for (const txn of MONTH_ACTIVITY) {
        const effective = countsTowardMonth(txn) ? displayCategory(txn) : null
        if (effective === line.id) delta += txn.amount
        if (txn.categoryId === line.id) delta -= txn.amount
      }
      const budgeted = budgets[line.id] ?? line.target
      const renamed = livingNameOverrides[`${selectedMonth}:${line.id}`]?.trim()
      return {
        ...line,
        name: renamed || line.name,
        shortName: renamed || line.shortName,
        target: budgeted,
        spent: line.spent + delta,
      }
    }
    const fromTemplate = LIVING_FUNDS.filter((line) => !removed.has(line.id)).map(withMonthState)
    const addedThisMonth = (addedLivingByMonth[selectedMonth] ?? [])
      .filter((line) => !removed.has(line.id))
      .map(withMonthState)
    return [...fromTemplate, ...addedThisMonth]
  }, [
    activityOverrides,
    addedLivingByMonth,
    assignments,
    budgets,
    livingNameOverrides,
    removedLivingIds,
    selectedMonth,
  ])

  const assignOptions = useMemo(() => {
    const extras: { id: string; label: string }[] = []
    for (const txn of MONTH_ACTIVITY) {
      const categoryId = activityOverrides[txn.id]?.categoryId
      if (categoryId === "stash" && !extras.some((option) => option.id === "stash")) {
        extras.push({ id: "stash", label: "My Stash" })
      }
      if (categoryId?.startsWith("bill:") && !extras.some((option) => option.id === categoryId)) {
        const bill = SNAPSHOT_BILLS.find((item) => item.id === categoryId.slice("bill:".length))
        extras.push({ id: categoryId, label: bill?.listName ?? "Bill" })
      }
    }
    return [
      ...livingLines.map((line) => ({ id: line.id, label: line.shortName })),
      ...extras,
      ...cycles.map((cycle) => ({
        id: reserveKey(cycle.id),
        label:
          cycle.tier === 1
            ? `${cycle.cardLabel} · ${cycle.lastFour} Due (+)`
            : `${cycle.cardLabel} · ${cycle.lastFour} Building (+)`,
      })),
    ]
  }, [activityOverrides, cycles, livingLines])

  const cycleStampFor = (txn: LogTxn) => {
    const categoryId = displayCategory(txn)
    if (!countsTowardMonth(txn)) return "Another statement"
    if (!categoryId) return "Unassigned"
    if (categoryId === "stash") return "My Stash"
    if (categoryId.startsWith("bill:")) return "Bills"
    if (categoryId.startsWith("reserve:")) {
      const cycle = cycles.find((item) => reserveKey(item.id) === categoryId)
      return cycle ? `${cycle.cardLabel} · ${cycle.cycleLabel}` : "Card cycle"
    }
    return `${monthName} Living`
  }

  const snapshotBills = useMemo(() => {
    const paid = SNAPSHOT_BILLS.filter((bill) => bill.dueDay <= SNAPSHOT_AS_OF_DAY)
    const upcoming = SNAPSHOT_BILLS.filter((bill) => bill.dueDay > SNAPSHOT_AS_OF_DAY)
    return {
      paidCount: paid.length,
      paidTotal: paid.reduce((sum, bill) => sum + bill.amount, 0),
      upcomingCount: upcoming.length,
      upcomingTotal: upcoming.reduce((sum, bill) => sum + bill.amount, 0),
      total: SNAPSHOT_BILLS.reduce((sum, bill) => sum + bill.amount, 0),
    }
  }, [])

  const livingUnspent = livingLines.reduce((sum, line) => sum + Math.max(0, line.target - line.spent), 0)
  const livingLiability = livingLines.reduce((sum, line) => sum + Math.max(line.target, line.spent), 0)
  const livingFundedTotal = livingLines.reduce((sum, line) => sum + line.target, 0)
  const livingSpentTotal = livingLines.reduce((sum, line) => sum + line.spent, 0)
  const livingRemainingTotal = livingFundedTotal - livingSpentTotal
  const unassignedSpent = MONTH_ACTIVITY.reduce((sum, txn) => {
    if (!countsTowardMonth(txn)) return sum
    if (txn.billId || displayCategory(txn)?.startsWith("bill:")) return sum
    if (displayCategory(txn)) return sum
    return sum + txn.amount
  }, 0)
  const livingFundsEquation = livingLiability + unassignedSpent
  const tier1Due = cycles
    .filter((cycle) => cycle.tier === 1 && cycle.dueDateLabel)
    .sort((a, b) => creditDueSortKey(a.dueDateLabel!) - creditDueSortKey(b.dueDateLabel!))
  const tier2Open = cycles.filter((cycle) => cycle.tier === 2)
  const tier1Short = tier1Due.filter((cycle) => cycle.reservedPaymentFunds < cycle.minimumDue)
  // Month funds available for CC top-ups before any card draws (Expected Cashout pre-CC).
  const monthPoolBeforeCards = Math.max(
    0,
    SNAPSHOT_STARTING_FUNDS - snapshotBills.total - livingLiability - unassignedSpent,
  )
  const creditPaymentRows = (() => {
    let monthRemaining = monthPoolBeforeCards
    let stashRemaining = Math.max(0, stashBalance)
    const rows: Array<
      (typeof tier1Due)[number] & {
        payment: number
        fromReserve: number
        fromMonthFunds: number
        fromStash: number
        additionalNeeded: number
        paid: boolean
        markedPending: boolean
        settled: boolean
        belowMin: boolean
      }
    > = []
    for (const cycle of tier1Due) {
      const due = cycle.dueDateLabel ? parseCreditDue(cycle.dueDateLabel) : null
      if (!due || due.monthIndex !== selectedMonthIndex) continue
      const saved = savedClearings[cycle.id]
      let fromReserve: number
      let fromMonthFunds: number
      let fromStash: number
      let payment: number
      if (saved) {
        fromReserve = saved.reserveUsed
        fromMonthFunds = saved.fromMonthFunds
        fromStash = saved.fromStash
        payment = saved.payment
        monthRemaining = Math.max(0, Math.round((monthRemaining - fromMonthFunds) * 100) / 100)
        stashRemaining = Math.max(0, Math.round((stashRemaining - fromStash) * 100) / 100)
      } else {
        const funding = initialCreditFundingToMinDue({
          availableReserve: cycle.reservedPaymentFunds,
          minimumDue: cycle.minimumDue,
          availableMonthFunds: monthRemaining,
          availableStash: stashRemaining,
        })
        fromReserve = funding.reserveUsed
        fromMonthFunds = funding.fromMonthFunds
        fromStash = funding.fromStash
        payment = clearingPayment(funding)
        monthRemaining = Math.max(0, Math.round((monthRemaining - fromMonthFunds) * 100) / 100)
        stashRemaining = Math.max(0, Math.round((stashRemaining - fromStash) * 100) / 100)
      }
      const demo = cycle.demoStatus
      const markedPending =
        saved?.markedPending ?? demo === "pending"
      // Prefer saved settlement flags so Undo settle can override demo defaults.
      const settled = saved
        ? saved.settled === true
        : demo === "settled"
      const paid =
        settled ||
        demo === "paid" ||
        (!markedPending && creditPaymentIsPaid(due, selectedMonthIndex, selectedMonthFlags))
      rows.push({
        ...cycle,
        payment,
        fromReserve,
        fromMonthFunds,
        fromStash,
        additionalNeeded: fromMonthFunds,
        paid,
        markedPending,
        settled,
        belowMin: cycle.minimumDue > 0 && payment + 0.001 < cycle.minimumDue,
      })
    }
    return rows
  })()
  const additionalFundsNeededForCards = creditPaymentRows.reduce(
    (sum, row) => sum + row.fromMonthFunds,
    0,
  )
  const expectedNet =
    SNAPSHOT_STARTING_FUNDS -
    snapshotBills.total -
    livingLiability -
    additionalFundsNeededForCards -
    unassignedSpent
  const projectedCashout = expectedNet + livingUnspent
  const stashAfter = stashBalance + projectedCashout

  const activityRows = [...MONTH_ACTIVITY].sort((a, b) => b.day - a.day)
  const uncategorized = activityRows.filter((txn) => countsTowardMonth(txn) && !displayCategory(txn))
  const unassignedCount = uncategorized.length
  const visibleActivityRows = activityFocus === "unassigned" ? uncategorized : activityRows
  const recentRows = activityRows.map((txn) => {
    const patch = activityOverrides[txn.id]
    const categoryId = displayCategory(txn)
    const living = livingLines.find((line) => line.id === categoryId)
    const cycle = cycles.find((item) => reserveKey(item.id) === categoryId)
    const billName = categoryId?.startsWith("bill:")
      ? SNAPSHOT_BILLS.find((bill) => bill.id === categoryId.slice("bill:".length))?.listName
      : null
    return {
      id: txn.id,
      dateLabel: `${monthAbbrev} ${txn.day}`,
      source: txn.merchant,
      category:
        patch?.category ||
        living?.shortName ||
        (cycle ? `${cycle.cardLabel} · ${cycle.lastFour}` : null) ||
        billName ||
        (categoryId === "stash" ? "Stash" : "Unassigned"),
      flow: "Expense" as const,
      actual: txn.amount,
      budgetMonthLabel: patch?.budgetMonthLabel ?? selectedMonth,
      fromStash: patch?.fromStash ?? false,
      appliedToKey:
        patch?.appliedToKey ??
        (categoryId
          ? categoryId.startsWith("reserve:") || categoryId.startsWith("bill:")
            ? categoryId
            : categoryId === "stash"
              ? "stash:direct"
              : `living:${categoryId}`
          : ""),
      accountLabel: "Linked Checking",
    }
  })
  const activeRecentRows = recentRows.filter(
    (row) => !row.fromStash && row.budgetMonthLabel === selectedMonth,
  )

  const incomeLines = incomeForMonth(selectedMonth)
  const incomeTotal = incomeLines.reduce((sum, line) => sum + line.amount, 0)

  const budgetBills = useMemo(() => {
    const withOverrides = (bill: SnapshotBill) => ({
      ...bill,
      amount: billAmountOverrides[bill.id] ?? bill.amount,
      dueDay: billDueOverrides[bill.id] ?? bill.dueDay,
      paymentMode: billModeOverrides[bill.id] ?? bill.paymentMode,
    })
    return [...PLAN_BILLS.map(withOverrides), ...addedBills.map(withOverrides)]
  }, [addedBills, billAmountOverrides, billDueOverrides, billModeOverrides])

  const budgetBillStatus = (bill: SnapshotBill): BillStatus => {
    if (billPaidOverrides[bill.id] === true) return "paid"
    if (billPaidOverrides[bill.id] === false) {
      return bill.paymentMode === "manual" ? "pay" : "autodraft"
    }
    if (isArchivedMonth) return "paid"
    return getBillStatus(bill, SNAPSHOT_AS_OF_DAY)
  }

  const planBillTotals = useMemo(() => {
    const unpaid = budgetBills.filter((bill) => budgetBillStatus(bill) !== "paid")
    return {
      total: budgetBills.reduce(
        (sum, bill) => sum + billRowAmount(bill, budgetBillStatus(bill)),
        0,
      ),
      unpaid: unpaid.reduce((sum, bill) => sum + bill.amount, 0),
    }
  }, [budgetBills, billPaidOverrides, isArchivedMonth])

  const orderedBudgetBills = useMemo(
    () =>
      [...budgetBills].sort(
        (a, b) => a.dueDay - b.dueDay || a.listName.localeCompare(b.listName),
      ),
    [budgetBills],
  )

  const paidBudgetBills = orderedBudgetBills.filter((bill) => budgetBillStatus(bill) === "paid")
  const paidBillsTotal = paidBudgetBills.reduce(
    (sum, bill) => sum + billRowAmount(bill, "paid"),
    0,
  )
  const visibleBudgetBills = (() => {
    const rows: Array<
      { kind: "paid-total" } | { kind: "bill"; bill: (typeof orderedBudgetBills)[number] }
    > = []
    let foldedPaid = false
    for (const bill of orderedBudgetBills) {
      if (budgetBillStatus(bill) === "paid") {
        if (!foldedPaid) {
          rows.push({ kind: "paid-total" })
          foldedPaid = true
        }
        if (paidBillsCollapsed) continue
      }
      rows.push({ kind: "bill", bill })
    }
    return rows
  })()

  const editingLiving = livingLines.find((line) => line.id === livingEditId) ?? null
  const editingLivingGlyph = editingLiving ? SNAPSHOT_LIVING_GLYPH[editingLiving.id] : null
  const editingLivingFunded = Math.max(0, Number(livingTargetDraft) || 0)
  const editingLivingRemaining = editingLiving ? editingLivingFunded - editingLiving.spent : 0
  const editingLivingIsMonthOnly = !!editingLiving?.id.startsWith("added-living-")
  const livingForwardMonthRange =
    selectedMonth === MONTH_LABELS[MONTH_LABELS.length - 1]
      ? selectedMonth
      : `${selectedMonth} - ${MONTH_LABELS[MONTH_LABELS.length - 1]}`
  const livingDeleteTxnCount = editingLiving
    ? MONTH_ACTIVITY.filter(
        (txn) => countsTowardMonth(txn) && displayCategory(txn) === editingLiving.id,
      ).length
    : 0
  const livingEditDirty =
    !!editingLiving &&
    (livingNameDraft.trim() !== editingLiving.name ||
      editingLivingFunded !== editingLiving.target)
  const editingBill = budgetBills.find((bill) => bill.id === billEditId) ?? null

  const openLivingEdit = (line: SnapshotLivingLine) => {
    setLivingEditId(line.id)
    setLivingTargetDraft(String(line.target))
    setLivingTargetEditText(String(line.target))
    setLivingNameDraft(line.name)
    setRenamingLiving(false)
    setEditingLivingTarget(false)
    setLivingDeleteOpen(false)
  }

  const closeLivingEdit = () => {
    setLivingEditId(null)
    setRenamingLiving(false)
    setEditingLivingTarget(false)
    setLivingDeleteOpen(false)
  }

  const startLivingRename = () => {
    livingNameAtRenameStart.current = livingNameDraft
    setRenamingLiving(true)
  }

  const cancelLivingRename = () => {
    if (skipLivingRenameCancel.current) {
      skipLivingRenameCancel.current = false
      setRenamingLiving(false)
      return
    }
    setLivingNameDraft(livingNameAtRenameStart.current)
    setRenamingLiving(false)
  }

  const commitLivingRename = () => {
    setRenamingLiving(false)
  }

  const startLivingTargetEdit = () => {
    setLivingTargetEditText(livingTargetDraft)
    setEditingLivingTarget(true)
  }

  const cancelLivingTargetEdit = () => {
    if (skipLivingTargetCancel.current) {
      skipLivingTargetCancel.current = false
      setEditingLivingTarget(false)
      return
    }
    setLivingTargetEditText(livingTargetDraft)
    setEditingLivingTarget(false)
  }

  const commitLivingTargetDraft = () => {
    setLivingTargetDraft(String(Math.max(0, Number(livingTargetEditText) || 0)))
    setEditingLivingTarget(false)
  }

  const saveLivingEdit = () => {
    if (!livingEditId) return
    const trimmed = livingNameDraft.trim()
    if (trimmed) {
      const isMonthOnly = livingEditId.startsWith("added-living-")
      const start = MONTH_LABELS.indexOf(selectedMonth)
      const monthsToRename = isMonthOnly
        ? ([selectedMonth] as MonthLabel[])
        : start >= 0
          ? MONTH_LABELS.slice(start)
          : ([selectedMonth] as MonthLabel[])
      setLivingNameOverrides((current) => {
        const next = { ...current }
        for (const month of monthsToRename) {
          next[`${month}:${livingEditId}`] = trimmed
        }
        return next
      })
    }
    setLivingBudget(livingEditId, Math.max(0, Number(livingTargetDraft) || 0))
    closeLivingEdit()
  }

  const confirmLivingDelete = () => {
    if (!editingLiving) return
    const id = editingLiving.id
    const isMonthOnly = id.startsWith("added-living-")

    const txnIds = MONTH_ACTIVITY.filter(
      (txn) => countsTowardMonth(txn) && displayCategory(txn) === id,
    ).map((txn) => txn.id)
    if (txnIds.length > 0) {
      setAssignments((current) => {
        const next = { ...current }
        for (const txnId of txnIds) next[txnId] = null
        return next
      })
      setActivityOverrides((current) => {
        let changed = false
        const next = { ...current }
        for (const txnId of txnIds) {
          const patch = next[txnId]
          if (!patch) continue
          next[txnId] = { ...patch, categoryId: null }
          changed = true
        }
        return changed ? next : current
      })
    }

    if (isMonthOnly) {
      setAddedLivingByMonth((current) => ({
        ...current,
        [selectedMonth]: (current[selectedMonth] ?? []).filter((line) => line.id !== id),
      }))
    } else {
      const start = MONTH_LABELS.indexOf(selectedMonth)
      const monthsToArchive =
        start >= 0 ? MONTH_LABELS.slice(start) : ([selectedMonth] as MonthLabel[])
      setRemovedLivingIds((current) => {
        const next = { ...current }
        for (const month of monthsToArchive) {
          const existing = next[month] ?? []
          if (!existing.includes(id)) next[month] = [...existing, id]
        }
        return next
      })
    }
    closeLivingEdit()
  }

  const openNewExpense = () => {
    setNewExpenseName("")
    setNewExpenseFunded("0")
    setNewExpenseFundedEditText("0")
    setEditingNewExpenseFunded(false)
    setNewExpenseOpen(true)
  }

  const newExpenseFundedAmount = Math.max(0, Number(newExpenseFunded) || 0)

  const startNewExpenseFundedEdit = () => {
    setNewExpenseFundedEditText(newExpenseFunded)
    setEditingNewExpenseFunded(true)
  }

  const cancelNewExpenseFunded = () => {
    if (skipNewExpenseFundedCancel.current) {
      skipNewExpenseFundedCancel.current = false
      setEditingNewExpenseFunded(false)
      return
    }
    setNewExpenseFundedEditText(newExpenseFunded)
    setEditingNewExpenseFunded(false)
  }

  const commitNewExpenseFunded = () => {
    setNewExpenseFunded(String(Math.max(0, Number(newExpenseFundedEditText) || 0)))
    setEditingNewExpenseFunded(false)
  }

  const saveNewExpense = () => {
    const name = newExpenseName.trim()
    if (!name) return
    const funded = newExpenseFundedAmount
    const id = `added-living-${selectedMonth}-${Date.now()}`
    setAddedLivingByMonth((current) => ({
      ...current,
      [selectedMonth]: [
        ...(current[selectedMonth] ?? []),
        {
          id,
          name,
          shortName: name,
          target: funded,
          spent: 0,
        },
      ],
    }))
    setBudgets((current) => ({ ...current, [id]: funded }))
    setNewExpenseOpen(false)
  }

  const openBillEdit = (bill: SnapshotBill) => {
    setBillEditId(bill.id)
    setBillAmountDraft(String(bill.amount))
    setBillDueDraft(String(bill.dueDay))
    setBillRecurringDraft(bill.paymentMode === "autodraft")
  }

  const saveBillEdit = () => {
    if (!billEditId) return
    const amount = Math.max(0, Number(billAmountDraft) || 0)
    const dueDay = Math.min(28, Math.max(1, Math.round(Number(billDueDraft) || 1)))
    setBillAmountOverrides((current) => ({ ...current, [billEditId]: amount }))
    setBillDueOverrides((current) => ({ ...current, [billEditId]: dueDay }))
    setBillModeOverrides((current) => ({
      ...current,
      [billEditId]: billRecurringDraft ? "autodraft" : "manual",
    }))
    setBillEditId(null)
  }

  const openNewBill = () => {
    setNewBillName("")
    setNewBillAmount("")
    setNewBillDue("")
    setNewBillRecurring(true)
    setNewBillOpen(true)
  }

  const saveNewBill = () => {
    const name = newBillName.trim()
    if (!name) return
    const amount = Math.max(0, Number(newBillAmount) || 0)
    const dueDay = Math.min(28, Math.max(1, Math.round(Number(newBillDue) || 1)))
    setAddedBills((current) => [
      ...current,
      {
        id: `added-${current.length}-${dueDay}-${amount}`,
        listName: name,
        dueDay,
        amount,
        paymentMode: newBillRecurring ? "autodraft" : "manual",
      },
    ])
    setNewBillOpen(false)
  }

  const categorizationClear = uncategorized.length === 0
  const minimumsClear = tier1Short.length === 0 || shortfallAck
  const readyToLock = categorizationClear && billsReviewed && minimumsClear

  const saveCreditClearing = (draft: CreditClearingDraft, intent: CreditClearingSaveIntent = "plan") => {
    if (!clearingStatement) return
    const payment = clearingPayment(draft)
    const remaining = Math.round(Math.max(0, clearingStatement.availableReserve - draft.reserveUsed) * 100) / 100
    const remainingToStash = draft.remainingChoice === "stash" ? remaining : 0
    const previous = savedClearings[clearingStatement.id]
    const previousDelta = previous ? previous.remainingToStash - previous.fromStash : 0
    const markedPending =
      intent === "pending" ? true : intent === "due" ? false : previous?.markedPending ?? false
    const settled =
      intent === "settle"
        ? true
        : intent === "undo-settle" || intent === "due" || intent === "pending"
          ? false
          : previous?.settled
    // Undo settle does not reverse Stash again here; split stays, status returns to Paid.
    if (intent !== "undo-settle") {
      adjustStash(remainingToStash - draft.fromStash - previousDelta)
    }
    setSavedClearings((current) => ({
      ...current,
      [clearingStatement.id]: {
        reserveUsed: draft.reserveUsed,
        fromMonthFunds: draft.fromMonthFunds,
        fromStash: draft.fromStash,
        remainingToStash: intent === "undo-settle" ? previous?.remainingToStash ?? 0 : remainingToStash,
        payment,
        markedPending,
        settled,
      },
    }))
  }

  const clearingRow = clearingStatement
    ? creditPaymentRows.find((cycle) => cycle.id === clearingStatement.id)
    : undefined
  const clearingStatus: CreditPaymentPlanStatus = clearingRow?.settled
    ? "settled"
    : clearingRow?.markedPending
      ? "pending"
      : clearingRow?.paid
        ? "paid"
        : "planned"

  const matchedTransactionFor = (cycleId: string) => {
    if (cycleId === "citi-cycle-dec-paid") {
      return {
        id: "txn-citi-pay-dec",
        dateLabel: "Dec 4, 2026",
        payee: "CITI CARD ONLINE PAYMENT",
        amount: 325,
      }
    }
    if (cycleId === "chase-cycle-dec-settled") {
      return {
        id: "txn-chase-pay-dec",
        dateLabel: "Dec 7, 2026",
        payee: "CHASE CREDIT CRD EPAY",
        amount: 155,
      }
    }
    return undefined
  }

  const cardModals = useLogbookCardModals({
    selectedMonth,
    activityRows: recentRows,
    livingLines,
    billsTotal: snapshotBills.total,
    expectedNet,
    unassignedSpent,
    onSaveActivity: saveActivityFromModal,
  })

  return (
    <div className="bg-stone-100 px-4 pb-6 pt-7 font-mono text-slate-800">
      <header aria-labelledby="logbook-heading">
        <div className="flex items-end gap-6">
          <h1
            id="logbook-heading"
            className="flex shrink-0 items-center gap-2.5 font-sans text-2xl font-semibold leading-[1.15] tracking-[-0.02em] text-slate-600"
          >
            {mode === "now" ? (
              <Clock className="h-7 w-7 shrink-0 stroke-[1.5] text-[#0087D2]" aria-hidden />
            ) : (
              <ShipWheel className="h-7 w-7 shrink-0 stroke-[1.5] text-[#0087D2]" aria-hidden />
            )}
            <span className="min-w-0 truncate">{mode === "now" ? "Now" : "Captain's Chair"}</span>
          </h1>
          <div className="flex min-w-0 flex-1 items-end">
            <AnnualMonthGauge
              selectedMonth={selectedMonth}
              allYearSelected={allYearSelected}
              onSelectMonth={selectMonth}
              onSelectAllYear={selectAllYear}
            />
          </div>
        </div>

        {!allYearSelected && mode === "now" ? (
          <div className="mt-3 border-b border-[#0087D2]">
            <span className="inline-block pb-1.5 font-sans text-lg font-bold italic tracking-tight text-slate-600">
              {monthName}
            </span>
          </div>
        ) : null}

        {!allYearSelected && mode === "chair" ? (
          <div className="mt-3 flex items-end border-b border-[#0087D2]">
            <span className="mr-5 pb-1.5 font-sans text-lg font-bold italic tracking-tight text-slate-600">
              {monthName}
            </span>
            <div
              className="flex min-w-0 items-end gap-1"
              role="tablist"
              aria-label="Captain's Chair"
            >
              {TABS.map((tab) => {
                const isActive = activeTab === tab.id
                return (
                  <button
                    key={tab.id}
                    type="button"
                    role="tab"
                    aria-selected={isActive}
                    onClick={() => {
                      if (tab.id === "activity") setActivityFocus("all")
                      setActiveTab(tab.id)
                    }}
                    className={cn(
                      "cursor-pointer px-3 py-1.5 font-sans text-sm font-medium",
                      isActive
                        ? "-mb-px rounded-t-[2px] border-x border-b border-t border-x-[#0087D2] border-b-stone-100 border-t-[#0087D2] bg-stone-100 font-semibold text-[#0087D2]"
                        : tab.id === "cashout"
                          ? "rounded-t-[2px] text-slate-600 hover:text-slate-900"
                          : "rounded-t-[2px] text-slate-500 hover:text-slate-800",
                    )}
                  >
                    {tab.id === "cashout" ? (
                      <span className="inline-flex items-center gap-0.5">
                        {`Cashout ${monthName}`}
                        <ChevronsRight className="h-3.5 w-3.5 shrink-0 stroke-[2]" aria-hidden />
                      </span>
                    ) : (
                      tab.label
                    )}
                  </button>
                )
              })}
              <button
                type="button"
                role="tab"
                aria-selected={activeTab === "income-tank"}
                onClick={() => setActiveTab("income-tank")}
                className={cn(
                  "ml-3.5 cursor-pointer px-3 py-1.5 font-sans text-sm font-medium",
                  activeTab === "income-tank"
                    ? "-mb-px rounded-t-[2px] border-x border-b border-t border-x-[#0087D2] border-b-stone-100 border-t-[#0087D2] bg-stone-100 font-semibold text-emerald-700"
                    : "rounded-t-[2px] text-emerald-700 hover:text-emerald-900",
                )}
              >
                Income Dock
              </button>
            </div>
          </div>
        ) : null}
      </header>

      <div className="pt-4" role={allYearSelected ? "region" : "tabpanel"}>
        {allYearSelected ? <YearForecastPanel budgetYear={DEFAULT_BUDGET_YEAR} /> : null}
        {!allYearSelected && activeTab === "snapshot" ? (
          <div className="grid grid-cols-2 items-start gap-4">
            <TimelineSnapshotCard
              selectedMonth={selectedMonth}
              livingLines={livingLines}
              expectedNet={expectedNet}
              onSelectBill={cardModals.openBill}
              onSelectLivingLine={cardModals.openLiving}
              onOpenCashoutInfo={cardModals.openCashoutInfo}
              onOpenBudget={() => {
                if (mode === "now") router.push("/captains-chair")
                else setActiveTab("plan")
              }}
            />
            <div className="flex min-w-0 flex-col gap-4">
              <TimelineCreditPaymentsCard
                selectedMonth={selectedMonth}
                onSelectCycle={cardModals.openCreditCycle}
              />
              <TimelineRecentActivityCard
                selectedMonth={selectedMonth}
                rows={activeRecentRows}
                onOpenFullMonth={() => {
                  if (mode === "now") router.push("/activity")
                  else setActiveTab("activity")
                }}
                onSelectRow={cardModals.openActivity}
              />
            </div>
          </div>
        ) : null}

        {!allYearSelected && activeTab === "plan" ? (
          <div className="flex flex-col gap-3">
            {unassignedCount > 0 ? (
              <button
                type="button"
                onClick={() => {
                  setActivityFocus("unassigned")
                  setActiveTab("activity")
                }}
                className="inline-flex w-fit cursor-pointer items-center gap-1.5 self-start rounded-[2px] border border-rose-300 bg-rose-50 px-2.5 py-1 text-left font-sans text-[13px] font-medium tabular-nums text-rose-700 transition-colors hover:border-rose-400 hover:bg-rose-100/80"
              >
                <CircleAlert className="h-3.5 w-3.5 shrink-0 stroke-[1.75]" aria-hidden />
                <span>
                  {unassignedCount === 1
                    ? "1 transaction needs a category →"
                    : `${unassignedCount} transactions need a category →`}
                </span>
              </button>
            ) : null}
            <div className="grid grid-cols-2 items-start gap-4">
            <div className="min-w-0">
              <article
                className={cn("overflow-hidden font-sans", budgetCardShell)}
                aria-labelledby="budget-plan-heading"
              >
                <header className="flex shrink-0 items-center justify-between gap-3 border-b border-slate-300 bg-white px-3 py-2.5">
                  <h2
                    id="budget-plan-heading"
                    className="flex min-w-0 items-center gap-2 text-[15px] font-bold tracking-tight text-slate-600"
                  >
                    <ClipboardList className="h-4 w-4 shrink-0 stroke-[1.75] text-[#0087D2]" aria-hidden />
                    <span className="min-w-0 truncate">{monthName} Plan</span>
                  </h2>
                  <button
                    type="button"
                    onClick={() => setPlanDetailsOpen(true)}
                    className="inline-flex shrink-0 cursor-pointer items-center gap-1 text-[10px] font-semibold leading-snug text-[#0087D2] underline-offset-2 hover:underline"
                  >
                    <span>Plan Details</span>
                    <ChevronRight className="h-3 w-3 shrink-0 stroke-[2]" aria-hidden />
                  </button>
                </header>
                <div className="px-4 pb-3 pt-3">
                  <div className="flex items-baseline justify-between gap-3">
                    <span className="pl-5 text-sm font-semibold text-slate-600">Starting Funds</span>
                    <span className={cn("shrink-0 text-lg font-semibold tabular-nums text-slate-700", amountInter.className)}>
                      {fmtDollars(SNAPSHOT_STARTING_FUNDS)}
                    </span>
                  </div>
                  <div className="mt-3 flex flex-col gap-1.5">
                    <div
                      className="group flex cursor-default items-center justify-between gap-3"
                      onMouseEnter={() => setPlanCardLink("bills")}
                      onMouseLeave={() => setPlanCardLink((current) => (current === "bills" ? null : current))}
                    >
                      <span className="inline-flex min-w-0 items-center gap-1.5 pl-8 text-[13px] text-slate-600 transition-colors duration-150 group-hover:text-[#0087D2]">
                        {planCardLink === "bills" ? (
                          <ArrowRight className="h-4 w-4 shrink-0 stroke-[1.5] text-[#0087D2]" aria-hidden />
                        ) : (
                          <FileText className="h-4 w-4 shrink-0 stroke-[1.5] text-slate-500" aria-hidden />
                        )}
                        Bills
                      </span>
                      <span className={cn("shrink-0 text-sm font-medium tabular-nums text-slate-700", amountInter.className)}>
                        {fmtSignedDollars(-snapshotBills.total)}
                      </span>
                    </div>
                    <div
                      className="group flex cursor-default items-center justify-between gap-3"
                      onMouseEnter={() => setPlanCardLink("living")}
                      onMouseLeave={() => setPlanCardLink((current) => (current === "living" ? null : current))}
                    >
                      <span className="inline-flex min-w-0 items-center gap-1.5 pl-8 text-[13px] text-slate-600 transition-colors duration-150 group-hover:text-[#0087D2]">
                        {planCardLink === "living" ? (
                          <ArrowDown className="h-4 w-4 shrink-0 stroke-[1.5] text-[#0087D2]" aria-hidden />
                        ) : (
                          <ChartColumn className="h-4 w-4 shrink-0 stroke-[1.5] text-slate-500" aria-hidden />
                        )}
                        Living Expenses
                      </span>
                      <span className={cn("shrink-0 text-sm font-medium tabular-nums text-slate-700", amountInter.className)}>
                        {fmtSignedDollars(-livingLiability)}
                      </span>
                    </div>
                    {additionalFundsNeededForCards > 0 ? (
                      <div
                        className="group flex cursor-default items-center justify-between gap-3"
                        onMouseEnter={() => setPlanCardLink("credit")}
                        onMouseLeave={() => setPlanCardLink((current) => (current === "credit" ? null : current))}
                      >
                        <span className="inline-flex min-w-0 items-center gap-1.5 pl-8 text-[13px] text-slate-600 transition-colors duration-150 group-hover:text-[#0087D2]">
                          {planCardLink === "credit" ? (
                            <ArrowDown className="h-4 w-4 shrink-0 stroke-[1.5] text-[#0087D2]" aria-hidden />
                          ) : (
                            <CreditCard className="h-4 w-4 shrink-0 stroke-[1.5] text-slate-500" aria-hidden />
                          )}
                          {monthName} funds used for credit card payments
                        </span>
                        <span className={cn("shrink-0 text-sm font-medium tabular-nums text-slate-700", amountInter.className)}>
                          {fmtSignedDollars(-additionalFundsNeededForCards)}
                        </span>
                      </div>
                    ) : null}
                  </div>
                </div>
                <div className="border-t border-emerald-200 bg-emerald-50 px-4 py-2.5">
                  <div className="relative flex items-baseline justify-end">
                    <span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap text-center text-sm font-medium italic text-slate-700">
                      Expected Cashout
                      <span
                        className={cn(
                          "ml-2 inline-flex items-baseline font-semibold italic text-orange-700/90",
                          myJourneyNav.className,
                          "text-xl",
                        )}
                      >
                        in{" "}
                        <span className="mx-1 text-[1.3em] font-bold leading-none">{daysToCashout}</span>
                        {daysToCashout === 1 ? "day" : "days"}
                      </span>
                    </span>
                    <span
                      className={cn(
                        "relative shrink-0 text-lg font-semibold tabular-nums",
                        amountInter.className,
                        expectedNet < 0 ? "text-rose-700" : "text-emerald-700",
                      )}
                    >
                      {expectedNet < 0 ? fmtSignedDollars(expectedNet) : fmtDollars(expectedNet)}
                    </span>
                  </div>
                  {expectedNet < 0 ? (
                    <p className="mt-1.5 pl-5 text-[11px] leading-snug text-slate-600">
                      Shortfall at the end of the month will need to be covered from your Stash. You can adjust your budget to prevent this.
                    </p>
                  ) : null}
                </div>
              </article>

              <article
                className={cn(
                  "mt-4 overflow-hidden font-sans transition-[background-color,box-shadow,border-color] duration-150",
                  budgetCardShell,
                )}
                style={planCardLink === "living" ? planCardLinkStyle : undefined}
                aria-label="Living Expenses"
              >
                <div className="relative flex shrink-0 items-center justify-between gap-3 border-b border-stone-200 px-3 py-2.5">
                  <h3 className="relative z-10 flex min-w-0 items-center gap-2 text-[15px] font-bold tracking-tight text-slate-600">
                    <ChartColumn className="h-4 w-4 shrink-0 stroke-[1.75] text-[#0087D2]" aria-hidden />
                    Living Expenses
                  </h3>
                  <button
                    type="button"
                    onClick={openNewExpense}
                    className="relative z-10 inline-flex shrink-0 cursor-pointer items-center font-sans text-[11px] font-semibold text-[#0087D2] underline-offset-2 hover:underline"
                  >
                    + New Category
                  </button>
                </div>
                <div className="px-3">
                <div
                  className={cn(
                    livingExpenseCols,
                    "-mx-2 px-2 py-1.5 text-[10px] font-medium leading-tight text-slate-400",
                  )}
                >
                  <span className="min-w-0">
                    <span className="sr-only">Category</span>
                  </span>
                  <span className="whitespace-nowrap text-right">Budget</span>
                  <span className="whitespace-nowrap text-right">Spent</span>
                  <span className="whitespace-nowrap text-right">Available</span>
                </div>
                <ul className="divide-y divide-stone-100">
                  {livingLines.map((line) => {
                    const remaining = line.target - line.spent
                    const isOver = remaining < 0
                    const glyph = SNAPSHOT_LIVING_GLYPH[line.id]
                    const Icon = glyph?.Icon
                    return (
                      <li key={line.id}>
                        <button
                          type="button"
                          onClick={() => openLivingEdit(line)}
                          className={cn(
                            livingExpenseCols,
                            budgetRowHover,
                            "cursor-pointer py-2 text-left",
                          )}
                        >
                          <span className="inline-flex min-w-0 items-center gap-1.5">
                            {Icon ? (
                              <Icon
                                className={cn("h-4 w-4 shrink-0 stroke-[1.5]", glyph.className)}
                                aria-hidden
                              />
                            ) : (
                              <span className="h-4 w-4 shrink-0" aria-hidden />
                            )}
                            <span className="min-w-0 truncate text-[13px] text-slate-800">
                              {line.name}
                            </span>
                          </span>
                          <span
                            className={cn(
                              "text-right text-[11px] font-medium tabular-nums text-slate-700",
                              amountInter.className,
                            )}
                          >
                            {fmtDollars(line.target)}
                          </span>
                          <span
                            className={cn(
                              "text-right text-[11px] font-medium tabular-nums text-slate-500",
                              amountInter.className,
                            )}
                          >
                            {fmtDollars(line.spent)}
                          </span>
                          <span
                            className={cn(
                              "text-right text-[11px] tabular-nums",
                              amountInter.className,
                              isOver ? "font-semibold text-rose-700" : "font-medium text-slate-500",
                            )}
                          >
                            {isOver ? `-${fmtDollars(remaining)}` : fmtDollars(remaining)}
                          </span>
                        </button>
                      </li>
                    )
                  })}
                </ul>
                </div>
                <div className="border-t border-sky-200 bg-sky-100/80">
                  <div className="px-3">
                    <div
                      className={cn(
                        livingExpenseCols,
                        "-mx-2 px-2 py-2 text-[13px] font-semibold text-slate-800",
                      )}
                    >
                      <span className="text-center uppercase tracking-wide">Total</span>
                      <span
                        className={cn(
                          "text-right text-[11px] font-semibold tabular-nums text-slate-700",
                          amountInter.className,
                        )}
                      >
                        {fmtDollars(livingFundedTotal)}
                      </span>
                      <span
                        className={cn(
                          "text-right text-[11px] font-semibold tabular-nums text-slate-700",
                          amountInter.className,
                        )}
                      >
                        {fmtDollars(livingSpentTotal)}
                      </span>
                      <span
                        className={cn(
                          "text-right text-[11px] font-semibold tabular-nums",
                          amountInter.className,
                          livingRemainingTotal < 0 ? "text-rose-700" : "text-emerald-700",
                        )}
                      >
                        {livingRemainingTotal < 0
                          ? `-${fmtDollars(livingRemainingTotal)}`
                          : fmtDollars(livingRemainingTotal)}
                      </span>
                    </div>
                  </div>
                </div>
              </article>

              <article
                className={cn(
                  "mt-4 overflow-hidden font-sans transition-[background-color,box-shadow,border-color] duration-150",
                  budgetCardShell,
                )}
                style={planCardLink === "credit" ? planCardLinkStyle : undefined}
                aria-label="Credit Card Payments"
              >
                <div className="flex items-center justify-between gap-3 border-b border-stone-200 px-3 py-2.5">
                  <h3 className="flex min-w-0 items-center gap-2 text-[15px] font-bold tracking-tight text-slate-600">
                    <CreditCard className="h-4 w-4 shrink-0 stroke-[1.75] text-[#0087D2]" aria-hidden />
                    Credit Card Payments
                  </h3>
                  <button
                    type="button"
                    onClick={() => setCreditPaymentDetailsOpen(true)}
                    className="inline-flex shrink-0 cursor-pointer items-center gap-1 text-[10px] font-semibold leading-snug text-[#0087D2] underline-offset-2 hover:underline"
                  >
                    <span>Payment Details</span>
                    <ChevronRight className="h-3 w-3 shrink-0 stroke-[2]" aria-hidden />
                  </button>
                </div>
                <div className="px-3">
                  <ul>
                    {creditPaymentRows.map((cycle) => {
                      const fullyFromReserves =
                        cycle.payment > 0 &&
                        cycle.fromMonthFunds <= 0.001 &&
                        cycle.fromStash <= 0.001 &&
                        cycle.fromReserve > 0.001
                      return (
                      <li key={cycle.id} className="border-b border-stone-100 last:border-b-0">
                        <button
                          type="button"
                          onClick={() =>
                            setClearingStatement({
                              id: cycle.id,
                              cardLabel: cycle.cardLabel,
                              lastFour: cycle.lastFour,
                              cycleLabel: cycle.cycleLabel,
                              dueDateLabel: cycle.dueDateLabel,
                              monthName,
                              lastCycleTotalSpend: cycle.newSpending,
                              minDueFromIssuer: cycle.minimumDue,
                              availableReserve: cycle.reservedPaymentFunds,
                              payUrl: cardPayUrls[cardPayKey(cycle)],
                              matchedTransaction: matchedTransactionFor(cycle.id),
                            })
                          }
                          aria-label={`${cycle.cardLabel} ${cycle.lastFour}, payment ${fmtDollars(cycle.payment)}`}
                          className={cn(
                            creditPayCols,
                            budgetRowHover,
                            "cursor-pointer py-2 text-left",
                          )}
                        >
                        <span className="flex min-w-0 items-center gap-3.5">
                          {cycle.markedPending ? (
                            <span className="flex w-[5.75rem] shrink-0 items-center justify-center font-mono text-[10px] font-semibold uppercase leading-none tracking-wide text-orange-700/90">
                              Pending
                            </span>
                          ) : cycle.settled ? (
                            <span className="flex w-[5.75rem] shrink-0 flex-col items-center justify-center gap-0.5 font-mono text-[10px] font-semibold uppercase leading-none text-slate-500">
                              <ReceivedCheckIcon className="h-3.5 w-3.5 text-slate-500" />
                              Settled
                            </span>
                          ) : cycle.paid ? (
                            <span className="flex w-[5.75rem] shrink-0 flex-col items-center justify-center gap-0.5 text-center">
                              <span className="font-mono text-[10px] font-semibold uppercase leading-none tracking-wide text-emerald-700">
                                Paid
                              </span>
                              <span className="mt-0.5 inline-flex items-center gap-0.5 text-[10px] font-semibold leading-none text-[#0087D2]">
                                Settle
                                <ChevronRight className="h-3 w-3 shrink-0 stroke-[2.5]" aria-hidden />
                              </span>
                            </span>
                          ) : cycle.dueDateLabel ? (
                            <span className="flex w-[5.75rem] shrink-0 flex-col items-center">
                              <span className="text-[9px] font-semibold uppercase leading-none tracking-wide text-slate-400">
                                Due
                              </span>
                              <span
                                className={cn(
                                  "mt-0.5 text-center text-[11px] font-medium tabular-nums text-slate-600",
                                  amountInter.className,
                                )}
                              >
                                {fmtCreditDueDisplay(cycle.dueDateLabel)}
                              </span>
                            </span>
                          ) : null}
                          <span className="flex min-w-0 items-center gap-1.5">
                            <span
                              className={cn(
                                "inline-flex h-4 shrink-0 items-center rounded-[2px] border px-1 text-[10px] font-medium tabular-nums leading-none",
                                amountInter.className,
                                creditNetworkPillClass(cycle.cardLabel),
                              )}
                              aria-hidden
                            >
                              {cycle.lastFour}
                            </span>
                            <span className="truncate text-[13px] text-slate-800">
                              {cycle.cardLabel}
                            </span>
                          </span>
                        </span>
                        <span className="flex flex-col items-end justify-center">
                          <span
                            className={cn(
                              "text-right text-[13px] font-semibold tabular-nums text-slate-800",
                              amountInter.className,
                            )}
                          >
                            {fmtDollars(cycle.payment)}
                          </span>
                          {cycle.belowMin ? (
                            <span className="text-[10px] font-medium leading-tight text-rose-700">
                              *Below Min
                            </span>
                          ) : null}
                        </span>
                        <span className="flex min-w-0 max-w-full flex-wrap items-center justify-start gap-1.5 overflow-hidden">
                          {fullyFromReserves ? (
                            <span className={cn(creditFundingPillClass, amountInter.className)}>
                              From reserves
                            </span>
                          ) : (
                            <>
                              {cycle.fromReserve > 0.001 ? (
                                <span className={cn(creditFundingPillClass, amountInter.className)}>
                                  Reserves {fmtDollars(cycle.fromReserve)}
                                </span>
                              ) : null}
                              {cycle.fromMonthFunds > 0.001 ? (
                                <span className={cn(creditFundingPillClass, amountInter.className)}>
                                  {selectedMonth} {fmtDollars(cycle.fromMonthFunds)}
                                </span>
                              ) : null}
                              {cycle.fromStash > 0.001 ? (
                                <span className={cn(creditFundingPillClass, amountInter.className)}>
                                  Stash {fmtDollars(cycle.fromStash)}
                                </span>
                              ) : null}
                            </>
                          )}
                        </span>
                        </button>
                      </li>
                      )
                    })}
                  </ul>
                </div>
                <div className="relative flex items-baseline justify-end border-t border-sky-200 bg-sky-100/80 px-3 py-2 text-[13px] font-semibold text-slate-800">
                  <span className="absolute left-1/2 -translate-x-1/2 whitespace-nowrap text-center tracking-wide">
                    {monthName} funds used for credit card payments
                  </span>
                  <span
                    className={cn(
                      "relative shrink-0 tabular-nums text-slate-800",
                      amountInter.className,
                    )}
                  >
                    {fmtDollars(additionalFundsNeededForCards)}
                  </span>
                </div>
              </article>

              <section className="mt-4 font-sans" aria-label="Planned Spending">
                  <div className="flex items-center justify-end gap-2 px-3">
                    {monthStashSpending.length > 0 ? (
                      <div className="flex min-w-0 flex-1 items-center gap-1">
                        <p className="truncate font-mono text-[10px] font-medium uppercase tracking-wide text-slate-500">
                          Planned spending
                        </p>
                        <button
                          type="button"
                          onClick={() => setPlannedSpendingInfoOpen(true)}
                          aria-label="About planned spending"
                          className="inline-flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded-[2px] text-slate-400 hover:text-[#0087D2] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#0087D2]"
                        >
                          <Info className="h-3.5 w-3.5 stroke-[1.75]" aria-hidden />
                        </button>
                      </div>
                    ) : null}
                    <button
                      type="button"
                      onClick={() => openStashSpending()}
                      className="inline-flex shrink-0 cursor-pointer items-center font-sans text-[11px] font-semibold text-[#0087D2] underline-offset-2 hover:underline"
                    >
                      + Planned Spending
                    </button>
                  </div>
                  {monthStashSpending.length > 0 ? (
                  <ul className="mt-2.5">
                    {monthStashSpending.map((item) => (
                      <li key={item.id}>
                        <button
                          type="button"
                          onClick={() => openStashSpending(item.id)}
                          className="flex w-full cursor-pointer items-center gap-2 rounded-[2px] px-3 py-1.5 text-left hover:bg-stone-200/70"
                        >
                          <span className={cn("w-[3.75rem] shrink-0 text-[11px] tabular-nums text-slate-500", amountInter.className)}>
                            {selectedMonth} {item.day}
                          </span>
                          <span className="min-w-0 flex-1 truncate text-[13px] text-slate-800">{item.name}</span>
                          {item.applyTo === "direct-stash" ? (
                            <span className="shrink-0 rounded-[2px] border border-indigo-300 bg-indigo-50 px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wide text-indigo-800">
                              Stash
                            </span>
                          ) : (
                            <span className="shrink-0 font-mono text-[10px] uppercase tracking-wide text-slate-500">
                              Timeline
                            </span>
                          )}
                          <span className={cn("w-16 shrink-0 text-right text-[11px] font-medium tabular-nums text-slate-700", amountInter.className)}>
                            {fmtDollars(item.amount)}
                          </span>
                        </button>
                      </li>
                    ))}
                  </ul>
                  ) : null}
                </section>
            </div>

            <article
              className={cn(
                "flex min-w-0 flex-col transition-[background-color,box-shadow,border-color] duration-150",
                budgetCardShell,
              )}
              style={planCardLink === "bills" ? planCardLinkStyle : undefined}
              aria-label="Bills"
            >
              <div className="relative flex shrink-0 items-center gap-2 border-b border-stone-200 px-3 py-2.5">
                <h3 className="relative z-10 flex min-w-0 flex-1 items-center gap-2 font-sans text-[15px] font-bold tracking-tight text-slate-600">
                  <FileText className="h-4 w-4 shrink-0 stroke-[1.75] text-[#0087D2]" aria-hidden />
                  Bills
                </h3>
                <span className="relative z-10 inline-flex shrink-0 items-center gap-1 font-sans text-xs font-medium text-slate-500">
                  Total{" "}
                  <span className={cn("text-[11px] font-medium tabular-nums text-slate-700", amountInter.className)}>
                    {fmtDollars(planBillTotals.total)}
                  </span>
                  <button
                    type="button"
                    onClick={() => setBillsTotalInfoOpen(true)}
                    aria-label="How Total Bills is calculated"
                    className="inline-flex h-4 w-4 cursor-pointer items-center justify-center rounded-[2px] text-slate-400 hover:text-[#0087D2] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#0087D2]"
                  >
                    <Info className="h-3.5 w-3.5 stroke-[1.75]" aria-hidden />
                  </button>
                </span>
                <button
                  type="button"
                  onClick={openNewBill}
                  className="relative z-10 inline-flex w-[4.5rem] shrink-0 cursor-pointer items-center justify-end font-sans text-[11px] font-semibold text-[#0087D2] underline-offset-2 hover:underline"
                >
                  + New Bill
                </button>
              </div>
              <ul className="px-3">
                {visibleBudgetBills.map((row) => {
                  if (row.kind === "paid-total") {
                    return (
                      <li
                        key="paid-bills-total"
                        className="-mx-3 border-b border-amber-100/80 bg-amber-50/60 px-3 transition-colors duration-150 hover:bg-sky-50/90"
                      >
                        <button
                          type="button"
                          onClick={() => setPaidBillsCollapsed((collapsed) => !collapsed)}
                          aria-expanded={!paidBillsCollapsed}
                          aria-label={
                            paidBillsCollapsed
                              ? `${paidBudgetBills.length} Paid Bills`
                              : `Hide all ${paidBudgetBills.length} Paid Bills`
                          }
                          className="flex w-full cursor-pointer items-center gap-2 -mx-2 px-2 py-2 text-left"
                        >
                          <span
                            className={cn(
                              billDateCol,
                              "font-sans text-[11px] font-medium uppercase tracking-wide text-slate-500",
                            )}
                          >
                            Due
                          </span>
                          <span
                            className="flex min-w-0 flex-1 items-center justify-center gap-1 truncate font-sans text-sm tabular-nums text-slate-600"
                            style={{ fontStyle: "italic" }}
                          >
                            {paidBillsCollapsed
                              ? `${paidBudgetBills.length} Paid Bills`
                              : `Hide all ${paidBudgetBills.length} Paid Bills`}
                            {paidBillsCollapsed ? (
                              <ChevronRight className="h-3 w-3 shrink-0 stroke-[2] text-[#0087D2]" aria-hidden />
                            ) : (
                              <ChevronUp className="h-3 w-3 shrink-0 stroke-[2] text-[#0087D2]" aria-hidden />
                            )}
                          </span>
                          {paidBillsCollapsed ? (
                            <>
                              <span
                                className={cn(
                                  "shrink-0 text-[11px] font-medium tabular-nums text-slate-700",
                                  amountInter.className,
                                )}
                              >
                                {fmtDollars(paidBillsTotal)}
                              </span>
                              <BillStatusGutter status="paid" />
                            </>
                          ) : null}
                        </button>
                      </li>
                    )
                  }
                  const { bill } = row
                  const status = budgetBillStatus(bill)
                  const variance = billVarianceNote(bill, status)
                  const settled = status === "paid"
                  return (
                    <li key={bill.id} className="border-b border-stone-100">
                      <button
                        type="button"
                        onClick={() => openBillEdit(bill)}
                        className={cn(
                          "flex w-full cursor-pointer items-center gap-2 py-2 text-left",
                          budgetRowHover,
                        )}
                      >
                        <span
                          className={cn(
                            billDateCol,
                            "whitespace-nowrap text-[11px] font-normal tabular-nums",
                            settled ? "text-slate-400" : "text-slate-500",
                            amountInter.className,
                          )}
                        >
                          {selectedMonth} {bill.dueDay}
                        </span>
                        <span
                          className={cn(
                            "min-w-0 truncate font-sans text-[13px]",
                            settled ? "text-slate-500" : "text-slate-800",
                            variance ? "shrink" : "flex-1",
                          )}
                        >
                          {bill.listName}
                        </span>
                        {variance ? (
                          <span className="flex min-w-0 flex-1 justify-center px-2">
                            <span className="whitespace-nowrap font-sans text-[11px] text-slate-400">
                              <span className={cn("tabular-nums", amountInter.className)}>{variance.dollars}</span>
                              {variance.words}
                            </span>
                          </span>
                        ) : null}
                        <span
                          className={cn(
                            "shrink-0 text-[11px] font-medium tabular-nums",
                            settled ? "text-slate-400" : "text-slate-700",
                            amountInter.className,
                          )}
                        >
                          {fmtDollars(billRowAmount(bill, status))}
                        </span>
                        <BillStatusGutter status={status} />
                      </button>
                    </li>
                  )
                })}
              </ul>
            </article>
            </div>
          </div>
        ) : null}

        {!allYearSelected && activeTab === "activity" ? (
          <article className="overflow-hidden rounded-[2px] border border-slate-200 bg-white" aria-label={`${monthName} activity`}>
            <div className="flex items-baseline justify-between border-b border-slate-100 px-5 py-3">
              <h3 className="text-sm font-bold text-slate-900">{monthName} Activity</h3>
              {activityFocus === "unassigned" ? (
                <button
                  type="button"
                  onClick={() => setActivityFocus("all")}
                  className="cursor-pointer text-xs italic text-slate-500 underline-offset-2 hover:text-[#0087D2] hover:underline"
                >
                  Unassigned · {visibleActivityRows.length} · Show all
                </button>
              ) : (
                <span className="text-xs italic text-slate-400">{activityRows.length} transactions</span>
              )}
            </div>
            <table className="w-full text-sm">
              <thead>
                <tr className="border-b border-slate-100 text-left text-[11px] font-medium uppercase tracking-wide text-slate-400">
                  <th className="px-5 py-2 font-medium">Calendar Stamp</th>
                  <th className="px-3 py-2 font-medium">Cycle Stamp</th>
                  <th className="px-3 py-2 font-medium">Merchant</th>
                  <th className="px-3 py-2 font-medium">Category</th>
                  <th className="px-5 py-2 text-right font-medium">Amount</th>
                </tr>
              </thead>
              <tbody>
                {visibleActivityRows.map((txn) => {
                  const categoryId = displayCategory(txn)
                  const unassigned = categoryId == null
                  return (
                    <tr
                      key={txn.id}
                      className={cn("border-b border-slate-100", unassigned && "bg-amber-50/70")}
                    >
                      <td className="whitespace-nowrap px-5 py-2 font-mono tabular-nums text-slate-700">
                        {monthAbbrev} {txn.day}
                      </td>
                      <td className="px-3 py-2 text-xs italic text-slate-500">{cycleStampFor(txn)}</td>
                      <td className="px-3 py-2 text-slate-800">{txn.merchant}</td>
                      <td className="px-3 py-2">
                        <CategorySelect
                          value={categoryId}
                          onChange={(next) => assignCategory(txn.id, next)}
                          options={assignOptions}
                          label={`Category for ${txn.merchant}`}
                        />
                      </td>
                      <td className="px-5 py-2 text-right font-mono tabular-nums text-slate-800">
                        -{fmtDollars(txn.amount)}
                      </td>
                    </tr>
                  )
                })}
              </tbody>
            </table>
          </article>
        ) : null}

        {!allYearSelected && activeTab === "income-tank" ? (
          <div className="max-w-xl">
            <TimelineIncomeTankCard
              items={incomeLines}
              selectedMonth={selectedMonth}
              headerTheme="softSlate"
            />
          </div>
        ) : null}

        {!allYearSelected && activeTab === "cashout" ? (
          <div className="space-y-4">
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => cardModals.openSettleUp()}
                className={cn(
                  "group inline-flex cursor-pointer flex-col items-center justify-center gap-0.5 rounded-[2px] px-5 py-2 shadow-sm transition-colors duration-150",
                  readyToLock
                    ? "bg-[#0087D2] text-white hover:bg-[#00487A] active:bg-[#00365D]"
                    : "border border-slate-200/80 border-l-slate-200 bg-gradient-to-b from-slate-200 to-slate-200 text-slate-400 hover:border-slate-300/90 hover:from-sky-50 hover:to-sky-100 group-hover:text-slate-600",
                )}
              >
                <span className="inline-flex items-center justify-center gap-2">
                  <span className="text-[12px] font-bold uppercase tracking-wide">
                    Cash Out {monthName}
                  </span>
                  <span
                    className={cn(
                      "pb-px text-[17px] font-black leading-none transition-colors duration-150",
                      readyToLock
                        ? "text-amber-400 group-hover:text-amber-200"
                        : "text-slate-300 group-hover:text-slate-500",
                    )}
                    aria-hidden
                  >
                    &raquo;
                  </span>
                  <span
                    className={cn(
                      `text-[15px] font-medium italic leading-tight transition-colors duration-150 ${myJourneyNav.className}`,
                      readyToLock
                        ? "text-white group-hover:text-white"
                        : "text-slate-500 group-hover:text-slate-700",
                    )}
                  >
                    Advance to {nextMonthLabel}
                  </span>
                </span>
                {!readyToLock ? (
                  <span className="text-[10px] font-medium italic leading-tight text-slate-500 transition-colors duration-150 group-hover:text-slate-600">
                    Unlocks on {nextMonthLabel} 1st
                  </span>
                ) : null}
              </button>
            </div>

          <div className="grid grid-cols-2 items-start gap-4">
            <article className={CARD_CLASS} aria-label={`${monthName} Closeout Audit`}>
              <div className={SECTION_RULE}>
                <h3 className="text-sm font-bold text-slate-900">{monthName} Closeout Audit</h3>
                <span className="text-xs italic text-slate-400">Maximum liability, then the sweep</span>
              </div>
              <Leader
                left="Starting Funds"
                right={fmtDollars(SNAPSHOT_STARTING_FUNDS)}
                rightClassName="text-sm font-semibold text-slate-900"
              />
              <Leader
                left="Bills"
                meta={`${snapshotBills.paidCount} paid · ${snapshotBills.upcomingCount} unpaid`}
                right={fmtDollars(snapshotBills.total)}
                rightClassName="text-sm text-slate-800"
              />
              <div className="mb-1 mt-4 border-b border-slate-100 pb-2">
                <h4 className="text-sm font-semibold text-slate-900">Living Expenses & The Sweep</h4>
              </div>
              {livingLines.map((line) => {
                const remaining = line.target - line.spent
                return (
                  <Leader
                    key={line.id}
                    left={line.shortName}
                    meta={remaining < 0 ? "overage stays in liability" : "unspent returns in the sweep"}
                    right={remaining < 0 ? `${fmtDollars(Math.abs(remaining))} Over` : `${fmtDollars(remaining)} Sweep`}
                    rightClassName={remaining < 0 ? "text-sm text-rose-600" : "text-sm text-slate-700"}
                  />
                )
              })}
              {unassignedSpent > 0 ? (
                <Leader
                  left="! Unassigned"
                  meta="uncategorized swipes stay in liability"
                  right={fmtDollars(unassignedSpent)}
                  rightClassName="text-sm font-semibold text-rose-600"
                />
              ) : null}
              <Leader
                left="Credit card payments"
                meta="additional funds beyond reserve"
                right={fmtDollars(additionalFundsNeededForCards)}
                rightClassName="text-sm text-slate-800"
              />
              {monthStashSpending.length > 0 ? (
                <>
                  <div className="mb-1 mt-4 border-b border-slate-200 pb-2">
                    <h4 className="text-sm font-semibold text-slate-900">Stash</h4>
                    <p className="text-[11px] italic text-slate-400">
                      Planned spending. Outside Bills, Living Expenses, and this month&apos;s cashout.
                    </p>
                  </div>
                  {monthStashSpending.map((item) => (
                    <Leader
                      key={item.id}
                      left={item.name}
                      meta={`${monthAbbrev} ${item.day} · ${item.applyTo === "direct-stash" ? "Stash" : "Timeline"}`}
                      right={fmtDollars(item.amount)}
                      rightClassName="text-sm text-slate-700"
                    />
                  ))}
                </>
              ) : null}
              <Leader
                left="Expected Cashout"
                meta="if every planned dollar is spent"
                right={fmtSignedDollars(expectedNet)}
                rightClassName="text-sm font-semibold text-slate-900"
              />
              <Leader
                left="STASH projection"
                meta={`today ${fmtDollars(stashBalance)} + cashout ${fmtSignedDollars(projectedCashout)}`}
                right={fmtSignedDollars(stashAfter)}
                rightClassName="text-sm font-bold text-slate-900"
              />
            </article>

            <div className="flex min-w-0 flex-col gap-4">
              <article className={CARD_CLASS} aria-label={`${nextMonthLabel} Starting Funds Rollover`}>
                <div className={SECTION_RULE}>
                  <h3 className="text-sm font-bold text-slate-900">{nextMonthLabel} Starting Funds Rollover</h3>
                  <span className="font-mono text-xs tabular-nums text-slate-500">{fmtDollars(incomeTotal)}</span>
                </div>
                <p className="mb-2 text-xs italic text-slate-400">
                  Income Dock · {monthName} paychecks become {nextMonthLabel} Starting Funds
                </p>
                {incomeLines.map((line) => (
                  <Leader
                    key={line.id}
                    left={line.label}
                    meta={line.cleared ? line.expectedDate : `${line.expectedDate} · pending`}
                    right={fmtDollars(line.amount)}
                    rightClassName="text-sm text-slate-800"
                  />
                ))}
              </article>

              <article className={CARD_CLASS} aria-label="Escrow and settlement log">
                <div className={SECTION_RULE}>
                  <h3 className="text-sm font-bold text-slate-900">Escrow & Settlement Log (Outside P&L)</h3>
                </div>
                <p className="mb-2 text-xs italic text-slate-400">
                  Executed card settlements. These transfers do not change {monthName} profit.
                </p>
                {ESCROW_SETTLEMENTS.map((row) => (
                  <Leader
                    key={row.id}
                    left={`${row.when} · ${row.card}`}
                    meta={row.note}
                    right={fmtDollars(row.amount)}
                    rightClassName="text-sm text-slate-700"
                  />
                ))}
              </article>

              <article className={CARD_CLASS} aria-label="Lock month pre-flight">
                <div className={SECTION_RULE}>
                  <h3 className="text-sm font-bold text-slate-900">
                    Lock {monthName} & Advance to {nextMonthLabel} &raquo;
                  </h3>
                </div>
                <ul className="space-y-2 text-sm">
                  <li className="flex items-start gap-2">
                    <span
                      className={cn(
                        "mt-0.5 inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[2px] border text-[9px]",
                        categorizationClear
                          ? "border-emerald-600 bg-emerald-50 text-emerald-700"
                          : "border-rose-300 bg-rose-50 text-rose-600",
                      )}
                      aria-hidden
                    >
                      {categorizationClear ? "✓" : "!"}
                    </span>
                    <span>
                      Every {monthName} transaction has a category
                      <span className="mt-0.5 block text-xs italic text-slate-400">
                        {categorizationClear
                          ? "Clear"
                          : `${uncategorized.length} still unassigned on Activity`}
                      </span>
                    </span>
                  </li>
                  <li>
                    <label className="flex cursor-pointer items-start gap-2">
                      <input
                        type="checkbox"
                        checked={billsReviewed}
                        onChange={(event) => setBillsReviewed(event.target.checked)}
                        className="mt-0.5 h-3.5 w-3.5 rounded-[2px] border-slate-300"
                      />
                      <span>
                        Bills checklist reviewed
                        <span className="mt-0.5 block text-xs italic text-slate-400">
                          {PLAN_BILLS.length} items · {fmtDollars(planBillTotals.unpaid)} unpaid
                        </span>
                      </span>
                    </label>
                  </li>
                  <li>
                    <label className="flex cursor-pointer items-start gap-2">
                      <input
                        type="checkbox"
                        checked={tier1Short.length === 0 || shortfallAck}
                        disabled={tier1Short.length === 0}
                        onChange={(event) => setShortfallAck(event.target.checked)}
                        className="mt-0.5 h-3.5 w-3.5 rounded-[2px] border-slate-300"
                      />
                      <span>
                        Tier 1 minimums covered or acknowledged
                        <span className="mt-0.5 block text-xs italic text-slate-400">
                          {tier1Short.length === 0
                            ? "Every closed statement meets its minimum"
                            : tier1Short
                                .map((cycle) => {
                                  const status = tier1Status(cycle)
                                  return `${cycle.cardLabel} ${fmtDollars(status.amount)} ${status.label}`
                                })
                                .join(" · ")}
                        </span>
                      </span>
                    </label>
                  </li>
                  <li className="flex items-start gap-2">
                    <span
                      className="mt-0.5 inline-flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-[2px] border border-emerald-600 bg-emerald-50 text-[9px] text-emerald-700"
                      aria-hidden
                    >
                      ✓
                    </span>
                    <span>
                      Income Dock staged for {nextMonthLabel}
                      <span className="mt-0.5 block text-xs italic text-slate-400">
                        {fmtDollars(incomeTotal)} rolls forward
                      </span>
                    </span>
                  </li>
                </ul>
                {lockNote ? (
                  <p className="mt-3 rounded-[2px] border border-emerald-200 bg-emerald-50 px-3 py-2 text-xs text-emerald-800">
                    {lockNote}
                  </p>
                ) : (
                  <button
                    type="button"
                    disabled={!readyToLock}
                    onClick={() => {
                      if (activityRows.some((txn) => countsTowardMonth(txn) && !displayCategory(txn))) return
                      setLockNote(`${monthName} locked. ${nextMonthLabel} is now the open month.`)
                      setSelectedMonth(MONTH_LABELS[(selectedMonthIndex + 1) % 12] as MonthLabel)
                    }}
                    className={cn(
                      "mt-4 w-full rounded-[2px] border px-3 py-2 text-center text-xs font-bold uppercase tracking-wide",
                      readyToLock
                        ? "cursor-pointer border-blue-600 bg-blue-600 text-white hover:bg-blue-700"
                        : "cursor-not-allowed border-slate-200 bg-slate-100 text-slate-400",
                    )}
                  >
                    Lock {monthName} & Advance to {nextMonthLabel} &raquo;
                  </button>
                )}
              </article>
            </div>
          </div>
          </div>
        ) : null}
      </div>

      <PlanDetailsDialog
        open={planDetailsOpen}
        onOpenChange={setPlanDetailsOpen}
        monthName={monthName}
        prevMonthName={prevMonthName}
        livingLines={livingLines}
        creditPayments={creditPaymentRows.map((cycle) => ({
          id: cycle.id,
          label: `${cycle.cardLabel} · ${cycle.lastFour}`,
          additionalNeeded: cycle.additionalNeeded,
        }))}
        expectedCashout={expectedNet}
        daysToCashout={daysToCashout}
      />

      <CreditPaymentDetailsDialog
        open={creditPaymentDetailsOpen}
        onOpenChange={setCreditPaymentDetailsOpen}
        monthName={monthName}
      />

      <CreditPaymentClearingModal
        statement={clearingStatement}
        open={clearingStatement !== null}
        saved={
          clearingStatement
            ? savedClearings[clearingStatement.id]
              ? {
                  reserveUsed: savedClearings[clearingStatement.id].reserveUsed,
                  fromMonthFunds: savedClearings[clearingStatement.id].fromMonthFunds,
                  fromStash: savedClearings[clearingStatement.id].fromStash,
                  remainingChoice:
                    savedClearings[clearingStatement.id].remainingToStash > 0 ? "stash" : "leave",
                }
              : (() => {
                  const row = creditPaymentRows.find((entry) => entry.id === clearingStatement.id)
                  if (!row) return null
                  return {
                    reserveUsed: row.fromReserve,
                    fromMonthFunds: row.fromMonthFunds,
                    fromStash: row.fromStash,
                    remainingChoice: "leave" as const,
                  }
                })()
            : null
        }
        status={clearingStatus}
        allowUndoSettle={!isArchivedMonth}
        onOpenChange={(open) => {
          if (!open) setClearingStatement(null)
        }}
        onSave={saveCreditClearing}
        onSavePayUrl={(key, url) => {
          setCardPayUrls((current) => ({ ...current, [key]: url }))
          setClearingStatement((current) => (current ? { ...current, payUrl: url } : current))
        }}
      />

      <Dialog open={!!editingLiving} onOpenChange={(open) => !open && closeLivingEdit()}>
        <DialogContent
          className="gap-0 rounded-[2px] border border-slate-300 bg-white p-0 shadow-none sm:max-w-md"
          showCloseButton
        >
          {editingLiving ? (
            <>
              <DialogHeader className="gap-1 border-b border-slate-200 bg-white px-4 py-3 pr-12 text-left">
                <DialogTitle className="flex min-w-0 items-center gap-1.5 font-sans text-[15px] font-bold tracking-tight text-slate-700">
                  <span className="shrink-0">Living Expenses</span>
                  <span className="mx-1 shrink-0 font-normal text-slate-300" aria-hidden>
                    |
                  </span>
                  <span className="truncate text-[13px] font-semibold text-slate-800">{monthName}</span>
                </DialogTitle>
              </DialogHeader>

              <div className="bg-white px-4 py-3 font-sans">
                <section className="overflow-hidden rounded-[2px] border border-sky-200 bg-slate-50">
                  <div className="border-b border-sky-200 bg-sky-100/80 px-3 py-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      {editingLivingGlyph ? (
                        <editingLivingGlyph.Icon
                          className={cn("h-4 w-4 shrink-0 stroke-[1.5]", editingLivingGlyph.className)}
                          aria-hidden
                        />
                      ) : null}
                      {renamingLiving ? (
                        <input
                          autoFocus
                          value={livingNameDraft}
                          aria-label="Category name"
                          onChange={(event) => setLivingNameDraft(event.target.value)}
                          onBlur={cancelLivingRename}
                          onKeyDown={(event) => {
                            if (event.key === "Enter") {
                              event.preventDefault()
                              skipLivingRenameCancel.current = true
                              commitLivingRename()
                            }
                            if (event.key === "Escape") {
                              event.preventDefault()
                              cancelLivingRename()
                            }
                          }}
                          className="h-6 min-w-0 flex-1 rounded-[2px] border border-slate-300 bg-white px-1.5 text-[13px] font-semibold text-slate-800 outline-none focus:border-[#0087D2]"
                        />
                      ) : (
                        <h3 className="min-w-0 truncate text-[13px] font-semibold text-[#0087D2]">
                          {livingNameDraft || editingLiving.name}
                        </h3>
                      )}
                      {renamingLiving ? (
                        <>
                          <button
                            type="button"
                            aria-label="Save category name"
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={commitLivingRename}
                            className="cursor-pointer shrink-0 p-0 text-[11px] font-semibold text-[#0087D2] hover:text-[#006BB3] hover:underline"
                          >
                            Save
                          </button>
                          <button
                            type="button"
                            aria-label="Cancel rename"
                            onMouseDown={(event) => event.preventDefault()}
                            onClick={cancelLivingRename}
                            className="shrink-0 cursor-pointer text-slate-400 hover:text-slate-600"
                          >
                            <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden />
                          </button>
                        </>
                      ) : (
                        <button
                          type="button"
                          aria-label="Rename category"
                          onClick={startLivingRename}
                          className="shrink-0 cursor-pointer text-slate-400 hover:text-[#0087D2]"
                        >
                          <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden />
                        </button>
                      )}
                    </div>
                    {renamingLiving ? (
                      <p className="mt-1 text-[11px] leading-snug text-slate-500">
                        {editingLivingIsMonthOnly
                          ? `Renames this category for ${selectedMonth} only.`
                          : `Renames this category for ${livingForwardMonthRange}.`}
                      </p>
                    ) : null}
                  </div>
                  <div className="space-y-2.5 py-3 pl-6 pr-3">
                    <div className={livingEditCols}>
                      <span className="text-[13px] font-semibold text-slate-800">Budget</span>
                      {editingLivingTarget ? (
                        <input
                          id="living-total-funded"
                          autoFocus
                          type="number"
                          min={0}
                          step={1}
                          inputMode="numeric"
                          aria-label="Budget"
                          value={livingTargetEditText}
                          onChange={(event) => setLivingTargetEditText(event.target.value)}
                          onFocus={(event) => event.currentTarget.select()}
                          onMouseUp={(event) => event.preventDefault()}
                          onBlur={cancelLivingTargetEdit}
                          onKeyDown={(event) => {
                            if (event.key === "Enter") {
                              event.preventDefault()
                              skipLivingTargetCancel.current = true
                              commitLivingTargetDraft()
                            }
                            if (event.key === "Escape") {
                              event.preventDefault()
                              cancelLivingTargetEdit()
                            }
                          }}
                          className={cn(
                            "w-full rounded-[2px] border border-slate-300 bg-white px-2 py-1 text-right text-[15px] font-semibold tabular-nums text-slate-900 outline-none [appearance:textfield] focus:border-[#0087D2] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none",
                            amountInter.className,
                          )}
                        />
                      ) : (
                        <span
                          className={cn(
                            "block w-full text-right text-[15px] font-semibold tabular-nums text-slate-900",
                            amountInter.className,
                          )}
                        >
                          {fmtDollars(editingLivingFunded)}
                        </span>
                      )}
                      <span className="flex w-full items-center gap-0.5">
                        {editingLivingTarget ? (
                          <>
                            <button
                              type="button"
                              aria-label="Save budget"
                              onMouseDown={(event) => event.preventDefault()}
                              onClick={commitLivingTargetDraft}
                              className="cursor-pointer p-0 font-sans text-[11px] font-semibold text-[#0087D2] hover:text-[#006BB3] hover:underline"
                            >
                              Save
                            </button>
                            <button
                              type="button"
                              aria-label="Cancel budget edit"
                              onMouseDown={(event) => event.preventDefault()}
                              onClick={cancelLivingTargetEdit}
                              className="shrink-0 cursor-pointer text-slate-400 hover:text-slate-600"
                            >
                              <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden />
                            </button>
                          </>
                        ) : (
                          <button
                            type="button"
                            aria-label="Edit budget"
                            onClick={startLivingTargetEdit}
                            className="cursor-pointer p-0 text-[#0087D2] hover:text-[#006BB3]"
                          >
                            <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden />
                          </button>
                        )}
                      </span>
                    </div>
                    <div className={livingEditCols}>
                      <span className="text-[13px] text-slate-600">Spent</span>
                      <span
                        className={cn(
                          "block w-full text-right text-[13px] font-medium tabular-nums text-slate-500",
                          amountInter.className,
                        )}
                      >
                        {fmtDollars(editingLiving.spent)}
                      </span>
                      <span />
                    </div>
                    <div className={livingEditCols}>
                      <span className="text-[13px] text-slate-600">Available</span>
                      <span
                        className={cn(
                          "block w-full text-right text-[13px] tabular-nums",
                          amountInter.className,
                          editingLivingRemaining < 0
                            ? "font-semibold text-rose-700"
                            : "font-semibold text-emerald-700",
                        )}
                      >
                        {editingLivingRemaining < 0
                          ? `-${fmtDollars(editingLivingRemaining)}`
                          : fmtDollars(editingLivingRemaining)}
                      </span>
                      <span />
                    </div>
                  </div>
                </section>
              </div>

              {livingDeleteOpen ? (
                <div className="space-y-2 border-t border-slate-200 bg-white px-4 py-3 font-sans">
                  <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
                    <p className="text-[13px] font-bold text-red-600">
                      {editingLivingIsMonthOnly
                        ? `Remove the ${editingLiving.name} category for ${selectedMonth}?`
                        : `Remove the ${editingLiving.name} category for ${livingForwardMonthRange}?`}
                    </p>
                    <div className="flex shrink-0 items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setLivingDeleteOpen(false)}
                        className="cursor-pointer rounded-[2px] border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-stone-50"
                      >
                        No, Go Back
                      </button>
                      <button
                        type="button"
                        onClick={confirmLivingDelete}
                        className="cursor-pointer rounded-[2px] border border-red-600 bg-red-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-red-700"
                      >
                        Yes, Remove
                      </button>
                    </div>
                  </div>
                  {livingDeleteTxnCount > 0 ? (
                    <p className="text-[12px] leading-snug text-slate-500">
                      {livingDeleteTxnCount}{" "}
                      {livingDeleteTxnCount === 1 ? "transaction" : "transactions"} will become
                      unassigned.
                    </p>
                  ) : null}
                  {editingLivingIsMonthOnly ? (
                    <p className="text-[12px] leading-snug text-slate-500">
                      Removes it from {monthName}. It was added for this month only.
                    </p>
                  ) : (
                    <p className="text-[12px] leading-snug text-slate-500">
                      Skip {monthName} only? Set Budget to $0 instead.
                    </p>
                  )}
                </div>
              ) : (
                <div className="flex items-center justify-between gap-2 border-t border-slate-200 bg-white px-4 py-3 font-sans">
                  <button
                    type="button"
                    onClick={() => setLivingDeleteOpen(true)}
                    className="cursor-pointer rounded-[2px] border border-rose-200 bg-rose-50 px-3 py-1.5 text-xs font-semibold text-rose-700 hover:bg-rose-100"
                  >
                    Delete
                  </button>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={closeLivingEdit}
                      className="cursor-pointer rounded-[2px] border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-stone-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={saveLivingEdit}
                      disabled={!livingEditDirty}
                      className="cursor-pointer rounded-[2px] border border-[#0087D2] bg-[#0087D2] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#006BB3] disabled:cursor-not-allowed disabled:border-slate-200 disabled:bg-slate-100 disabled:text-slate-400 disabled:hover:bg-slate-100"
                    >
                      Save
                    </button>
                  </div>
                </div>
              )}
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog
        open={newExpenseOpen}
        onOpenChange={(open) => {
          setNewExpenseOpen(open)
          if (!open) setEditingNewExpenseFunded(false)
        }}
      >
        <DialogContent
          className="gap-0 rounded-[2px] border border-slate-300 bg-white p-0 shadow-none sm:max-w-md"
          showCloseButton
        >
          <DialogHeader className="gap-1 border-b border-slate-200 bg-white px-4 py-3 pr-12 text-left">
            <DialogTitle className="flex min-w-0 items-center gap-1.5 font-sans text-[15px] font-bold tracking-tight text-slate-700">
              <span className="shrink-0">Living Expenses</span>
              <span className="mx-1 shrink-0 font-normal text-slate-300" aria-hidden>
                |
              </span>
              <span className="truncate text-[13px] font-semibold text-slate-800">{monthName}</span>
            </DialogTitle>
          </DialogHeader>
          <div className="bg-white px-4 py-3 font-sans">
            <section className="overflow-hidden rounded-[2px] border border-sky-200 bg-slate-50">
              <div className="border-b border-sky-200 bg-sky-100/80 px-3 py-2">
                <input
                  autoFocus
                  type="text"
                  value={newExpenseName}
                  placeholder="New Living Expense Category Name"
                  aria-label="Category name"
                  onChange={(event) => setNewExpenseName(event.target.value)}
                  className="h-7 w-full min-w-0 rounded-[2px] border border-slate-300 bg-white px-1.5 text-[13px] font-semibold text-slate-800 outline-none placeholder:font-medium placeholder:text-slate-400 focus:border-[#0087D2]"
                />
                <p className="mt-1 text-[11px] leading-snug text-slate-500">
                  Adds a category for {monthName} only.
                </p>
              </div>
              <div className="space-y-2.5 py-3 pl-6 pr-3">
                <div className={livingEditCols}>
                  <span className="text-[13px] font-semibold text-slate-800">Budget</span>
                  {editingNewExpenseFunded ? (
                    <input
                      id="new-living-total-funded"
                      autoFocus
                      type="number"
                      min={0}
                      step={1}
                      inputMode="numeric"
                      aria-label="Budget"
                      value={newExpenseFundedEditText}
                      onChange={(event) => setNewExpenseFundedEditText(event.target.value)}
                      onFocus={(event) => event.currentTarget.select()}
                      onMouseUp={(event) => event.preventDefault()}
                      onBlur={cancelNewExpenseFunded}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault()
                          skipNewExpenseFundedCancel.current = true
                          commitNewExpenseFunded()
                        }
                        if (event.key === "Escape") {
                          event.preventDefault()
                          cancelNewExpenseFunded()
                        }
                      }}
                      className={cn(
                        "w-full rounded-[2px] border border-slate-300 bg-white px-2 py-1 text-right text-[15px] font-semibold tabular-nums text-slate-900 outline-none [appearance:textfield] focus:border-[#0087D2] [&::-webkit-inner-spin-button]:appearance-none [&::-webkit-outer-spin-button]:appearance-none",
                        amountInter.className,
                      )}
                    />
                  ) : (
                    <span
                      className={cn(
                        "block w-full text-right text-[15px] font-semibold tabular-nums text-slate-900",
                        amountInter.className,
                      )}
                    >
                      {fmtDollars(newExpenseFundedAmount)}
                    </span>
                  )}
                  <span className="flex w-full items-center gap-0.5">
                    {editingNewExpenseFunded ? (
                      <>
                        <button
                          type="button"
                          aria-label="Save budget"
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={commitNewExpenseFunded}
                          className="cursor-pointer p-0 font-sans text-[11px] font-semibold text-[#0087D2] hover:text-[#006BB3] hover:underline"
                        >
                          Save
                        </button>
                        <button
                          type="button"
                          aria-label="Cancel budget edit"
                          onMouseDown={(event) => event.preventDefault()}
                          onClick={cancelNewExpenseFunded}
                          className="shrink-0 cursor-pointer text-slate-400 hover:text-slate-600"
                        >
                          <X className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden />
                        </button>
                      </>
                    ) : (
                      <button
                        type="button"
                        aria-label="Edit budget"
                        onClick={startNewExpenseFundedEdit}
                        className="cursor-pointer p-0 text-[#0087D2] hover:text-[#006BB3]"
                      >
                        <Pencil className="h-3.5 w-3.5" strokeWidth={1.75} aria-hidden />
                      </button>
                    )}
                  </span>
                </div>
                <div className={livingEditCols}>
                  <span className="text-[13px] text-slate-600">Spent</span>
                  <span
                    className={cn(
                      "block w-full text-right text-[13px] font-medium tabular-nums text-slate-500",
                      amountInter.className,
                    )}
                  >
                    {fmtDollars(0)}
                  </span>
                  <span />
                </div>
                <div className={livingEditCols}>
                  <span className="text-[13px] text-slate-600">Available</span>
                  <span
                    className={cn(
                      "block w-full text-right text-[13px] font-semibold tabular-nums text-emerald-700",
                      amountInter.className,
                    )}
                  >
                    {fmtDollars(newExpenseFundedAmount)}
                  </span>
                  <span />
                </div>
              </div>
            </section>
          </div>
          <div className="flex items-center justify-end gap-2 border-t border-slate-200 bg-white px-4 py-3 font-sans">
            <button
              type="button"
              onClick={() => setNewExpenseOpen(false)}
              className="cursor-pointer rounded-[2px] border border-slate-300 bg-white px-3 py-1.5 text-xs font-semibold text-slate-600 hover:bg-stone-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={saveNewExpense}
              disabled={!newExpenseName.trim()}
              className="cursor-pointer rounded-[2px] border border-[#0087D2] bg-[#0087D2] px-3 py-1.5 text-xs font-semibold text-white hover:bg-[#006BB3] disabled:cursor-not-allowed disabled:opacity-40"
            >
              Save
            </button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={newBillOpen} onOpenChange={setNewBillOpen}>
        <DialogContent
          className="gap-3 rounded-[2px] border border-slate-300 p-4 shadow-md sm:max-w-sm"
          showCloseButton
        >
          <DialogHeader className="gap-1">
            <DialogTitle className="font-sans text-base font-bold text-slate-900">New Bill</DialogTitle>
          </DialogHeader>
          <label className="block font-sans text-[11px] font-semibold uppercase tracking-wide text-slate-500">
            Name
            <input
              autoFocus
              type="text"
              value={newBillName}
              onChange={(event) => setNewBillName(event.target.value)}
              className="mt-1.5 h-9 w-full rounded-[2px] border border-slate-300 bg-white px-2.5 font-sans text-sm text-slate-900 outline-none focus:border-[#0087D2]"
            />
          </label>
          <div className="grid grid-cols-2 gap-3">
            <label className="block font-sans text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Amount
              <input
                type="number"
                min={0}
                step={1}
                inputMode="numeric"
                value={newBillAmount}
                onChange={(event) => setNewBillAmount(event.target.value)}
                className="mt-1.5 h-9 w-full rounded-[2px] border border-slate-300 bg-white px-2.5 font-mono text-sm tabular-nums text-slate-900 outline-none focus:border-[#0087D2]"
              />
            </label>
            <label className="block font-sans text-[11px] font-semibold uppercase tracking-wide text-slate-500">
              Due day
              <input
                type="number"
                min={1}
                max={28}
                step={1}
                inputMode="numeric"
                value={newBillDue}
                onChange={(event) => setNewBillDue(event.target.value)}
                className="mt-1.5 h-9 w-full rounded-[2px] border border-slate-300 bg-white px-2.5 font-mono text-sm tabular-nums text-slate-900 outline-none focus:border-[#0087D2]"
              />
            </label>
          </div>
          <label className="flex cursor-pointer items-center gap-2 font-sans text-sm text-slate-700">
            <input
              type="checkbox"
              checked={newBillRecurring}
              onChange={(event) => setNewBillRecurring(event.target.checked)}
              className="h-3.5 w-3.5 rounded-[2px] border-slate-300"
            />
            Recurring autodraft
          </label>
          <DialogFooter className="gap-2 sm:justify-end">
            <button
              type="button"
              onClick={() => setNewBillOpen(false)}
              className="cursor-pointer rounded-[2px] border border-slate-300 px-3 py-1.5 font-sans text-xs font-semibold text-slate-600 hover:bg-stone-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={saveNewBill}
              disabled={!newBillName.trim()}
              className="cursor-pointer rounded-[2px] border border-[#0087D2] bg-[#0087D2] px-3 py-1.5 font-sans text-xs font-semibold text-white hover:bg-[#006BB3] disabled:cursor-not-allowed disabled:opacity-50"
            >
              Save
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      <Dialog open={!!editingBill} onOpenChange={(open) => !open && setBillEditId(null)}>
        <DialogContent
          className="gap-3 rounded-[2px] border border-slate-300 p-4 shadow-md sm:max-w-sm"
          showCloseButton
        >
          {editingBill ? (
            <>
              <DialogHeader className="gap-1">
                <DialogTitle className="font-sans text-base font-bold text-slate-900">
                  {editingBill.listName}
                </DialogTitle>
              </DialogHeader>
              <div className="grid grid-cols-2 gap-3">
                <label className="block font-sans text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Amount
                  <input
                    autoFocus
                    type="number"
                    min={0}
                    step={1}
                    inputMode="numeric"
                    value={billAmountDraft}
                    onChange={(event) => setBillAmountDraft(event.target.value)}
                    className="mt-1.5 h-9 w-full rounded-[2px] border border-slate-300 bg-white px-2.5 font-mono text-sm tabular-nums text-slate-900 outline-none focus:border-[#0087D2]"
                  />
                </label>
                <label className="block font-sans text-[11px] font-semibold uppercase tracking-wide text-slate-500">
                  Due day
                  <input
                    type="number"
                    min={1}
                    max={28}
                    step={1}
                    inputMode="numeric"
                    value={billDueDraft}
                    onChange={(event) => setBillDueDraft(event.target.value)}
                    className="mt-1.5 h-9 w-full rounded-[2px] border border-slate-300 bg-white px-2.5 font-mono text-sm tabular-nums text-slate-900 outline-none focus:border-[#0087D2]"
                  />
                </label>
              </div>
              <label className="flex cursor-pointer items-center gap-2 font-sans text-sm text-slate-700">
                <input
                  type="checkbox"
                  checked={billRecurringDraft}
                  onChange={(event) => setBillRecurringDraft(event.target.checked)}
                  className="h-3.5 w-3.5 rounded-[2px] border-slate-300"
                />
                Recurring autodraft
              </label>
              <DialogFooter className="gap-2 sm:justify-end">
                <button
                  type="button"
                  onClick={() => setBillEditId(null)}
                  className="cursor-pointer rounded-[2px] border border-slate-300 px-3 py-1.5 font-sans text-xs font-semibold text-slate-600 hover:bg-stone-50"
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={saveBillEdit}
                  className="cursor-pointer rounded-[2px] border border-[#0087D2] bg-[#0087D2] px-3 py-1.5 font-sans text-xs font-semibold text-white hover:bg-[#006BB3]"
                >
                  Save
                </button>
              </DialogFooter>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog open={billsTotalInfoOpen} onOpenChange={setBillsTotalInfoOpen}>
        <DialogContent
          className="gap-0 rounded-[2px] border border-slate-300 bg-white p-0 shadow-none sm:max-w-md"
          showCloseButton
        >
          <DialogHeader className="border-b border-slate-200 px-4 py-3 text-center sm:text-center">
            <DialogTitle className="font-sans text-[15px] font-bold tracking-tight text-slate-700">
              How Total Bills Is Calculated
            </DialogTitle>
          </DialogHeader>
          <div className="flex flex-col items-center gap-1 px-4 py-4 text-center font-sans text-[13px] leading-snug text-slate-600">
            <p>Total Bills is the sum of</p>
            <p>
              <span className="font-semibold text-slate-700">paid bills</span> (using actual paid amounts)
            </p>
            <p>plus</p>
            <p>
              <span className="font-semibold text-slate-700">unpaid bills</span> (using budgeted amounts).
            </p>
          </div>
          <div className="flex justify-end border-t border-slate-200 px-4 py-3">
            <button
              type="button"
              onClick={() => setBillsTotalInfoOpen(false)}
              className="cursor-pointer rounded-[2px] border border-slate-300 px-3 py-1.5 font-sans text-xs font-semibold text-slate-600 hover:bg-stone-50"
            >
              Close
            </button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={plannedSpendingInfoOpen} onOpenChange={setPlannedSpendingInfoOpen}>
        <DialogContent
          className="gap-0 rounded-[2px] border border-slate-300 bg-white p-0 shadow-none sm:max-w-md"
          showCloseButton
        >
          <DialogHeader className="border-b border-slate-200 px-4 py-3 text-center sm:text-center">
            <DialogTitle className="font-sans text-[15px] font-bold tracking-tight text-slate-700">
              Planned Spending
            </DialogTitle>
          </DialogHeader>
          <div className="flex flex-col items-center gap-1 px-4 py-4 text-center font-sans text-[13px] leading-snug text-slate-600">
            <p>These items come directly from</p>
            <p>
              <span className="font-semibold text-slate-700">Stash</span> or other{" "}
              <span className="font-semibold text-slate-700">Savings</span> accounts.
            </p>
            <p className="mt-2">They are not used in</p>
            <p>the monthly plan calculations.</p>
          </div>
          <div className="flex justify-end border-t border-slate-200 px-4 py-3">
            <button
              type="button"
              onClick={() => setPlannedSpendingInfoOpen(false)}
              className="cursor-pointer rounded-[2px] border border-slate-300 px-3 py-1.5 font-sans text-xs font-semibold text-slate-600 hover:bg-stone-50"
            >
              Close
            </button>
          </div>
        </DialogContent>
      </Dialog>

      <Dialog open={purchaseOpen} onOpenChange={setPurchaseOpen}>
        <DialogContent
          className="gap-3 rounded-[2px] border border-slate-300 bg-white p-4 shadow-none sm:max-w-md"
          showCloseButton
        >
          <DialogHeader className="gap-1">
            <DialogTitle className="font-sans text-[15px] font-bold tracking-tight text-slate-700">
              {purchaseEditId ? "Edit Spending" : "Planned Spending"}
            </DialogTitle>
          </DialogHeader>
          <div className="flex flex-col gap-3 font-sans">
            <label className="flex flex-col gap-1 text-[12px] font-medium text-slate-500">
              Name
              <input
                value={purchaseName}
                onChange={(event) => setPurchaseName(event.target.value)}
                className="h-9 rounded-[2px] border border-slate-300 bg-white px-3 text-[14px] font-medium text-slate-800 outline-none focus:border-[#0087D2]"
              />
            </label>
            <label className="flex flex-col gap-1 text-[12px] font-medium text-slate-500">
              Amount
              <input
                value={purchaseAmount}
                onChange={(event) => setPurchaseAmount(event.target.value.replace(/[^\d]/g, ""))}
                inputMode="numeric"
                className={cn(
                  "h-9 rounded-[2px] border border-slate-300 bg-white px-3 text-[15px] font-semibold tabular-nums text-slate-800 outline-none focus:border-[#0087D2]",
                  amountInter.className,
                )}
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="flex flex-col gap-1 text-[12px] font-medium text-slate-500">
                Month
                <select
                  value={purchaseMonth}
                  onChange={(event) => setPurchaseMonth(event.target.value as MonthLabel)}
                  className="h-9 rounded-[2px] border border-slate-300 bg-white px-2 text-[13px] text-slate-800 outline-none focus:border-[#0087D2]"
                >
                  {MONTH_LABELS.map((label, monthIndex) => {
                    const closed = getMonthStripFlags(monthIndex, { budgetYear: DEFAULT_BUDGET_YEAR }).isArchived
                    const editingOriginal =
                      purchaseEditId != null &&
                      stashSpending.find((item) => item.id === purchaseEditId)?.monthIndex === monthIndex
                    return (
                      <option key={label} value={label} disabled={closed && !editingOriginal}>
                        {monthLongNameFromLabel(label)}
                      </option>
                    )
                  })}
                </select>
              </label>
              <label className="flex flex-col gap-1 text-[12px] font-medium text-slate-500">
                Day
                <input
                  value={purchaseDay}
                  onChange={(event) => setPurchaseDay(event.target.value.replace(/[^\d]/g, "").slice(0, 2))}
                  inputMode="numeric"
                  className={cn(
                    "h-9 rounded-[2px] border border-slate-300 bg-white px-3 text-[13px] tabular-nums text-slate-800 outline-none focus:border-[#0087D2]",
                    amountInter.className,
                  )}
                />
              </label>
            </div>
            <div className="flex flex-col gap-1">
              <span className="text-[12px] font-medium text-slate-500">Apply to</span>
              <div className="inline-flex w-fit rounded-[2px] border border-slate-300 bg-white p-0.5">
                {(
                  [
                    ["direct-stash", "Direct Stash"],
                    ["timeline-bill", "Timeline Bill"],
                  ] as const
                ).map(([value, label]) => (
                  <button
                    key={value}
                    type="button"
                    onClick={() => setPurchaseApplyTo(value)}
                    className={cn(
                      "cursor-pointer rounded-[2px] px-2.5 py-1.5 text-[12px] font-medium",
                      purchaseApplyTo === value
                        ? "bg-[#0087D2] font-semibold text-white"
                        : "text-slate-500 hover:text-slate-700",
                    )}
                  >
                    {label}
                  </button>
                ))}
              </div>
            </div>
          </div>
          <DialogFooter className="gap-2 sm:justify-end">
            <button
              type="button"
              onClick={() => setPurchaseOpen(false)}
              className="cursor-pointer rounded-[2px] border border-slate-300 px-3 py-1.5 font-sans text-xs font-semibold text-slate-600 hover:bg-stone-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={saveStashSpending}
              className="cursor-pointer rounded-[2px] border border-[#0087D2] bg-[#0087D2] px-3 py-1.5 font-sans text-xs font-semibold text-white hover:bg-[#006BB3]"
            >
              Save
            </button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {cardModals.dialogs}
    </div>
  )
}
