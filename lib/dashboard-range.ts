export type DashboardRange = {
  from: string
  to: string
  prevFrom: string
  prevTo: string
  days: number
  compare: boolean
}

const DAY = 86_400_000
const MAX_DAYS = 366
const isoDate = /^\d{4}-\d{2}-\d{2}$/

function parseDay(value: unknown) {
  if (typeof value !== "string" || !isoDate.test(value)) return null
  const time = Date.parse(`${value}T00:00:00Z`)
  return Number.isNaN(time) ? null : time
}

function toIso(time: number) {
  return new Date(time).toISOString().slice(0, 10)
}

export function parseRange(
  params: Record<string, string | string[] | undefined>
): DashboardRange {
  const today = parseDay(toIso(Date.now()))!
  let to = parseDay(params.to) ?? today
  let from = parseDay(params.from) ?? to - 29 * DAY
  if (from > to) [from, to] = [to, from]
  if ((to - from) / DAY + 1 > MAX_DAYS) from = to - (MAX_DAYS - 1) * DAY
  const days = (to - from) / DAY + 1
  const prevTo = from - DAY
  const prevFrom = prevTo - (days - 1) * DAY
  return {
    from: toIso(from),
    to: toIso(to),
    prevFrom: toIso(prevFrom),
    prevTo: toIso(prevTo),
    days,
    compare: params.compare !== "0",
  }
}

export function rangeQuery(range: DashboardRange) {
  return `?from=${range.from}&to=${range.to}&compare=${range.compare ? 1 : 0}`
}
