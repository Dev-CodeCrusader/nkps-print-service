const PAL = ['var(--brand)', 'var(--accent)', '#3b82f6', '#a855f7', '#14b8a6', '#ef4444', '#eab308', '#64748b']
export const palette = (i) => PAL[i % PAL.length]

export function Kpi({ label, value, sub, now, prev, goodUp = true }) {
  let d = null
  if (prev !== undefined && now !== undefined) {
    if (prev === 0 && now === 0) d = null
    else if (prev === 0) d = { t: 'new', good: true }
    else { const p = Math.round(((now - prev) / prev) * 100); d = { t: `${p > 0 ? '▲' : p < 0 ? '▼' : '='} ${Math.abs(p)}%`, good: p === 0 ? null : (p > 0) === goodUp } }
  }
  return (
    <div className="kpi"><div className="muted">{label}</div><div className="kv">{value}</div>
      <div className="muted">{d && <b style={{ color: d.good === null ? 'inherit' : d.good ? '#16a34a' : '#dc2626' }}>{d.t} </b>}{sub}</div></div>
  )
}

export function Bars({ data, labelOf = (k) => k, colorOf, unit = '' }) {
  const max = Math.max(1, ...data.map((x) => x.n ?? x.jobs ?? 0))
  if (!data.length) return <div className="muted">No data</div>
  return (
    <div>{data.map((x, i) => {
      const v = x.n ?? x.jobs ?? 0
      return (
        <div key={i} className="bar-row"><div className="bl">{labelOf(x.k)}</div>
          <div className="bt"><i style={{ width: `${(v / max) * 100}%`, background: colorOf ? colorOf(x.k) : palette(i) }} /></div><div className="bv">{v}{unit}</div></div>)
    })}</div>
  )
}

export function Columns({ data, label = (x) => x.k, height = 110, color = 'var(--brand)' }) {
  const max = Math.max(1, ...data.map((x) => x.n))
  return (
    <div className="cols" style={{ height }}>{data.map((x, i) => (
      <div key={i} title={`${label(x)}: ${x.n}`}><i style={{ height: `${(x.n / max) * 100}%`, background: color }} /><small>{label(x)}</small></div>))}</div>
  )
}

export function Lines({ points }) {
  const W = 600, H = 170, P = 26
  const max = Math.max(1, ...points.map((p) => p.jobs))
  const x = (i) => P + (points.length < 2 ? (W - 2 * P) / 2 : (i * (W - 2 * P)) / (points.length - 1))
  const y = (v) => H - P - (v / max) * (H - 2 * P)
  const line = (k) => points.map((p, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)},${y(p[k]).toFixed(1)}`).join(' ')
  const area = points.length ? `${line('completed')} L${x(points.length - 1)},${H - P} L${x(0)},${H - P} Z` : ''
  const ticks = [0, Math.floor((points.length - 1) / 2), points.length - 1].filter((v, i, a) => v >= 0 && a.indexOf(v) === i)
  return (
    <svg viewBox={`0 0 ${W} ${H}`} style={{ width: '100%', height: 'auto' }}>
      {[0, 0.5, 1].map((g) => <g key={g}><line x1={P} x2={W - P} y1={y(max * g)} y2={y(max * g)} stroke="var(--line)" /><text x={4} y={y(max * g) + 4} fontSize="10" fill="var(--mute)">{Math.round(max * g)}</text></g>)}
      {area && <path d={area} fill="var(--accent)" opacity=".18" />}
      <path d={line('jobs')} fill="none" stroke="var(--brand)" strokeWidth="2.5" strokeLinejoin="round" />
      <path d={line('completed')} fill="none" stroke="var(--accent)" strokeWidth="2" strokeLinejoin="round" />
      {ticks.map((i) => <text key={i} x={x(i)} y={H - 6} fontSize="10" fill="var(--mute)" textAnchor="middle">{points[i]?.d.slice(5)}</text>)}
    </svg>
  )
}

export function Donut({ data, labelOf = (k) => k, colorOf }) {
  const total = data.reduce((a, b) => a + b.n, 0)
  let acc = 0
  const R = 40, C = 2 * Math.PI * R
  return (
    <div className="flex" style={{ flexWrap: 'nowrap', alignItems: 'center' }}>
      <svg viewBox="0 0 100 100" style={{ width: 110, flex: 'none' }}>
        <circle cx="50" cy="50" r={R} fill="none" stroke="var(--line)" strokeWidth="14" />
        {total > 0 && data.map((x, i) => {
          const len = (x.n / total) * C, el = <circle key={i} cx="50" cy="50" r={R} fill="none" stroke={colorOf ? colorOf(x.k) : palette(i)} strokeWidth="14"
            strokeDasharray={`${len} ${C - len}`} strokeDashoffset={-acc} transform="rotate(-90 50 50)" />
          acc += len; return el
        })}
        <text x="50" y="55" textAnchor="middle" fontSize="16" fontWeight="700" fill="var(--ink)">{total}</text>
      </svg>
      <div style={{ fontSize: 13, minWidth: 0 }}>{data.map((x, i) => (
        <div key={i}><i className="sw" style={{ background: colorOf ? colorOf(x.k) : palette(i) }} />{labelOf(x.k)} <b>{x.n}</b> <span className="muted">({total ? Math.round((x.n / total) * 100) : 0}%)</span></div>))}</div>
    </div>
  )
}

const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat']
export const dayName = (i) => DAYS[i]
export function Heat({ cells }) {
  const max = Math.max(1, ...cells.map((c) => c.n)), at = {}
  cells.forEach((c) => { at[`${c.w}-${c.h}`] = c.n })
  return (
    <div style={{ overflowX: 'auto' }}>
      <div className="heat">
        {DAYS.map((d, w) => (
          <div key={w} className="hrow"><span>{d}</span>{Array.from({ length: 24 }).map((_, h) => {
            const n = at[`${w}-${h}`] || 0
            return <i key={h} title={`${d} ${h}:00 · ${n} jobs`} style={{ background: n ? 'var(--brand)' : 'var(--tint)', opacity: n ? 0.25 + 0.75 * (n / max) : 1 }} />
          })}</div>))}
        <div className="hrow"><span /><div className="hl">{Array.from({ length: 24 }).map((_, h) => <small key={h}>{h % 3 === 0 ? h : ''}</small>)}</div></div>
      </div>
    </div>
  )
}
