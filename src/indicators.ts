import {
  dayCount,
  offsetMonth,
  periodRange,
  income,
  spend,
  sum,
  splitEntries,
  group,
  wealthAt,
} from './analytics.js'
import { cashMoves } from './invest.js'
import { records, forecast } from './model.js'
import type { Data, Entry } from './types.js'
export function indicators(data: Data, to: string) {
  const month = to.slice(0, 7)
  const all = records(data, '1900-01-01', to).filter((e) => e.item.status !== 'planned')
  const items = splitEntries(all)
  const since = data.accounts.map((a) => a.start).sort()[0]
  function totals(lines: Entry[]) {
    const earned = sum(lines, income),
      spent = sum(lines, spend)
    return {
      earned,
      spent,
      rate: earned > 0 ? (earned - spent) / earned : undefined,
      fixed: sum(
        lines.filter((e) => e.item.cost === 'fixed'),
        spend,
      ),
    }
  }
  const series = Array.from({ length: 24 }, (_, i) => {
    const key = offsetMonth(month, i - 23)
    const date = i === 23 ? to : periodRange(key).to
    const row = forecast(data, key, '', true).rows[Number(date.slice(-2)) - 1]
    const net = wealthAt(data.assets, row, all, data.invest).net
    return { key, date, net, ...totals(items.filter((e) => e.date.startsWith(key))) }
  })
  const from = series[12].key + '-01'
  const recent = items.filter((e) => e.date >= from)
  const past = items.filter(
    (e) =>
      e.date >= series[0].key + '-01' &&
      e.date <=
        series[11].key + '-' + String(Math.min(+to.slice(-2), +series[11].date.slice(-2))).padStart(2, '0'),
  )
  const sources = Array.from(
    group(
      recent.filter((e) => income(e) > 0),
      (e) => e.item.merchant || e.item.name,
    ),
    ([name, lines]) => ({ name, value: sum(lines, income) }),
  ).sort((a, b) => b.value - a.value)
  const weekdays = Array.from({ length: 7 }, (_, i) =>
    sum(
      recent.filter((e) => (new Date(e.date).getUTCDay() + 6) % 7 === i),
      spend,
    ),
  )
  const byCost = ['fixed', 'variable', 'optional', ''].map((key) =>
    sum(
      recent.filter((e) => (e.item.cost ?? '') === key),
      spend,
    ),
  )
  const yearly = totals(recent)
  const principal = data.invest
    ? cashMoves(data.invest).filter(
        (m) => m.kind === 'adjustment' && m.status === 'confirmed' && m.start >= from && m.start <= to,
      )
    : []
  const purchases = -sum(principal, (m) => Math.min(0, m.value)),
    sales = sum(principal, (m) => Math.max(0, m.value))
  const split = Array.from(
    group(recent, (e) => e.item.category.split(' / ')[0]),
    ([name, lines]) => ({ name, value: sum(lines, spend) }),
  ).filter((s) => s.value !== 0)
  const available = yearly.earned + sales - yearly.spent - purchases
  const observed = since && since > from ? since : from
  const averages = [3, 6, 12].map((n) => {
    const window = series.slice(-1 - n, -1)
    return since && since <= window[0].key + '-01' ? Math.round(sum(window, (p) => p.spent) / n) : undefined
  })
  // Compare the average charge, not the number of bills, for matching named fixed expenses.
  const basket = (lines: Entry[]) =>
    group(
      lines.filter((e) => e.item.cost === 'fixed' && e.sum < 0),
      (e) => JSON.stringify([e.item.category, e.item.merchant, e.item.name]),
    )
  const previous = basket(past)
  let oldCost = 0,
    newCost = 0
  const matched: string[] = []
  for (const [key, lines] of basket(recent)) {
    const before = previous.get(key)
    if (!before || before.length < 2 || lines.length < 2) continue
    oldCost += sum(before, spend)
    newCost += (sum(lines, spend) * before.length) / lines.length
    matched.push(lines[0].item.name)
  }
  return {
    purchases,
    sales,
    split,
    available,
    from,
    observed,
    to,
    series,
    yearly,
    prior: totals(past),
    comparable: !!since && since <= series[0].key + '-01',
    averages,
    weekdays,
    sources,
    byCost,
    matched,
    personal: oldCost ? newCost / oldCost - 1 : undefined,
    perDay: observed <= to ? Math.round(yearly.spent / dayCount({ from: observed, to })) : 0,
  }
}
