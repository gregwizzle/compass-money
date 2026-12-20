import { redirect } from "next/navigation"

type LegacyBillsAndIncomePageProps = {
  searchParams?: Promise<Record<string, string | string[] | undefined>>
}

/** Old route; keep a redirect so bookmarks still land on Roadmap. */
export default async function LegacyBillsAndIncomePage({
  searchParams,
}: LegacyBillsAndIncomePageProps) {
  const params = (await searchParams) ?? {}
  const monthParamRaw = params.month
  const monthParam = Array.isArray(monthParamRaw) ? monthParamRaw[0] : monthParamRaw
  if (typeof monthParam === "string" && monthParam.length > 0) {
    redirect(`/roadmap?month=${encodeURIComponent(monthParam)}`)
  }
  redirect("/roadmap")
}
