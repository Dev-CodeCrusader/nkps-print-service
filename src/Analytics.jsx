import { useEffect, useMemo, useState } from 'react'
import { supabase } from './supabase.js'
import { Kpi, Bars, Columns, Lines, Donut, Heat, dayName } from './charts.jsx'
import { MODES, STATUS, STATUS_COLOR, TYPES, fmtDur } from './labels.js'
import { fmtBytes } from './preview.js'

const iso = (d) => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}` }
const addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x }
function presetRange(p) {
  const t = new Date(), today = iso(t)
  if (p === 'today') return [today, today]
  if (p === '7d') return [iso(addDays(t, -6)), today]
  if (p === '30d') return [iso(addDays(t, -29)), today]
  if (p === '90d') return [iso(addDays(t, -89)), today]
  if (p === 'month') return [iso(new Date(t.getFullYear(), t.getMonth(), 1)), today]
  if (p === 'lastmonth') return [iso(new Date(t.getFullYear(), t.getMonth() - 1, 1)), iso(new Date(t.getFullYear(), t.getMonth(), 0))]
  if (p === 'year') return [iso(new Date(t.getFullYear(), 0, 1)), today]
  return [today, today]
}
const PRESETS = [['today', 'Today'], ['7d', '7 days'], ['30d', '30 days'], ['90d', '90 days'], ['month', 'This month'], ['lastmonth', 'Last month'], ['year', 'This year'], ['custom', 'Custom']]
const pct = (a, b) => (b ? `${Math.round((a / b) * 100)}%` : '–')

export default function Analytics() {
  const [preset, setPreset] = useState('30d')
  const [[from, to], setRange] = useState(presetRange('30d'))
  const [printer, setPrinter] = useState('')
  const [user, setUser] = useState('')
  const [printers, setPrinters] = useState([])
  const [users, setUsers] = useState([])
  const [d, setD] = useState(null)
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')

  useEffect(() => {
    supabase.from('printers').select('id,name').order('name').then(({ data }) => setPrinters(data || []))
    supabase.from('profiles').select('id,full_name,email').order('full_name').then(({ data }) => setUsers(data || []))
  }, [])
  useEffect(() => {
    let dead = false
    setBusy(true); setErr('')
    supabase.rpc('admin_analytics', {
      p_from: new Date(`${from}T00:00:00`).toISOString(), p_to: new Date(`${iso(addDays(new Date(`${to}T00:00:00`), 1))}T00:00:00`).toISOString(),
      p_printer: printer || null, p_user: user || null,
    }).then(({ data, error }) => { if (dead) return; setBusy(false); if (error) setErr(error.message); else setD(data) })
    return () => { dead = true }
  }, [from, to, printer, user])

  const pick = (p) => { setPreset(p); if (p !== 'custom') setRange(presetRange(p)) }
  const t = d?.totals, pv = d?.prev
  const insights = useMemo(() => {
    if (!d || !t.jobs) return []
    const out = [], hr = [...d.by_hour].sort((a, b) => b.n - a.n)[0], wd = [...d.by_weekday].sort((a, b) => b.n - a.n)[0]
    const bestDay = [...d.by_day].sort((a, b) => b.jobs - a.jobs)[0]
    if (hr?.n) out.push(`Busiest hour is ${hr.k}:00–${hr.k + 1}:00 and busiest weekday is ${dayName(wd.k)}.`)
    if (bestDay?.jobs) out.push(`Highest single day: ${bestDay.d} with ${bestDay.jobs} print orders.`)
    if (d.top_users[0]) out.push(`${d.top_users[0].k} sent the most print orders (${d.top_users[0].jobs}).`)
    if (t.completed + t.failed) out.push(`Success rate is ${pct(t.completed, t.completed + t.failed)}; ${t.failed} job${t.failed === 1 ? '' : 's'} failed${d.top_errors[0] ? `, most often: ${d.top_errors[0].k}` : ''}.`)
    if (t.cancelled) out.push(`${t.cancelled} order${t.cancelled === 1 ? ' was' : 's were'} cancelled (${pct(t.cancelled, t.jobs)} of all orders).`)
    const col = d.by_color.find((x) => x.k === 'Colour')?.n || 0
    if (col) out.push(`Colour printing was used on ${pct(col, t.jobs)} of orders; double-sided on ${pct(d.by_sides.find((x) => x.k === 'Double-sided')?.n || 0, t.jobs)}.`)
    return out
  }, [d, t])

  function exportCsv() {
    const rows = [['Section', 'Name', 'Value', 'Extra']]
    const add = (s, arr, f = (x) => [x.k, x.n ?? x.jobs, '']) => arr.forEach((x) => rows.push([s, ...f(x)]))
    rows.push(['Summary', 'Period', `${from} to ${to}`, ''])
    Object.entries(t).forEach(([k, v]) => rows.push(['Totals', k, v, '']))
    add('Per day', d.by_day, (x) => [x.d, x.jobs, `completed ${x.completed}, sheets ${x.sheets}`])
    add('Per hour', d.by_hour, (x) => [`${x.k}:00`, x.n, '']); add('Per weekday', d.by_weekday, (x) => [dayName(x.k), x.n, ''])
    add('Mode', d.by_mode, (x) => [MODES[x.k] || x.k, x.n, '']); add('Status', d.by_status, (x) => [STATUS[x.k] || x.k, x.n, ''])
    add('Type', d.by_type, (x) => [TYPES[x.k] || x.k, x.n, '']); add('Colour', d.by_color); add('Sides', d.by_sides); add('Paper', d.by_paper); add('File types', d.file_types)
    add('Printers', d.by_printer, (x) => [x.k, x.jobs, `completed ${x.completed}, sheets ${x.sheets}`])
    add('Top users', d.top_users, (x) => [x.k, x.jobs, `sheets ${x.sheets}`]); add('Top approvers', d.top_approvers); add('Failure reasons', d.top_errors)
    const csv = '\ufeff' + rows.map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n')
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = `print-analytics-${from}-to-${to}.csv`; a.click()
  }

  return (
    <>
      <div className="card">
        <div className="chips">{PRESETS.map(([k, l]) => <button key={k} className={`chip ${preset === k ? 'on' : ''}`} style={{ minWidth: 0, padding: '8px 12px' }} onClick={() => pick(k)}>{l}</button>)}</div>
        <div className="fgrid">
          <div><label>From</label><input type="date" value={from} max={to} onChange={(e) => { setPreset('custom'); setRange([e.target.value, to]) }} /></div>
          <div><label>To</label><input type="date" value={to} min={from} onChange={(e) => { setPreset('custom'); setRange([from, e.target.value]) }} /></div>
          <div><label>Printer</label><select value={printer} onChange={(e) => setPrinter(e.target.value)}><option value="">All printers</option>{printers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
          <div><label>User</label><select value={user} onChange={(e) => setUser(e.target.value)}><option value="">All users</option>{users.map((u) => <option key={u.id} value={u.id}>{u.full_name || u.email}</option>)}</select></div>
        </div>
        <div className="flex sp" style={{ marginTop: 10 }}><span className="muted">{busy ? 'Loading…' : d ? `${t.jobs} print orders in this period, compared with the previous ${d.by_day.length} day${d.by_day.length > 1 ? 's' : ''}` : ''}</span>
          {d && <button className="sec" onClick={exportCsv}>Download report (CSV)</button>}</div>
        {err && <div className="err">{err}</div>}
      </div>

      {d && <>
        <div className="kgrid">
          <Kpi label="Print orders" value={t.jobs} now={t.jobs} prev={pv.jobs} sub="vs previous period" />
          <Kpi label="Completed" value={t.completed} now={t.completed} prev={pv.completed} sub={pct(t.completed, t.jobs) + ' of orders'} />
          <Kpi label="Success rate" value={pct(t.completed, t.completed + t.failed)} sub={`${t.failed} failed`} />
          <Kpi label="Paper sheets used" value={t.sheets} now={t.sheets} prev={pv.sheets} sub={`${t.pages} document pages`} goodUp={false} />
          <Kpi label="Active users" value={t.users} now={t.users} prev={pv.users} sub={`${d.avg_copies} copies per order`} />
          <Kpi label="Cancelled / rejected" value={`${t.cancelled} / ${t.rejected}`} sub={`${t.pending} still in progress`} />
          <Kpi label="Time to start printing" value={fmtDur(d.timing.avg_start_s)} sub="from sending, on average" />
          <Kpi label="Printing time" value={fmtDur(d.timing.avg_print_s)} sub="average per order" />
          <Kpi label="Approval time" value={fmtDur(d.timing.avg_approval_s)} sub={`${d.approvals.approved} approved · ${d.approvals.rejected} rejected`} />
        </div>

        {!!insights.length && <div className="card"><b>Insights</b>{insights.map((x, i) => <div key={i} className="muted" style={{ marginTop: 4 }}>• {x}</div>)}</div>}

        <div className="card"><b>Print orders per day</b>
          <div className="muted"><i className="sw" style={{ background: 'var(--brand)' }} />All orders <i className="sw" style={{ background: 'var(--accent)', marginLeft: 10 }} />Completed</div>
          <Lines points={d.by_day} /></div>
        <div className="card"><b>Paper sheets used per day</b><Columns data={d.by_day.map((x) => ({ k: x.d.slice(8), n: x.sheets }))} label={(x) => x.k} color="var(--accent)" /></div>

        <div className="ggrid">
          <div className="card"><b>By status</b><Donut data={d.by_status} labelOf={(k) => STATUS[k] || k} colorOf={(k) => STATUS_COLOR[k] || '#64748b'} /></div>
          <div className="card"><b>By print mode</b><Donut data={d.by_mode} labelOf={(k) => MODES[k] || k} /></div>
          <div className="card"><b>By print type</b><Donut data={d.by_type} labelOf={(k) => TYPES[k] || k} /></div>
          <div className="card"><b>Colour vs black & white</b><Donut data={d.by_color} /></div>
          <div className="card"><b>Single vs double-sided</b><Donut data={d.by_sides} /></div>
          <div className="card"><b>Paper sizes</b><Bars data={d.by_paper} /></div>
          <div className="card"><b>File types</b><Bars data={d.file_types} /></div>
          <div className="card"><b>Storage</b>
            <div className="muted" style={{ margin: '6px 0' }}>Files sent: {fmtBytes(d.storage.sent)}</div>
            <div className="muted">Saved history copies: {d.storage.archived} ({fmtBytes(d.storage.stored)})</div>
            {d.storage.sent_archived > d.storage.stored && <div className="muted">Space saved by compression: <b>{fmtBytes(d.storage.sent_archived - d.storage.stored)}</b> ({pct(d.storage.sent_archived - d.storage.stored, d.storage.sent_archived)})</div>}
            <div className="muted" style={{ marginTop: 6 }}>Free plan limit: 1 GB of files</div></div>
        </div>

        <h3>Activity patterns</h3>
        <div className="ggrid">
          <div className="card"><b>By weekday</b><Columns data={d.by_weekday} label={(x) => dayName(x.k)} /></div>
          <div className="card"><b>By hour of day</b><Columns data={d.by_hour} label={(x) => (x.k % 3 === 0 ? x.k : '')} /></div>
        </div>
        <div className="card" style={{ marginTop: 12 }}><b>Busy times (weekday × hour)</b><Heat cells={d.heat} /></div>

        <h3>Printers, people and problems</h3>
        <div className="card"><b>Printers</b>
          <table className="t"><thead><tr><th>Printer</th><th>Orders</th><th>Completed</th><th>Success</th><th>Sheets</th></tr></thead>
            <tbody>{d.by_printer.map((p) => <tr key={p.k}><td>{p.k}</td><td>{p.jobs}</td><td>{p.completed}</td><td>{pct(p.completed, p.jobs)}</td><td>{p.sheets}</td></tr>)}</tbody></table></div>
        <div className="ggrid">
          <div className="card"><b>Top users (orders)</b><Bars data={d.top_users.map((u) => ({ k: u.k, n: u.jobs }))} /></div>
          <div className="card"><b>Top users (paper sheets)</b><Bars data={[...d.top_users].sort((a, b) => b.sheets - a.sheets).map((u) => ({ k: u.k, n: u.sheets }))} /></div>
          <div className="card"><b>Approvals (Normal mode)</b>
            <Donut data={[{ k: 'Approved', n: d.approvals.approved }, { k: 'Rejected', n: d.approvals.rejected }, { k: 'Waiting', n: d.approvals.waiting }].filter((x) => x.n)} colorOf={(k) => ({ Approved: '#16a34a', Rejected: '#dc2626', Waiting: '#eab308' })[k]} />
            {!!d.top_approvers.length && <><div className="muted" style={{ marginTop: 8 }}>Who approved most</div><Bars data={d.top_approvers} /></>}</div>
          <div className="card"><b>Top failure reasons</b>{d.top_errors.length ? d.top_errors.map((e, i) => <div key={i} className="muted" style={{ marginTop: 6 }}><b>{e.n}×</b> {e.k}</div>) : <div className="muted">No failures in this period.</div>}</div>
        </div>
      </>}
    </>
  )
}
