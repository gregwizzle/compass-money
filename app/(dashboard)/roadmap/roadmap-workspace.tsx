"use client"

import { useEffect, useMemo, useState, type ReactNode } from "react"
import { Check, ChevronRight, HelpCircle, Map } from "lucide-react"
import {
  Dialog,
  DialogContent,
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
import { amountInter, myJourneyNav } from "@/lib/fonts"
import { SNAPSHOT_LIVING } from "@/lib/snapshot-demo-data"
import { SNAPSHOT_LIVING_GLYPH } from "@/lib/snapshot-living-glyphs"
import {
  SAVINGS_POTS,
  UNPLANNED_STASH_SPENT,
  decodeSource,
  encodeSource,
  isMonthBill,
  isMonthCategory,
  isMonthSource,
  savingsPotName,
  useLifeExtras,
  type LifeExtrasSource,
  type PlannedExpense,
} from "@/lib/life-extras"
import { cn } from "@/lib/utils"

type RoadmapTab = "life-extras" | "recurring-budget"
type LifeExtrasFilter = "all" | "stash-savings"

function isClosedBudgetMonth(monthIndex: number) {
  return getMonthStripFlags(monthIndex, { budgetYear: DEFAULT_BUDGET_YEAR }).isArchived
}

type BillApplyTo = "timeline-bill" | "direct-stash"
type IncomeApplyTo = "starting-funds" | "direct-stash"

type RecurringBill = {
  id: string
  name: string
  amount: number
  day: number
  /** Empty = every month; otherwise specific month indexes. */
  months: number[]
  applyTo: BillApplyTo
}

type LivingFund = {
  id: string
  name: string
  amount: number
}

type RecurringIncome = {
  id: string
  name: string
  amount: number
  day: number
  months: number[]
  applyTo: IncomeApplyTo
}

type PlannedWindfall = {
  id: string
  name: string
  amount: number
  monthIndex: number
  day: number
  applyTo: IncomeApplyTo
}

type BlueprintKind = "bill" | "living" | "planned" | "income" | "windfall"

const LIFE_EXTRAS_FILTERS: { id: LifeExtrasFilter; label: string }[] = [
  { id: "all", label: "All" },
  { id: "stash-savings", label: "Stash & Savings" },
]

type FormSession =
  | { mode: "add"; kind: BlueprintKind }
  | { mode: "edit"; kind: BlueprintKind; id: string }

const TABS: { id: RoadmapTab; label: string }[] = [
  { id: "recurring-budget", label: "The Grind" },
  { id: "life-extras", label: "Life & Extras" },
]

const planInnerCardClass =
  "flex min-w-0 flex-col overflow-hidden rounded-sm border border-slate-300/70 bg-white shadow-[0_2px_10px_rgba(15,23,42,0.06)]"

/** Matches Logbook / Snapshot activity row hover. */
const ROW_INTERACTIVE_CLASS =
  "cursor-pointer transition-colors duration-150 hover:bg-sky-50/90 hover:shadow-[inset_0_0_0_1px_rgba(2,132,199,0.22)] focus-visible:outline-none focus-visible:bg-sky-50/90 focus-visible:shadow-[inset_0_0_0_1px_rgba(2,132,199,0.22)]"

const BLUEPRINT_INFO: Record<
  BlueprintKind,
  { title: string; body: string }
> = {
  bill: {
    title: "My Recurring Bills",
    body: "Your baseline bill blueprint. These bills automatically populate each new month on your Timeline as it opens, and carry forward into next year when you archive 2026.",
  },
  living: {
    title: "My Living Expenses",
    body: "Your monthly lifestyle allowances. These buckets are automatically funded at the start of every new Timeline month and carry forward year-to-year.",
  },
  planned: {
    title: "Planned Expenses",
    body: "Everything outside your recurring budget for 2026, like a new oven, a car repair, or the holidays. Paid from Stash or Savings, it's a Plan you spend against and mark Done when finished. Paid from a month's budget, it becomes a one-time Bill in that month. These do not carry over into 2027.",
  },
  income: {
    title: "My Recurring Income",
    body: "Your predictable paychecks and payouts. Income collected during a month sits in your Income Dock and populates Starting Funds for the following month.",
  },
  windfall: {
    title: "Extra Cash",
    body: "One-time expected inflows for 2026 only (like bonuses or tax refunds). Route them directly into your Stash or into next month's Starting Funds. These do not carry over into 2027.",
  },
}

const FORM_TITLES: Record<
  BlueprintKind,
  { add: string; edit: string }
> = {
  bill: { add: "New Bill", edit: "Edit Bill" },
  living: { add: "New Living Expense", edit: "Edit Living Expense" },
  planned: { add: "New Planned Expense", edit: "Edit Planned Expense" },
  income: { add: "New Income", edit: "Edit Income" },
  windfall: { add: "Extra Cash", edit: "Edit Extra Cash" },
}

const INITIAL_RECURRING_BILLS: RecurringBill[] = [
  { id: "rent", name: "Rent or Mortgage", amount: 1650, day: 1, months: [], applyTo: "timeline-bill" },
  { id: "auto-ins", name: "Auto Insurance", amount: 138, day: 5, months: [], applyTo: "timeline-bill" },
  { id: "internet", name: "Internet", amount: 75, day: 10, months: [], applyTo: "timeline-bill" },
  { id: "electric", name: "Electric", amount: 120, day: 12, months: [], applyTo: "timeline-bill" },
  { id: "water", name: "Water & Trash", amount: 60, day: 15, months: [], applyTo: "timeline-bill" },
  { id: "netflix", name: "Netflix", amount: 25, day: 18, months: [], applyTo: "timeline-bill" },
  { id: "gym", name: "Gym Membership", amount: 55, day: 19, months: [], applyTo: "timeline-bill" },
  { id: "mobile", name: "Mobile Phone", amount: 90, day: 22, months: [], applyTo: "timeline-bill" },
  { id: "auto-loan", name: "Auto Loan", amount: 450, day: 28, months: [], applyTo: "timeline-bill" },
  {
    id: "hoa",
    name: "HOA Special Assessment",
    amount: 200,
    day: 15,
    months: [5, 7, 8],
    applyTo: "timeline-bill",
  },
  {
    id: "property-tax",
    name: "Property Tax",
    amount: 1200,
    day: 10,
    months: [3, 9],
    applyTo: "timeline-bill",
  },
  {
    id: "amazon-prime",
    name: "Amazon Prime",
    amount: 139,
    day: 14,
    months: [6],
    applyTo: "timeline-bill",
  },
  {
    id: "car-registration",
    name: "Car Registration",
    amount: 120,
    day: 1,
    months: [10],
    applyTo: "timeline-bill",
  },
]

const INITIAL_LIVING_FUNDS: LivingFund[] = SNAPSHOT_LIVING.map((line) => ({
  id: line.id,
  name: line.name,
  amount: line.target,
}))

const INITIAL_RECURRING_INCOME: RecurringIncome[] = [
  {
    id: "pay-1",
    name: "Paycheck (1st)",
    amount: 2800,
    day: 1,
    months: [],
    applyTo: "starting-funds",
  },
  {
    id: "pay-2",
    name: "Paycheck (15th)",
    amount: 2800,
    day: 15,
    months: [],
    applyTo: "starting-funds",
  },
  {
    id: "rental",
    name: "Rental Income",
    amount: 450,
    day: 5,
    months: [],
    applyTo: "starting-funds",
  },
  {
    id: "quarterly",
    name: "Quarterly Dividend",
    amount: 320,
    day: 20,
    months: [2, 5, 8, 11],
    applyTo: "direct-stash",
  },
]

const INITIAL_WINDFALLS: PlannedWindfall[] = [
  {
    id: "tax-refund",
    name: "Tax Refund",
    amount: 400,
    monthIndex: 0,
    day: 20,
    applyTo: "direct-stash",
  },
  {
    id: "bonus",
    name: "Year-End Bonus",
    amount: 5000,
    monthIndex: 11,
    day: 15,
    applyTo: "direct-stash",
  },
]

function dayOrdinal(day: number) {
  const mod100 = day % 100
  if (mod100 >= 11 && mod100 <= 13) return `${day}th`
  switch (day % 10) {
    case 1:
      return `${day}st`
    case 2:
      return `${day}nd`
    case 3:
      return `${day}rd`
    default:
      return `${day}th`
  }
}

function formatWhenOneOff(monthIndex: number, day: number) {
  return `${MONTH_LABELS[monthIndex]} ${day}, ${DEFAULT_BUDGET_YEAR}`
}

function DayBadge({ day }: { day: number }) {
  return (
    <span className="inline-flex rounded-md bg-sky-50 px-1.5 py-0.5 text-[11px] font-semibold tabular-nums text-sky-700 ring-1 ring-inset ring-sky-100">
      {dayOrdinal(day)}
    </span>
  )
}

function MonthBadge({ label }: { label: string }) {
  return (
    <span className="inline-flex rounded-md bg-amber-50 px-1.5 py-0.5 text-[11px] font-semibold text-amber-800 ring-1 ring-inset ring-amber-100/80">
      {label}
    </span>
  )
}

const SOURCE_BADGE_CLASS =
  "inline-flex rounded-[2px] border px-1.5 py-0.5 font-mono text-[10px] font-medium uppercase tracking-wide"

function SourceBadge({ source }: { source: LifeExtrasSource }) {
  if (source.kind === "stash") {
    return (
      <span className={cn(SOURCE_BADGE_CLASS, "border-indigo-300 bg-indigo-50 text-indigo-800")}>
        Stash
      </span>
    )
  }
  if (source.kind === "savings") {
    const potName = savingsPotName(source.potId)
    return (
      <span
        className={cn(SOURCE_BADGE_CLASS, "border-emerald-300 bg-emerald-50 text-emerald-800")}
        title={potName}
      >
        Savings
      </span>
    )
  }
  return (
    <span
      className={cn(SOURCE_BADGE_CLASS, "border-amber-300 bg-amber-50 text-amber-800")}
      title={`${monthLongNameFromLabel(MONTH_LABELS[source.monthIndex]!)} budget`}
    >
      {MONTH_LABELS[source.monthIndex]}
    </span>
  )
}

/** Done (Stash / Savings), Paid (month bill), or closed with its month (month category). */
function isPlannedFinished(item: PlannedExpense) {
  if (item.source.kind === "month") {
    return isClosedBudgetMonth(item.source.monthIndex) || (isMonthBill(item) && item.done)
  }
  return item.done
}

/** Stash / Savings items close to or over plan get a stronger Mark done cue. */
function isNearPlan(item: PlannedExpense) {
  return item.plan > 0 && item.spent >= item.plan * 0.9
}

const WHEN_PILL_CLASS = "inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[11px] font-semibold ring-1 ring-inset"

function PlannedWhen({ item }: { item: PlannedExpense }) {
  const monthLabel = item.monthIndex === null ? null : MONTH_LABELS[item.monthIndex]
  const dayText = item.day ? ` ${item.day}` : ""

  if (isPlannedFinished(item)) {
    const label = isMonthCategory(item) ? "Closed" : isMonthBill(item) ? "Paid" : "Done"
    return (
      <span className={cn(WHEN_PILL_CLASS, "bg-emerald-50 text-emerald-700 ring-emerald-100")}>
        <Check className="h-3 w-3 stroke-[2.5]" aria-hidden />
        {label}
        {monthLabel ? <span className="font-medium text-emerald-600/80">· {monthLabel}</span> : null}
      </span>
    )
  }
  if (isMonthCategory(item)) {
    return (
      <span className={cn(WHEN_PILL_CLASS, "bg-slate-50 text-slate-600 ring-slate-200")}>
        All of {monthLabel}
      </span>
    )
  }
  if (isMonthBill(item)) {
    return (
      <span className={cn(WHEN_PILL_CLASS, "bg-sky-50 text-sky-700 ring-sky-100")}>
        Due {monthLabel}
        {dayText}
      </span>
    )
  }
  if (item.monthIndex === null) {
    return (
      <span className={cn(WHEN_PILL_CLASS, "bg-slate-50 text-slate-500 ring-slate-200")}>
        Anytime
      </span>
    )
  }
  if (isClosedBudgetMonth(item.monthIndex)) {
    return (
      <span
        className={cn(WHEN_PILL_CLASS, "bg-amber-50 text-amber-800 ring-amber-100/80")}
        title={`Expected ${monthLongNameFromLabel(MONTH_LABELS[item.monthIndex]!)}, not marked done yet`}
      >
        Still open
      </span>
    )
  }
  return (
    <span className={cn(WHEN_PILL_CLASS, "bg-sky-50 text-sky-700 ring-sky-100")}>
      Expected {monthLabel}
      {dayText}
    </span>
  )
}

function PlannedExpenseRow({
  item,
  finished = false,
  onOpen,
  onToggleDone,
}: {
  item: PlannedExpense
  finished?: boolean
  onOpen: () => void
  onToggleDone: () => void
}) {
  const over = item.spent > item.plan
  const canMarkDone = item.source.kind !== "month"
  const nearPlan = isNearPlan(item)
  return (
    <tr
      tabIndex={0}
      className={cn(ROW_INTERACTIVE_CLASS, finished && "opacity-70")}
      onClick={onOpen}
      onKeyDown={(e) => {
        if (e.target !== e.currentTarget) return
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault()
          onOpen()
        }
      }}
    >
      <td className="max-w-[11rem] truncate py-2 pl-3 pr-2 text-[12px] font-medium text-slate-800">
        {item.name}
      </td>
      <td className="whitespace-nowrap px-2 py-2">
        <PlannedWhen item={item} />
      </td>
      <td className="whitespace-nowrap px-2 py-2 text-[12px]">
        <SourceBadge source={item.source} />
      </td>
      <AmountCell className="px-2">{fmtDollars(item.plan)}</AmountCell>
      <AmountCell className={cn("px-2", over ? "text-rose-600" : "font-semibold text-slate-600")}>
        <span className="inline-flex items-center justify-end gap-1.5">
          {over ? (
            <span className="rounded-[2px] bg-rose-50 px-1 py-px font-sans text-[9px] font-bold uppercase tracking-wider text-rose-600 ring-1 ring-inset ring-rose-200">
              Over
            </span>
          ) : null}
          {fmtDollars(item.spent)}
        </span>
      </AmountCell>
      <td className="whitespace-nowrap py-2 pl-1 pr-2 text-right">
        {canMarkDone ? (
          <button
            type="button"
            onClick={(e) => {
              e.stopPropagation()
              onToggleDone()
            }}
            className={cn(
              "cursor-pointer whitespace-nowrap rounded-sm px-1.5 py-0.5 text-[10px] font-semibold uppercase tracking-wide transition-colors",
              finished
                ? "text-slate-400 hover:text-slate-600"
                : nearPlan
                  ? "bg-[#0087D2]/10 text-[#0087D2] hover:bg-[#0087D2]/15"
                  : "text-slate-400 hover:bg-slate-100 hover:text-slate-600",
            )}
          >
            {finished ? "Reopen" : nearPlan ? "Mark done?" : "Mark done"}
          </button>
        ) : null}
      </td>
    </tr>
  )
}

function EmptyPlanRow({ colSpan, children }: { colSpan: number; children: ReactNode }) {
  return (
    <tr>
      <td colSpan={colSpan} className="px-3 py-4 text-center text-[12px] italic text-slate-400">
        {children}
      </td>
    </tr>
  )
}

function WhenRecurringCell({ day, months }: { day: number; months: number[] }) {
  if (months.length === 0) {
    return (
      <span className="inline-flex flex-wrap items-center gap-x-1 gap-y-1 text-[12px] text-slate-600">
        <span>Every month on the</span>
        <DayBadge day={day} />
      </span>
    )
  }

  const labels = [...months]
    .sort((a, b) => a - b)
    .map((i) => MONTH_LABELS[i]!)

  return (
    <span className="inline-flex flex-wrap items-center gap-x-1 gap-y-1 text-[12px] text-slate-600">
      {labels.map((label, i) => (
        <span key={label} className="inline-flex items-center gap-1">
          {i > 0 ? <span className="text-slate-400">,</span> : null}
          <MonthBadge label={label} />
        </span>
      ))}
      <span>on the</span>
      <DayBadge day={day} />
    </span>
  )
}

function RecurringGroupSubtotal({
  kind,
  total,
  colSpan,
}: {
  kind: "monthly" | "occasional"
  /** Kept for call-site clarity; pill copy is driven by `kind`. */
  label?: string
  total: number
  colSpan: number
}) {
  const isMonthly = kind === "monthly"
  return (
    <tr>
      <td
        colSpan={colSpan}
        className={cn(
          "bg-white px-0 py-0",
          isMonthly
            ? "shadow-[inset_0_1px_0_0_rgb(226,232,240)]"
            : "shadow-[inset_0_1px_0_0_rgb(253,230,138)]",
        )}
      >
        <div className="flex justify-end px-1 py-2">
          <span
            className={cn(
              "inline-flex items-baseline gap-2 rounded-md border px-2.5 py-1",
              isMonthly
                ? "border-slate-200/90 bg-slate-100"
                : "border-amber-200/80 bg-amber-50/90",
            )}
          >
            <span
              className={cn(
                "text-[9px] font-bold uppercase tracking-wider",
                isMonthly ? "text-slate-500" : "text-amber-800/80",
              )}
            >
              {isMonthly ? "Monthly Total" : "Occasional Total"}
            </span>
            <span
              className={cn(
                `whitespace-nowrap text-[12px] font-bold tabular-nums ${amountInter.className}`,
                isMonthly ? "text-slate-800" : "text-amber-950",
              )}
            >
              {isMonthly
                ? `${fmtDollars(total)} / mo`
                : `${fmtDollars(total)} / yr`}
            </span>
          </span>
        </div>
      </td>
    </tr>
  )
}

function AmountCell({
  children,
  className,
}: {
  children: ReactNode
  className?: string
}) {
  return (
    <td
      className={cn(
        `whitespace-nowrap bg-slate-50/40 px-3 py-2 text-right text-[12px] font-bold tabular-nums text-slate-800 ${amountInter.className}`,
        className,
      )}
    >
      {children}
    </td>
  )
}

function partitionRecurring<T extends { months: number[]; amount: number }>(
  items: T[],
) {
  const monthly = items.filter((item) => item.months.length === 0)
  const occasional = items.filter((item) => item.months.length > 0)
  const monthlyTotal = monthly.reduce((s, item) => s + item.amount, 0)
  const occasionalAnnual = occasional.reduce(
    (s, item) => s + item.amount * item.months.length,
    0,
  )
  return { monthly, occasional, monthlyTotal, occasionalAnnual }
}

function fmtDollars(n: number) {
  const sign = n < 0 ? "-" : ""
  return `${sign}$${Math.abs(Math.round(n)).toLocaleString()}`
}

function sortRecurringByWhen<T extends { day: number; months: number[] }>(items: T[]) {
  return [...items].sort((a, b) => {
    const aEvery = a.months.length === 0
    const bEvery = b.months.length === 0
    if (aEvery !== bEvery) return aEvery ? -1 : 1
    if (aEvery && bEvery) return a.day - b.day
    const aFirst = Math.min(...a.months)
    const bFirst = Math.min(...b.months)
    if (aFirst !== bFirst) return aFirst - bFirst
    return a.day - b.day
  })
}

type RoadmapWorkspaceProps = {
  initialMonth?: MonthLabel
}

function BlueprintInfoButton({
  onInfo,
  label,
}: {
  onInfo: () => void
  label: string
}) {
  return (
    <button
      type="button"
      onClick={(e) => {
        e.stopPropagation()
        onInfo()
      }}
      className="inline-flex cursor-pointer rounded-sm p-0.5 text-slate-400 outline-none transition-colors hover:text-[#0087D2] focus-visible:ring-2 focus-visible:ring-[#0087D2] focus-visible:ring-offset-1"
      aria-label={label}
      title={label}
    >
      <HelpCircle className="h-3.5 w-3.5 stroke-[1.75]" aria-hidden />
    </button>
  )
}

function ApplyToBadge({
  label,
  tone,
}: {
  label: string
  tone: "sky" | "emerald"
}) {
  return (
    <span
      className={cn(
        "inline-flex rounded-md px-1.5 py-0.5 text-[11px] font-medium",
        tone === "sky" ? "bg-sky-50 text-sky-800" : "bg-emerald-50 text-emerald-800",
      )}
    >
      {label}
    </span>
  )
}

function SectionCard({
  title,
  actionLabel,
  onAction,
  onInfo,
  infoLabel,
  children,
  footer,
}: {
  title: string
  actionLabel: string
  onAction: () => void
  onInfo: () => void
  infoLabel: string
  children: ReactNode
  footer?: ReactNode
}) {
  return (
    <article className={planInnerCardClass}>
      <div className="flex items-center justify-between gap-3 border-b border-slate-200 px-3 py-2.5">
        <h3 className="inline-flex items-center gap-1.5 text-[12px] font-semibold text-slate-700">
          {title}
          <BlueprintInfoButton onInfo={onInfo} label={infoLabel} />
        </h3>
        <button
          type="button"
          onClick={onAction}
          className="inline-flex shrink-0 cursor-pointer items-center font-sans text-[11px] font-semibold text-[#0087D2] underline-offset-2 hover:underline"
        >
          {actionLabel}
        </button>
      </div>
      <div className="overflow-x-auto">{children}</div>
      {footer ? <div className="border-t border-slate-100 px-3 py-2.5">{footer}</div> : null}
    </article>
  )
}

function PlanTable({
  children,
  head,
  compact = false,
}: {
  children: ReactNode
  head?: ReactNode
  compact?: boolean
}) {
  return (
    <div className="px-5">
      <table
        className={cn(
          "w-full border-collapse text-left",
          "[&_tbody_tr:not(:last-child)>td]:shadow-[inset_0_-1px_0_0_rgb(241,245,249)]",
          compact ? "min-w-0" : "min-w-[36rem]",
        )}
      >
        {head ? <thead>{head}</thead> : null}
        <tbody>{children}</tbody>
      </table>
    </div>
  )
}

/**
 * Roadmap: The Grind (recurring budget) and Life & Extras blueprints for the budget year.
 */
export function RoadmapWorkspace(_props: RoadmapWorkspaceProps) {
  const [activeTab, setActiveTab] = useState<RoadmapTab>("recurring-budget")
  const [infoKind, setInfoKind] = useState<BlueprintKind | null>(null)
  const [formSession, setFormSession] = useState<FormSession | null>(null)
  const [confirmDelete, setConfirmDelete] = useState(false)
  const [draftBaseline, setDraftBaseline] = useState("")
  const [pendingBaseline, setPendingBaseline] = useState(false)

  const [recurringBills, setRecurringBills] =
    useState<RecurringBill[]>(INITIAL_RECURRING_BILLS)
  const [livingFunds, setLivingFunds] = useState<LivingFund[]>(INITIAL_LIVING_FUNDS)
  const { plannedExpenses, addPlannedExpense, updatePlannedExpense, removePlannedExpense } =
    useLifeExtras()
  const [lifeFilter, setLifeFilter] = useState<LifeExtrasFilter>("all")
  const [finishedOpen, setFinishedOpen] = useState(false)
  const [recurringIncome, setRecurringIncome] =
    useState<RecurringIncome[]>(INITIAL_RECURRING_INCOME)
  const [windfalls, setWindfalls] = useState<PlannedWindfall[]>(INITIAL_WINDFALLS)

  const [draftName, setDraftName] = useState("")
  const [draftAmount, setDraftAmount] = useState("")
  const [draftDay, setDraftDay] = useState("1")
  const [draftMonth, setDraftMonth] = useState<MonthLabel>("Jan")
  const [draftEveryMonth, setDraftEveryMonth] = useState(true)
  const [draftBillApplyTo, setDraftBillApplyTo] =
    useState<BillApplyTo>("timeline-bill")
  const [draftIncomeApplyTo, setDraftIncomeApplyTo] =
    useState<IncomeApplyTo>("starting-funds")
  const [draftSource, setDraftSource] = useState("stash")
  /** "" = anytime. */
  const [draftExpected, setDraftExpected] = useState<"" | MonthLabel>("")

  const sortedBills = useMemo(
    () => sortRecurringByWhen(recurringBills),
    [recurringBills],
  )
  const sortedIncome = useMemo(
    () => sortRecurringByWhen(recurringIncome),
    [recurringIncome],
  )
  const showMonthItems = lifeFilter === "all"
  const { openPlanned, finishedPlanned } = useMemo(() => {
    const visible = plannedExpenses
      .filter((item) => showMonthItems || !isMonthSource(item.source))
      .sort((a, b) => {
        const aMonth = a.monthIndex ?? 12
        const bMonth = b.monthIndex ?? 12
        if (aMonth !== bMonth) return aMonth - bMonth
        return (a.day ?? 0) - (b.day ?? 0)
      })
    return {
      openPlanned: visible.filter((item) => !isPlannedFinished(item)),
      finishedPlanned: visible.filter(isPlannedFinished),
    }
  }, [plannedExpenses, showMonthItems])
  const sortedWindfalls = useMemo(
    () =>
      windfalls
        .filter((item) => showMonthItems || item.applyTo === "direct-stash")
        .sort((a, b) =>
          a.monthIndex !== b.monthIndex
            ? a.monthIndex - b.monthIndex
            : a.day - b.day,
        ),
    [windfalls, showMonthItems],
  )

  const draftSnapshot = useMemo(
    () =>
      JSON.stringify({
        draftName,
        draftAmount,
        draftDay,
        draftMonth,
        draftEveryMonth,
        draftBillApplyTo,
        draftIncomeApplyTo,
        draftSource,
        draftExpected,
      }),
    [
      draftName,
      draftAmount,
      draftDay,
      draftMonth,
      draftEveryMonth,
      draftBillApplyTo,
      draftIncomeApplyTo,
      draftSource,
      draftExpected,
    ],
  )

  const isEditDirty =
    formSession?.mode === "edit" && draftSnapshot !== draftBaseline

  const formKind = formSession?.kind ?? null

  const resetDraftDefaults = (kind: BlueprintKind) => {
    setDraftName("")
    setDraftAmount("")
    setDraftDay(kind === "planned" ? "" : "1")
    setDraftMonth("Jan")
    setDraftEveryMonth(kind === "bill" || kind === "income")
    setDraftBillApplyTo("timeline-bill")
    setDraftIncomeApplyTo(kind === "windfall" ? "direct-stash" : "starting-funds")
    setDraftSource("stash")
    setDraftExpected("")
  }

  const closeForm = () => {
    setFormSession(null)
    setConfirmDelete(false)
    setDraftBaseline("")
    setPendingBaseline(false)
    resetDraftDefaults("bill")
  }

  const openAddModal = (kind: BlueprintKind) => {
    setConfirmDelete(false)
    setPendingBaseline(false)
    resetDraftDefaults(kind)
    setFormSession({ mode: "add", kind })
  }

  const loadDraftFromItem = (kind: BlueprintKind, id: string) => {
    if (kind === "bill") {
      const item = recurringBills.find((b) => b.id === id)
      if (!item) return false
      setDraftName(item.name)
      setDraftAmount(String(item.amount))
      setDraftDay(String(item.day))
      setDraftEveryMonth(item.months.length === 0)
      setDraftMonth(
        item.months.length > 0
          ? MONTH_LABELS[Math.min(...item.months)]!
          : "Jan",
      )
      setDraftBillApplyTo(item.applyTo)
      return true
    }
    if (kind === "living") {
      const item = livingFunds.find((b) => b.id === id)
      if (!item) return false
      setDraftName(item.name)
      setDraftAmount(String(item.amount))
      return true
    }
    if (kind === "planned") {
      const item = plannedExpenses.find((b) => b.id === id)
      if (!item) return false
      setDraftName(item.name)
      setDraftAmount(String(item.plan))
      setDraftDay(item.day ? String(item.day) : "")
      setDraftExpected(item.monthIndex === null ? "" : MONTH_LABELS[item.monthIndex]!)
      setDraftSource(encodeSource(item.source))
      return true
    }
    if (kind === "income") {
      const item = recurringIncome.find((b) => b.id === id)
      if (!item) return false
      setDraftName(item.name)
      setDraftAmount(String(item.amount))
      setDraftDay(String(item.day))
      setDraftEveryMonth(item.months.length === 0)
      setDraftMonth(
        item.months.length > 0
          ? MONTH_LABELS[Math.min(...item.months)]!
          : "Jan",
      )
      setDraftIncomeApplyTo(item.applyTo)
      return true
    }
    const item = windfalls.find((b) => b.id === id)
    if (!item) return false
    setDraftName(item.name)
    setDraftAmount(String(item.amount))
    setDraftDay(String(item.day))
    setDraftMonth(MONTH_LABELS[item.monthIndex]!)
    setDraftIncomeApplyTo(item.applyTo)
    return true
  }

  const openEditModal = (kind: BlueprintKind, id: string) => {
    setConfirmDelete(false)
    if (!loadDraftFromItem(kind, id)) return
    setPendingBaseline(true)
    setFormSession({ mode: "edit", kind, id })
  }

  useEffect(() => {
    if (pendingBaseline && formSession?.mode === "edit") {
      setDraftBaseline(draftSnapshot)
      setPendingBaseline(false)
    }
  }, [pendingBaseline, formSession, draftSnapshot])

  const parseAmount = () => {
    const n = Number.parseInt(draftAmount || "0", 10)
    return Number.isFinite(n) ? Math.max(0, n) : 0
  }

  const parseDay = () => {
    const n = Number.parseInt(draftDay || "1", 10)
    return Math.min(31, Math.max(1, Number.isFinite(n) ? n : 1))
  }

  const parseOptionalDay = () => {
    if (!draftDay.trim()) return null
    return parseDay()
  }

  const handleSaveForm = () => {
    if (!formSession) return
    const name = draftName.trim()
    const amount = parseAmount()
    if (!name || amount <= 0) return
    const day = parseDay()
    const monthIndex = MONTH_LABELS.indexOf(draftMonth)
    const m = monthIndex < 0 ? 0 : monthIndex
    const { kind, mode } = formSession
    if (lifeMonthBlocked) return

    if (kind === "planned") {
      const source = decodeSource(draftSource)
      const onMonth = isMonthSource(source)
      const expectedIndex = draftExpected ? MONTH_LABELS.indexOf(draftExpected) : -1
      const payload = {
        name,
        plan: amount,
        source,
        monthIndex: onMonth ? source.monthIndex : expectedIndex >= 0 ? expectedIndex : null,
        day: onMonth && draftMonthKind === "category" ? null : parseOptionalDay(),
        monthKind: onMonth ? draftMonthKind : undefined,
      }
      if (mode === "add") addPlannedExpense({ ...payload, spent: 0, done: false })
      else if (isEditDirty) updatePlannedExpense(formSession.id, payload)
      else return
      closeForm()
      return
    }

    if (mode === "add") {
      const id = `${kind}-${Date.now()}`
      if (kind === "bill") {
        setRecurringBills((prev) => [
          ...prev,
          {
            id,
            name,
            amount,
            day,
            months: draftEveryMonth ? [] : [m],
            applyTo: draftBillApplyTo,
          },
        ])
      } else if (kind === "living") {
        setLivingFunds((prev) => [...prev, { id, name, amount }])
      } else if (kind === "income") {
        setRecurringIncome((prev) => [
          ...prev,
          {
            id,
            name,
            amount,
            day,
            months: draftEveryMonth ? [] : [m],
            applyTo: draftIncomeApplyTo,
          },
        ])
      } else {
        setWindfalls((prev) => [
          ...prev,
          {
            id,
            name,
            amount,
            monthIndex: m,
            day,
            applyTo: draftIncomeApplyTo,
          },
        ])
      }
      closeForm()
      return
    }

    if (!isEditDirty) return
    const id = formSession.id

    if (kind === "bill") {
      setRecurringBills((prev) =>
        prev.map((item) =>
          item.id === id
            ? {
                ...item,
                name,
                amount,
                day,
                months: draftEveryMonth ? [] : [m],
                applyTo: draftBillApplyTo,
              }
            : item,
        ),
      )
    } else if (kind === "living") {
      setLivingFunds((prev) =>
        prev.map((item) =>
          item.id === id ? { ...item, name, amount } : item,
        ),
      )
    } else if (kind === "income") {
      setRecurringIncome((prev) =>
        prev.map((item) =>
          item.id === id
            ? {
                ...item,
                name,
                amount,
                day,
                months: draftEveryMonth ? [] : [m],
                applyTo: draftIncomeApplyTo,
              }
            : item,
        ),
      )
    } else {
      setWindfalls((prev) =>
        prev.map((item) =>
          item.id === id
            ? {
                ...item,
                name,
                amount,
                monthIndex: m,
                day,
                applyTo: draftIncomeApplyTo,
              }
            : item,
        ),
      )
    }
    closeForm()
  }

  const handleConfirmDelete = () => {
    if (!formSession || formSession.mode !== "edit") return
    const { kind, id } = formSession
    if (kind === "bill") {
      setRecurringBills((prev) => prev.filter((item) => item.id !== id))
    } else if (kind === "living") {
      setLivingFunds((prev) => prev.filter((item) => item.id !== id))
    } else if (kind === "planned") {
      removePlannedExpense(id)
    } else if (kind === "income") {
      setRecurringIncome((prev) => prev.filter((item) => item.id !== id))
    } else {
      setWindfalls((prev) => prev.filter((item) => item.id !== id))
    }
    closeForm()
  }

  const formTitle = formKind
    ? formSession?.mode === "edit"
      ? FORM_TITLES[formKind].edit
      : FORM_TITLES[formKind].add
    : ""

  const isLifeKind = formKind === "planned"
  const draftSourceParsed = decodeSource(draftSource)
  const draftSourceIsMonth = isMonthSource(draftSourceParsed)
  const originalPlanned =
    formSession?.mode === "edit" && formKind === "planned"
      ? plannedExpenses.find((item) => item.id === formSession.id)
      : undefined
  const originalSourceValue = originalPlanned ? encodeSource(originalPlanned.source) : null
  /** Month items keep their kind; anything newly moved onto a month becomes a one-time Bill. */
  const draftMonthKind: "bill" | "category" =
    originalPlanned && isMonthCategory(originalPlanned) && draftSourceIsMonth
      ? "category"
      : "bill"
  const draftMonthName = draftSourceIsMonth
    ? monthLongNameFromLabel(MONTH_LABELS[draftSourceParsed.monthIndex]!)
    : ""

  /** Closed months can't take new plans; an item already there may stay put. */
  const lifeMonthBlocked = (() => {
    if (!isLifeKind) return false
    if (draftSourceIsMonth) {
      return (
        isClosedBudgetMonth(draftSourceParsed.monthIndex) &&
        originalSourceValue !== draftSource
      )
    }
    if (!draftExpected) return false
    const expectedIndex = MONTH_LABELS.indexOf(draftExpected)
    return (
      isClosedBudgetMonth(expectedIndex) && originalPlanned?.monthIndex !== expectedIndex
    )
  })()

  const selectDraftSource = (value: string) => {
    setDraftSource(value)
    const next = decodeSource(value)
    if (isMonthSource(next)) setDraftExpected(MONTH_LABELS[next.monthIndex]!)
  }

  const togglePlannedDone = (item: PlannedExpense) => {
    updatePlannedExpense(item.id, { done: !item.done })
  }

  const canSaveAdd =
    formSession?.mode === "add" &&
    draftName.trim().length > 0 &&
    parseAmount() > 0 &&
    !lifeMonthBlocked

  const canSaveEdit = isEditDirty && !lifeMonthBlocked


  return (
    <div className="relative flex flex-col">
      <div className="flex min-w-0 flex-col gap-4 px-4 pb-4 pt-7">
        <header aria-labelledby="roadmap-heading">
          <h1
            id="roadmap-heading"
            className="flex min-w-0 items-center gap-2.5 font-sans text-2xl font-semibold leading-[1.15] tracking-[-0.02em] text-slate-600"
          >
            <Map className="h-7 w-7 shrink-0 stroke-[1.5] text-[#0087D2]" aria-hidden />
            <span className="min-w-0 truncate">{DEFAULT_BUDGET_YEAR} Roadmap</span>
          </h1>

          <div
            className="mt-3 flex items-end gap-1 border-b border-[#0087D2]"
            role="tablist"
            aria-label="Roadmap sections"
          >
            {TABS.map((tab) => {
              const isActive = activeTab === tab.id
              return (
                <button
                  key={tab.id}
                  type="button"
                  role="tab"
                  aria-selected={isActive}
                  onClick={() => setActiveTab(tab.id)}
                  className={cn(
                    "cursor-pointer px-3 py-1.5 font-sans text-sm font-medium",
                    isActive
                      ? "-mb-px rounded-t-[2px] border-x border-b border-t border-x-[#0087D2] border-b-stone-100 border-t-[#0087D2] bg-stone-100 font-semibold text-[#0087D2]"
                      : "rounded-t-[2px] text-slate-500 hover:text-slate-800",
                  )}
                >
                  {tab.label}
                </button>
              )
            })}
          </div>
        </header>

        <div className="relative z-10 min-w-0 space-y-4">
          {activeTab === "life-extras" ? (
            <div className="flex min-w-0 flex-col gap-3">
              <div className="flex min-w-0 items-center justify-end gap-4">
                <div
                  className="inline-flex shrink-0 rounded-lg border border-slate-200 bg-white p-0.5"
                  role="radiogroup"
                  aria-label="Show items"
                >
                  {LIFE_EXTRAS_FILTERS.map((filter) => {
                    const isActive = lifeFilter === filter.id
                    return (
                      <button
                        key={filter.id}
                        type="button"
                        role="radio"
                        aria-checked={isActive}
                        onClick={() => setLifeFilter(filter.id)}
                        className={cn(
                          "cursor-pointer rounded-md px-2.5 py-1 text-[12px] font-medium",
                          isActive
                            ? "bg-[#0087D2] font-semibold text-white shadow-sm"
                            : "text-slate-500 hover:text-slate-700",
                        )}
                      >
                        {filter.label}
                      </button>
                    )
                  })}
                </div>
              </div>

            <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] lg:items-start">
              <SectionCard
                title="Planned Expenses"
                actionLabel="+ Planned Expense"
                onAction={() => openAddModal("planned")}
                onInfo={() => setInfoKind("planned")}
                infoLabel="About Planned Expenses"
                footer={
                  <div className="flex items-baseline justify-between gap-3 text-[12px]">
                    <span className="text-slate-500">
                      <span className="font-medium text-slate-600">Unplanned Stash spending</span>
                      {" · "}swipes assigned straight to Stash
                    </span>
                    <span
                      className={`whitespace-nowrap font-bold tabular-nums text-slate-800 ${amountInter.className}`}
                    >
                      {fmtDollars(UNPLANNED_STASH_SPENT)}
                    </span>
                  </div>
                }
              >
                <PlanTable
                  compact
                  head={
                    <tr className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                      <th className="px-3 pb-1 pt-2 font-semibold" colSpan={3}>
                        <span className="sr-only">Planned expense</span>
                      </th>
                      <th className="px-2 pb-1 pt-2 text-right font-semibold">Plan</th>
                      <th className="px-2 pb-1 pt-2 text-right font-semibold">Spent</th>
                      <th className="px-1 pb-1 pt-2">
                        <span className="sr-only">Actions</span>
                      </th>
                    </tr>
                  }
                >
                  {openPlanned.length === 0 && finishedPlanned.length === 0 ? (
                    <EmptyPlanRow colSpan={6}>No planned expenses yet.</EmptyPlanRow>
                  ) : null}
                  {openPlanned.map((item) => (
                    <PlannedExpenseRow
                      key={item.id}
                      item={item}
                      onOpen={() => openEditModal("planned", item.id)}
                      onToggleDone={() => togglePlannedDone(item)}
                    />
                  ))}
                  {finishedPlanned.length > 0 ? (
                    <tr>
                      <td colSpan={6} className="px-0 py-0">
                        <button
                          type="button"
                          onClick={() => setFinishedOpen((open) => !open)}
                          aria-expanded={finishedOpen}
                          className="flex w-full cursor-pointer items-center gap-1.5 px-3 py-2 text-left text-[11px] font-semibold uppercase tracking-wider text-slate-400 transition-colors hover:text-slate-600"
                        >
                          <ChevronRight
                            className={cn(
                              "h-3.5 w-3.5 stroke-[2] transition-transform",
                              finishedOpen && "rotate-90",
                            )}
                            aria-hidden
                          />
                          Done ({finishedPlanned.length})
                        </button>
                      </td>
                    </tr>
                  ) : null}
                  {finishedOpen
                    ? finishedPlanned.map((item) => (
                        <PlannedExpenseRow
                          key={item.id}
                          item={item}
                          finished
                          onOpen={() => openEditModal("planned", item.id)}
                          onToggleDone={() => togglePlannedDone(item)}
                        />
                      ))
                    : null}
                </PlanTable>
              </SectionCard>

              <div className="flex min-w-0 flex-col gap-4">
              <SectionCard
                title="Extra Cash"
                actionLabel="+ Extra Cash"
                onAction={() => openAddModal("windfall")}
                onInfo={() => setInfoKind("windfall")}
                infoLabel="About Extra Cash"
              >
                <PlanTable compact>
                  {sortedWindfalls.length === 0 ? (
                    <EmptyPlanRow colSpan={4}>No extra cash planned.</EmptyPlanRow>
                  ) : null}
                  {sortedWindfalls.map((item) => (
                    <tr
                      key={item.id}
                      tabIndex={0}
                      className={ROW_INTERACTIVE_CLASS}
                      onClick={() => openEditModal("windfall", item.id)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter" || e.key === " ") {
                          e.preventDefault()
                          openEditModal("windfall", item.id)
                        }
                      }}
                    >
                      <td className="max-w-[14rem] truncate px-3 py-2 text-[12px] font-medium text-slate-800">
                        {item.name}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-[12px] text-slate-600">
                        {formatWhenOneOff(item.monthIndex, item.day)}
                      </td>
                      <td className="whitespace-nowrap px-3 py-2 text-[12px]">
                        <ApplyToBadge
                          label={
                            item.applyTo === "starting-funds"
                              ? "Starting Funds"
                              : "Direct Stash"
                          }
                          tone={
                            item.applyTo === "starting-funds" ? "sky" : "emerald"
                          }
                        />
                      </td>
                      <AmountCell className="text-emerald-700">
                        +{fmtDollars(item.amount)}
                      </AmountCell>
                    </tr>
                  ))}
                </PlanTable>
              </SectionCard>
              </div>
            </div>
            </div>
          ) : null}

          {activeTab === "recurring-budget" ? (
            <div className="grid min-w-0 grid-cols-1 gap-4 lg:grid-cols-[minmax(0,1.38fr)_minmax(0,1fr)] lg:items-start">
              <SectionCard
                title="My Recurring Bills"
                actionLabel="+ New Bill"
                onAction={() => openAddModal("bill")}
                onInfo={() => setInfoKind("bill")}
                infoLabel="About My Recurring Bills"
              >
                <PlanTable compact>
                  {(() => {
                    const { monthly, occasional, monthlyTotal, occasionalAnnual } =
                      partitionRecurring(sortedBills)
                    return (
                      <>
                        {monthly.map((bill) => (
                          <tr
                            key={bill.id}
                            tabIndex={0}
                            className={ROW_INTERACTIVE_CLASS}
                            onClick={() => openEditModal("bill", bill.id)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault()
                                openEditModal("bill", bill.id)
                              }
                            }}
                          >
                            <td className="max-w-[14rem] truncate px-3 py-2 text-[12px] font-medium text-slate-800">
                              {bill.name}
                            </td>
                            <td className="px-3 py-2">
                              <WhenRecurringCell
                                day={bill.day}
                                months={bill.months}
                              />
                            </td>
                            <AmountCell>{fmtDollars(bill.amount)}</AmountCell>
                          </tr>
                        ))}
                        {monthly.length > 0 ? (
                          <RecurringGroupSubtotal
                            kind="monthly"
                            label="Monthly Bills Total"
                            total={monthlyTotal}
                            colSpan={3}
                          />
                        ) : null}
                        {occasional.map((bill) => (
                          <tr
                            key={bill.id}
                            tabIndex={0}
                            className={ROW_INTERACTIVE_CLASS}
                            onClick={() => openEditModal("bill", bill.id)}
                            onKeyDown={(e) => {
                              if (e.key === "Enter" || e.key === " ") {
                                e.preventDefault()
                                openEditModal("bill", bill.id)
                              }
                            }}
                          >
                            <td className="max-w-[14rem] truncate px-3 py-2 text-[12px] font-medium text-slate-800">
                              {bill.name}
                            </td>
                            <td className="px-3 py-2">
                              <WhenRecurringCell
                                day={bill.day}
                                months={bill.months}
                              />
                            </td>
                            <AmountCell>{fmtDollars(bill.amount)}</AmountCell>
                          </tr>
                        ))}
                        {occasional.length > 0 ? (
                          <RecurringGroupSubtotal
                            kind="occasional"
                            label="Occasional Bills Total"
                            total={occasionalAnnual}
                            colSpan={3}
                          />
                        ) : null}
                      </>
                    )
                  })()}
                </PlanTable>
              </SectionCard>

              <div className="flex min-w-0 flex-col gap-4">
                <SectionCard
                  title="My Living Expenses"
                  actionLabel="+ New Living Expense"
                  onAction={() => openAddModal("living")}
                  onInfo={() => setInfoKind("living")}
                  infoLabel="About My Living Expenses"
                >
                  <PlanTable compact>
                    {livingFunds.map((fund) => {
                      const glyph = SNAPSHOT_LIVING_GLYPH[fund.id]
                      return (
                        <tr
                          key={fund.id}
                          tabIndex={0}
                          className={ROW_INTERACTIVE_CLASS}
                          onClick={() => openEditModal("living", fund.id)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter" || e.key === " ") {
                              e.preventDefault()
                              openEditModal("living", fund.id)
                            }
                          }}
                        >
                          <td className="px-3 py-2 text-[12px] font-medium text-slate-800">
                            <span className="inline-flex min-w-0 items-center gap-2">
                              {glyph ? (
                                <glyph.Icon
                                  className={cn(
                                    "h-3.5 w-3.5 shrink-0 stroke-[1.5]",
                                    glyph.className,
                                  )}
                                  aria-hidden
                                />
                              ) : null}
                              <span className="truncate">{fund.name}</span>
                            </span>
                          </td>
                          <AmountCell>{fmtDollars(fund.amount)}</AmountCell>
                        </tr>
                      )
                    })}
                  </PlanTable>
                </SectionCard>

                <SectionCard
                  title="My Recurring Income"
                  actionLabel="+ New Income"
                  onAction={() => openAddModal("income")}
                  onInfo={() => setInfoKind("income")}
                  infoLabel="About My Recurring Income"
                  footer={
                    <p className="text-[11.5px] leading-relaxed text-slate-500">
                      Monthly / timeline income collected in a given month populates{" "}
                      <span className="font-medium text-slate-600">Starting Funds</span>{" "}
                      for the following month on the Forecast tab.
                    </p>
                  }
                >
                  <PlanTable>
                    {(() => {
                      const { monthly, occasional, monthlyTotal, occasionalAnnual } =
                        partitionRecurring(sortedIncome)
                      return (
                        <>
                          {monthly.map((item) => (
                            <tr
                              key={item.id}
                              tabIndex={0}
                              className={ROW_INTERACTIVE_CLASS}
                              onClick={() => openEditModal("income", item.id)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault()
                                  openEditModal("income", item.id)
                                }
                              }}
                            >
                              <td className="max-w-[14rem] truncate px-3 py-2 text-[12px] font-medium text-slate-800">
                                {item.name}
                              </td>
                              <td className="px-3 py-2">
                                <WhenRecurringCell
                                  day={item.day}
                                  months={item.months}
                                />
                              </td>
                              <td className="whitespace-nowrap px-3 py-2 text-[12px]">
                                <ApplyToBadge
                                  label={
                                    item.applyTo === "starting-funds"
                                      ? "Starting Funds"
                                      : "Direct Stash"
                                  }
                                  tone={
                                    item.applyTo === "starting-funds"
                                      ? "sky"
                                      : "emerald"
                                  }
                                />
                              </td>
                              <AmountCell className="text-emerald-700">
                                +{fmtDollars(item.amount)}
                              </AmountCell>
                            </tr>
                          ))}
                          {monthly.length > 0 ? (
                            <RecurringGroupSubtotal
                              kind="monthly"
                              label="Monthly Income Total"
                              total={monthlyTotal}
                              colSpan={4}
                            />
                          ) : null}
                          {occasional.map((item) => (
                            <tr
                              key={item.id}
                              tabIndex={0}
                              className={ROW_INTERACTIVE_CLASS}
                              onClick={() => openEditModal("income", item.id)}
                              onKeyDown={(e) => {
                                if (e.key === "Enter" || e.key === " ") {
                                  e.preventDefault()
                                  openEditModal("income", item.id)
                                }
                              }}
                            >
                              <td className="max-w-[14rem] truncate px-3 py-2 text-[12px] font-medium text-slate-800">
                                {item.name}
                              </td>
                              <td className="px-3 py-2">
                                <WhenRecurringCell
                                  day={item.day}
                                  months={item.months}
                                />
                              </td>
                              <td className="whitespace-nowrap px-3 py-2 text-[12px]">
                                <ApplyToBadge
                                  label={
                                    item.applyTo === "starting-funds"
                                      ? "Starting Funds"
                                      : "Direct Stash"
                                  }
                                  tone={
                                    item.applyTo === "starting-funds"
                                      ? "sky"
                                      : "emerald"
                                  }
                                />
                              </td>
                              <AmountCell className="text-emerald-700">
                                +{fmtDollars(item.amount)}
                              </AmountCell>
                            </tr>
                          ))}
                          {occasional.length > 0 ? (
                            <RecurringGroupSubtotal
                              kind="occasional"
                              label="Occasional Income Total"
                              total={occasionalAnnual}
                              colSpan={4}
                            />
                          ) : null}
                        </>
                      )
                    })()}
                  </PlanTable>
                </SectionCard>
              </div>
            </div>
          ) : null}

          <p
            className={cn(
              "pt-2 text-center text-xl font-semibold italic text-orange-700/90",
              myJourneyNav.className,
            )}
          >
            {activeTab === "recurring-budget"
              ? "Tune the engine. Let it hum."
              : "Because life isn\u2019t just bills."}
          </p>
        </div>
      </div>

      <Dialog
        open={infoKind !== null}
        onOpenChange={(open) => {
          if (!open) setInfoKind(null)
        }}
      >
        <DialogContent className="sm:max-w-[480px]">
          {infoKind ? (
            <>
              <DialogHeader>
                <DialogTitle>{BLUEPRINT_INFO[infoKind].title}</DialogTitle>
              </DialogHeader>
              <section className="rounded-lg border border-slate-200 bg-slate-50/40 p-4 sm:p-5">
                <p className="text-[13px] leading-relaxed text-slate-600">
                  {BLUEPRINT_INFO[infoKind].body}
                </p>
              </section>
            </>
          ) : null}
        </DialogContent>
      </Dialog>

      <Dialog
        open={formSession !== null}
        onOpenChange={(open) => {
          if (!open) closeForm()
        }}
      >
        <DialogContent className="sm:max-w-[540px]">
          {formSession && formKind ? (
            <>
              <DialogHeader>
                <DialogTitle>{formTitle}</DialogTitle>
              </DialogHeader>

              {confirmDelete ? (
                <section className="rounded-lg border border-rose-200 bg-rose-50/40 p-4 sm:p-5">
                  <p className="text-[14px] font-semibold text-slate-800">
                    Are you sure?
                  </p>
                  <p className="mt-2 text-[13px] leading-relaxed text-slate-600">
                    {isLifeKind
                      ? draftSourceIsMonth
                        ? `Deleting removes this item from your ${DEFAULT_BUDGET_YEAR} plan and from ${draftMonthName} on Captain's Chair.`
                        : `Deleting removes this item from your ${DEFAULT_BUDGET_YEAR} plan.`
                      : "Deleting this blueprint item will remove it from future months, but will not affect any past or closed months on your Timeline."}
                  </p>
                  <div className="mt-4 flex justify-end gap-1.5">
                    <button
                      type="button"
                      onClick={() => setConfirmDelete(false)}
                      className="cursor-pointer rounded-sm border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-slate-600 hover:bg-slate-50"
                    >
                      Cancel
                    </button>
                    <button
                      type="button"
                      onClick={handleConfirmDelete}
                      className="cursor-pointer rounded-sm bg-rose-600 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-white shadow-sm hover:bg-rose-700"
                    >
                      Confirm Delete
                    </button>
                  </div>
                </section>
              ) : (
                <>
                  <section className="rounded-lg border border-slate-200 bg-slate-50/40 p-4 sm:p-5">
                    <div className="flex flex-col gap-3.5">
                      <div className="grid grid-cols-[minmax(5rem,7rem)_1fr] items-center gap-4">
                        <label className="text-right text-[12px] font-medium text-slate-500">
                          Name
                        </label>
                        <input
                          value={draftName}
                          onChange={(e) => setDraftName(e.target.value)}
                          className="h-9 min-w-0 rounded-md border border-slate-200 bg-white px-3 text-[14px] font-medium text-slate-800 outline-none focus:border-[#0087D2] focus:ring-1 focus:ring-[#0087D2]"
                          placeholder="Name"
                        />
                      </div>

                      <div className="grid grid-cols-[minmax(5rem,7rem)_1fr] items-center gap-4">
                        <label className="text-right text-[12px] font-medium text-slate-500">
                          {isLifeKind && !(draftSourceIsMonth && draftMonthKind === "bill")
                            ? "Plan"
                            : "Amount"}
                        </label>
                        <input
                          value={draftAmount}
                          onChange={(e) =>
                            setDraftAmount(e.target.value.replace(/[^\d]/g, ""))
                          }
                          inputMode="numeric"
                          className={`h-9 min-w-0 rounded-md border border-slate-200 bg-white px-3 text-[15px] font-semibold tabular-nums text-slate-800 outline-none focus:border-[#0087D2] focus:ring-1 focus:ring-[#0087D2] ${amountInter.className}`}
                          placeholder="0"
                        />
                      </div>

                      {formKind === "bill" || formKind === "income" ? (
                        <div className="grid grid-cols-[minmax(5rem,7rem)_1fr] items-start gap-4">
                          <span className="pt-1.5 text-right text-[12px] font-medium text-slate-500">
                            When
                          </span>
                          <div className="min-w-0 space-y-2">
                            <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
                              <button
                                type="button"
                                onClick={() => setDraftEveryMonth(true)}
                                className={cn(
                                  "cursor-pointer rounded-md px-2.5 py-1.5 text-[12px] font-medium",
                                  draftEveryMonth
                                    ? "bg-[#0087D2] font-semibold text-white shadow-sm"
                                    : "text-slate-500 hover:text-slate-700",
                                )}
                              >
                                Every month
                              </button>
                              <button
                                type="button"
                                onClick={() => setDraftEveryMonth(false)}
                                className={cn(
                                  "cursor-pointer rounded-md px-2.5 py-1.5 text-[12px] font-medium",
                                  !draftEveryMonth
                                    ? "bg-[#0087D2] font-semibold text-white shadow-sm"
                                    : "text-slate-500 hover:text-slate-700",
                                )}
                              >
                                Occasional
                              </button>
                            </div>
                            <div className="grid grid-cols-2 gap-2">
                              <select
                                value={draftMonth}
                                onChange={(e) =>
                                  setDraftMonth(e.target.value as MonthLabel)
                                }
                                disabled={draftEveryMonth}
                                className="h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-[13px] text-slate-800 outline-none disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-400"
                              >
                                {MONTH_LABELS.map((m) => (
                                  <option key={m} value={m}>
                                    {monthLongNameFromLabel(m)}
                                  </option>
                                ))}
                              </select>
                              <input
                                value={draftDay}
                                onChange={(e) =>
                                  setDraftDay(
                                    e.target.value.replace(/[^\d]/g, "").slice(0, 2),
                                  )
                                }
                                inputMode="numeric"
                                className={`h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-[13px] tabular-nums text-slate-800 outline-none ${amountInter.className}`}
                                placeholder="Day"
                              />
                            </div>
                          </div>
                        </div>
                      ) : null}

                      {isLifeKind ? (
                        <div className="grid grid-cols-[minmax(5rem,7rem)_1fr] items-start gap-4">
                          <span className="pt-2 text-right text-[12px] font-medium text-slate-500">
                            Pay From
                          </span>
                          <div className="min-w-0 space-y-1.5">
                            <select
                              value={draftSource}
                              onChange={(e) => selectDraftSource(e.target.value)}
                              className="h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-[13px] text-slate-800 outline-none focus:border-[#0087D2] focus:ring-1 focus:ring-[#0087D2]"
                            >
                              <option value="stash">Stash</option>
                              <optgroup label="Savings">
                                {SAVINGS_POTS.map((pot) => (
                                  <option key={pot.id} value={`savings:${pot.id}`}>
                                    {pot.name}
                                  </option>
                                ))}
                              </optgroup>
                              <optgroup label="A month's budget">
                                {MONTH_LABELS.map((m, monthIndex) => {
                                  const value = `month:${monthIndex}`
                                  const closed =
                                    isClosedBudgetMonth(monthIndex) && originalSourceValue !== value
                                  return (
                                    <option
                                      key={m}
                                      value={value}
                                      disabled={closed}
                                      className={closed ? "text-slate-400" : undefined}
                                    >
                                      {monthLongNameFromLabel(m)}
                                      {closed ? " (closed)" : ""}
                                    </option>
                                  )
                                })}
                              </optgroup>
                            </select>
                            {draftSourceIsMonth ? (
                              <p className="text-[11.5px] leading-snug text-slate-500">
                                {draftMonthKind === "bill"
                                  ? `Shows up as a one-time Bill in ${draftMonthName} on Captain's Chair.`
                                  : `A Living Expense for ${draftMonthName} only on Captain's Chair. Closes with the month.`}
                              </p>
                            ) : null}
                          </div>
                        </div>
                      ) : null}

                      {isLifeKind && !(draftSourceIsMonth && draftMonthKind === "category") ? (
                        <div className="grid grid-cols-[minmax(5rem,7rem)_1fr] items-center gap-4">
                          <span className="text-right text-[12px] font-medium text-slate-500">
                            {draftSourceIsMonth ? "Due" : "Expected"}
                          </span>
                          <div className="grid min-w-0 grid-cols-2 gap-2">
                            <select
                              value={draftExpected}
                              onChange={(e) =>
                                setDraftExpected(e.target.value as "" | MonthLabel)
                              }
                              disabled={draftSourceIsMonth}
                              className="h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-[13px] text-slate-800 outline-none disabled:cursor-not-allowed disabled:bg-slate-50 disabled:text-slate-500"
                            >
                              <option value="">Anytime</option>
                              {MONTH_LABELS.map((m, monthIndex) => {
                                const closed =
                                  isClosedBudgetMonth(monthIndex) &&
                                  originalPlanned?.monthIndex !== monthIndex
                                return (
                                  <option
                                    key={m}
                                    value={m}
                                    disabled={closed}
                                    className={closed ? "text-slate-400" : undefined}
                                  >
                                    {monthLongNameFromLabel(m)}
                                  </option>
                                )
                              })}
                            </select>
                            <input
                              value={draftDay}
                              onChange={(e) =>
                                setDraftDay(
                                  e.target.value.replace(/[^\d]/g, "").slice(0, 2),
                                )
                              }
                              inputMode="numeric"
                              className={`h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-[13px] tabular-nums text-slate-800 outline-none ${amountInter.className}`}
                              placeholder="Day (optional)"
                            />
                          </div>
                        </div>
                      ) : null}

                      {formKind === "windfall" ? (
                        <div className="grid grid-cols-[minmax(5rem,7rem)_1fr] items-center gap-4">
                          <span className="text-right text-[12px] font-medium text-slate-500">
                            Date
                          </span>
                          <div className="grid min-w-0 grid-cols-2 gap-2">
                            <select
                              value={draftMonth}
                              onChange={(e) =>
                                setDraftMonth(e.target.value as MonthLabel)
                              }
                              className="h-9 w-full rounded-md border border-slate-200 bg-white px-2 text-[13px] text-slate-800 outline-none"
                            >
                              {MONTH_LABELS.map((m) => (
                                <option key={m} value={m}>
                                  {monthLongNameFromLabel(m)}
                                </option>
                              ))}
                            </select>
                            <input
                              value={draftDay}
                              onChange={(e) =>
                                setDraftDay(
                                  e.target.value.replace(/[^\d]/g, "").slice(0, 2),
                                )
                              }
                              inputMode="numeric"
                              className={`h-9 w-full rounded-md border border-slate-200 bg-white px-3 text-[13px] tabular-nums text-slate-800 outline-none ${amountInter.className}`}
                              placeholder="Day"
                            />
                          </div>
                        </div>
                      ) : null}

                      {formKind === "bill" ? (
                        <div className="grid grid-cols-[minmax(5rem,7rem)_1fr] items-center gap-4">
                          <span className="text-right text-[12px] font-medium text-slate-500">
                            Apply To
                          </span>
                          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
                            {(
                              [
                                ["timeline-bill", "Timeline Bill"],
                                ["direct-stash", "Direct Stash"],
                              ] as const
                            ).map(([value, label]) => (
                              <button
                                key={value}
                                type="button"
                                onClick={() => setDraftBillApplyTo(value)}
                                className={cn(
                                  "cursor-pointer rounded-md px-2.5 py-1.5 text-[12px] font-medium",
                                  draftBillApplyTo === value
                                    ? "bg-[#0087D2] font-semibold text-white shadow-sm"
                                    : "text-slate-500 hover:text-slate-700",
                                )}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        </div>
                      ) : null}

                      {formKind === "income" || formKind === "windfall" ? (
                        <div className="grid grid-cols-[minmax(5rem,7rem)_1fr] items-center gap-4">
                          <span className="text-right text-[12px] font-medium text-slate-500">
                            Apply To
                          </span>
                          <div className="inline-flex rounded-lg border border-slate-200 bg-white p-0.5">
                            {(
                              [
                                ["starting-funds", "Starting Funds"],
                                ["direct-stash", "Direct Stash"],
                              ] as const
                            ).map(([value, label]) => (
                              <button
                                key={value}
                                type="button"
                                onClick={() => setDraftIncomeApplyTo(value)}
                                className={cn(
                                  "cursor-pointer rounded-md px-2.5 py-1.5 text-[12px] font-medium",
                                  draftIncomeApplyTo === value
                                    ? "bg-[#0087D2] font-semibold text-white shadow-sm"
                                    : "text-slate-500 hover:text-slate-700",
                                )}
                              >
                                {label}
                              </button>
                            ))}
                          </div>
                        </div>
                      ) : null}
                    </div>
                  </section>

                  <div className="flex shrink-0 items-center justify-between gap-1.5 border-t border-slate-200 pt-3">
                    {formSession.mode === "edit" ? (
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => setConfirmDelete(true)}
                          className="cursor-pointer rounded-sm bg-rose-600 px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-white shadow-sm hover:bg-rose-700"
                        >
                          Delete
                        </button>
                        {originalPlanned && originalPlanned.source.kind !== "month" ? (
                          <button
                            type="button"
                            onClick={() => {
                              togglePlannedDone(originalPlanned)
                              closeForm()
                            }}
                            className="cursor-pointer rounded-sm border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-slate-600 hover:bg-slate-50"
                          >
                            {originalPlanned.done ? "Reopen" : "Mark Done"}
                          </button>
                        ) : null}
                      </div>
                    ) : (
                      <span />
                    )}
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={closeForm}
                        className="cursor-pointer rounded-sm border border-slate-200 bg-white px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-slate-600 hover:bg-slate-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        onClick={handleSaveForm}
                        disabled={
                          formSession.mode === "edit" ? !canSaveEdit : !canSaveAdd
                        }
                        className={cn(
                          "rounded-sm px-2 py-1 text-[10px] font-semibold uppercase tracking-wide shadow-sm",
                          (
                            formSession.mode === "edit"
                              ? canSaveEdit
                              : canSaveAdd
                          )
                            ? "cursor-pointer bg-[#0087D2] text-white hover:bg-[#006BB3]"
                            : "cursor-not-allowed bg-slate-200 text-slate-400 shadow-none",
                        )}
                      >
                        Save
                      </button>
                    </div>
                  </div>
                </>
              )}
            </>
          ) : null}
        </DialogContent>
      </Dialog>
    </div>
  )
}
