import { Chart } from './ui'
import type { Entry } from './types'
import {
  type Range,
  dayCount,
  offsetDays,
  offsetMonth,
  monthCount,
  spend,
  income,
  sum,
  group,
} from './analytics'
import { money } from './model'

export const charts = [
  'Andamento',
  'Composizione',
  'Categorie nel tempo',
  'Treemap',
  'Flussi',
  'Mappa giornaliera',
  'Variazioni',
  'Confronto annuale',
]
const color = ['#099884', '#e27663', '#7981d5', '#e2a443', '#bc6599', '#518cc6', '#69a565', '#da926e']
const tooltip = { renderMode: 'richText', valueFormatter: (x: number) => money(x * 100) }
const grid = { top: 20, left: 8, right: 12, bottom: 45, containLabel: true }
export function chartText() {
  const muted = getComputedStyle(document.documentElement).getPropertyValue('--muted').trim() || '#637482'
  const euros = new Intl.NumberFormat('it-IT', { maximumFractionDigits: 2 })
  const axisLabel = { color: muted, hideOverlap: true }
  const legend = { bottom: 0, type: 'scroll', textStyle: { color: muted } }
  const yAxis = {
    type: 'value',
    axisLabel: { ...axisLabel, formatter: (n: number) => euros.format(n) + ' €' },
    splitLine: { lineStyle: { color: '#8699a339' } },
  }
  return { legend, yAxis, axisLabel }
}
const round = (x: number) => Math.round(x) / 100
const label = (s: string) => s.split('-').reverse().join('/')
const short = (s: string) => (s.length > 22 ? s.slice(0, 21) + '…' : s)
const category = (e: Entry) => e.item.category.split(' / ')[0] || 'Altro'
const dataBy = (items: Entry[], key: (e: Entry) => string, measure: (e: Entry) => number = spend) =>
  Array.from(group(items, key), ([name, items]) => ({ name, value: round(sum(items, measure)) }))
    .filter((d) => d.value > 0)
    .sort((a, b) => b.value - a.value)

type Props = {
  items: Entry[]
  range: Range
  since?: string
  chart: string
  previous: Entry[]
  by: (e: Entry) => string
  open: (label: string, items: Entry[]) => void
}

export function ReportChart({ items, range, since, chart, previous, by, open }: Props) {
  const { legend, yAxis, axisLabel } = chartText()
  const n = dayCount(range)
  const daily = n <= 62
  const year = chart === 'Confronto annuale'
  const periods = (r: Range) =>
    Array.from({ length: daily ? dayCount(r) : monthCount(r.from, r.to) }, (_, i) =>
      daily ? offsetDays(r.from, i) : offsetMonth(r.from, i),
    )
  const dates = periods(range)
  const key = (e: Entry) => e.date.slice(0, daily ? 10 : 7)
  const buckets = group(items, key)
  const rows = dates.map((k) => buckets.get(k) ?? [])
  const xAxis = { type: 'category', axisLabel, data: dates.map(label) }
  const out = rows.map((r) => round(sum(r, spend)))
  const ranked = dataBy(items, by)
  const common = { grid, xAxis, yAxis, color, legend, tooltip: { ...tooltip, trigger: 'axis' } }
  const selectPeriod = ({ dataIndex: i }: { dataIndex: number }) => open(label(dates[i]), rows[i])
  const empty = <p className="muted">Nessuna spesa positiva per il grafico selezionato.</p>
  if (chart === 'Composizione') {
    return ranked.length ? (
      <Chart
        option={{
          color,
          tooltip,
          legend,
          series: [
            {
              type: 'pie',
              center: ['50%', '44%'],
              radius: ['45%', '72%'],
              label: { show: false },
              data: ranked,
            },
          ],
        }}
        onClick={({ name }: any) =>
          open(
            name,
            items.filter((e) => by(e) === name),
          )
        }
      />
    ) : (
      empty
    )
  }
  if (chart === 'Treemap') {
    const roots = Array.from(group(items, category), ([name, list]) => ({
      name,
      children: dataBy(list, (e) => e.item.category || 'Altro'),
    })).filter((c) => c.children.length)
    return roots.length ? (
      <Chart
        height={330}
        option={{
          color,
          tooltip,
          series: [
            {
              type: 'treemap',
              roam: false,
              nodeClick: false,
              breadcrumb: { show: false },
              upperLabel: { show: true },
              width: '98%',
              height: '97%',
              data: roots,
            },
          ],
        }}
        onClick={({ name, data }: any) =>
          open(
            name,
            items.filter((e) => (data.children ? category(e) : e.item.category || 'Altro') === name),
          )
        }
      />
    ) : (
      empty
    )
  }
  if (chart === 'Flussi') {
    const center = 'Disponibilità'
    const sources = dataBy(
      items,
      (e) => '＋ ' + category(e),
      (e) => Math.max(0, e.sum),
    )
    const sinks = dataBy(
      items,
      (e) => '− ' + category(e),
      (e) => Math.max(0, -e.sum),
    )
    const delta = round(sum(items, (e) => e.sum))
    if (delta > 0) sinks.push({ name: 'Risparmio', value: delta })
    if (delta < 0) sources.push({ name: 'Disavanzo', value: -delta })
    const links = [
      ...sources.map((d) => ({ source: d.name, target: center, value: d.value })),
      ...sinks.map((d) => ({ source: center, target: d.name, value: d.value })),
    ]
    return (
      <Chart
        height={Math.max(300, 24 * Math.max(sources.length, sinks.length))}
        option={{
          color,
          tooltip,
          series: [
            {
              type: 'sankey',
              draggable: false,
              layoutIterations: 0,
              nodeWidth: 10,
              nodeGap: 10,
              left: '2%',
              right: '2%',
              data: [
                ...sources,
                { name: center },
                ...sinks.map((d) => ({ ...d, label: { position: 'left' } })),
              ],
              links,
              label: { color: axisLabel.color, formatter: ({ name }: any) => short(name) },
              lineStyle: { color: 'gradient', opacity: 0.35 },
            },
          ],
        }}
        onClick={({ dataType, name }: any) => {
          if (dataType === 'node')
            open(
              name,
              items.filter((e) => name.slice(2) === category(e) || !['−', '＋'].includes(name[0])),
            )
        }}
      />
    )
  }
  if (chart === 'Mappa giornaliera') {
    if (n > 370) return <p className="muted">Seleziona al massimo un anno per consultare i singoli giorni.</p>
    const weekOffset = (new Date(range.from).getUTCDay() + 6) % 7
    const days = group(items, (e) => e.date)
    const points = Array.from({ length: n }, (_, i) => [
      Math.floor((i + weekOffset) / 7),
      (i + weekOffset) % 7,
      round(sum(days.get(offsetDays(range.from, i)) ?? [], spend)),
    ])
    return (
      <Chart
        option={{
          grid: { ...grid, bottom: 10 },
          xAxis: {
            type: 'category',
            axisLabel,
            data: Array.from({ length: points.at(-1)![0] + 1 }, (_, i) =>
              label(offsetDays(range.from, Math.max(0, i * 7 - weekOffset))).slice(0, 5),
            ),
          },
          yAxis: {
            type: 'category',
            axisLabel,
            inverse: true,
            data: ['Lun', 'Mar', 'Mer', 'Gio', 'Ven', 'Sab', 'Dom'],
          },
          tooltip: {
            renderMode: 'richText',
            formatter: ({ dataIndex: i }: any) =>
              label(offsetDays(range.from, i)) + ' · ' + money(points[i][2] * 100),
          },
          visualMap: {
            min: 0,
            max: Math.max(1, ...points.map((d) => d[2])),
            show: false,
            inRange: { color: ['#e8f4f1', '#58b8a4', '#006857'] },
          },
          series: [{ type: 'heatmap', data: points, itemStyle: { borderWidth: 1, borderColor: '#fff' } }],
        }}
        onClick={({ dataIndex: i }: any) => {
          const d = offsetDays(range.from, i)
          open(label(d), days.get(d) ?? [])
        }}
      />
    )
  }
  if (chart === 'Variazioni') {
    let s = 0
    const base = rows.map((r) => {
      const before = s
      s += sum(r, (e) => e.sum)
      return round(Math.min(s, before))
    })
    // Draw from signed endpoints so a negative cumulative balance can cross zero.
    const delta = rows.map((r) => round(sum(r, (e) => e.sum)))
    const blocks = delta.map((d, i) => [i, base[i], base[i] + Math.abs(d), d])
    return (
      <Chart
        option={{
          ...common,
          tooltip: {
            renderMode: 'richText',
            formatter: ({ dataIndex: i }: any) => label(dates[i]) + ' · ' + money(delta[i] * 100),
          },
          series: [
            {
              type: 'custom',
              name: 'Risparmio cumulato',
              data: blocks,
              encode: { x: 0, y: [1, 2] },
              renderItem: (_: unknown, api: any) => {
                const [x, y] = api.coord([api.value(0), api.value(2)])
                const width = api.size([1, 0])[0] * 0.78
                return {
                  type: 'rect',
                  shape: {
                    x: x - width / 2,
                    y,
                    width,
                    height: api.coord([api.value(0), api.value(1)])[1] - y,
                  },
                  style: { fill: color[api.value(3) >= 0 ? 0 : 1] },
                }
              },
            },
          ],
        }}
        onClick={selectPeriod}
      />
    )
  }
  if (chart === 'Categorie nel tempo') {
    const categories = dataBy(items, category)
    if (!categories.length) return empty
    return (
      <Chart
        option={{
          ...common,
          series: categories.map(({ name }) => ({
            name,
            type: 'bar',
            stack: 'total',
            data: rows.map((r) =>
              round(
                sum(
                  r.filter((e) => category(e) === name),
                  spend,
                ),
              ),
            ),
          })),
        }}
        onClick={selectPeriod}
      />
    )
  }
  const prevByDate = group(previous, key)
  const reference = dates.map((key) => {
    if (!daily) {
      const prior = offsetMonth(key, -12)
      return since && prior + '-01' < since ? null : prior
    }
    const previous = offsetMonth(key, -12) + key.slice(7)
    return previous.endsWith('-02-29') || (since && previous < since) ? null : previous
  })
  const prev = reference.map((k) => (k ? round(sum(prevByDate.get(k) ?? [], spend)) : null))
  const average = rows.map((_, i) => {
    const v = out.slice(Math.max(0, i - 2), i + 1)
    return +(sum(v, (x) => x) / v.length).toFixed(2)
  })
  return (
    <Chart
      option={{
        ...common,
        series: year
          ? [
              { type: 'bar', name: 'Spesa', data: out },
              { type: 'bar', name: 'Un anno prima', data: prev },
            ]
          : [
              { type: 'bar', name: 'Entrate', data: rows.map((r) => round(sum(r, income))) },
              { type: 'bar', name: 'Spese', data: out },
              {
                type: 'line',
                name: daily ? 'Media su 3 giorni' : 'Media su 3 mesi',
                data: average,
                showSymbol: average.length === 1,
              },
            ],
      }}
      onClick={({ dataIndex: i, seriesIndex: s }: any) => {
        if (year && s === 1) {
          const d = reference[i]
          if (d) open(label(d), prevByDate.get(d) ?? [])
        } else selectPeriod({ dataIndex: i })
      }}
    />
  )
}
