import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase.js'
import Thumb from './Thumb.jsx'
import { describeSettings } from './ui.jsx'
import { fmtBytes } from './preview.js'
import { MODES, STATUS, TYPES, fmtDate } from './labels.js'

const EMPTY = { q: '', status: [], mode: '', type: '', printer: '', user: '', color: '', sides: '', from: '', to: '', sort: 'new', size: 25, page: 0 }
const SELECT = '*, printers(name), profiles!print_jobs_user_id_fkey(full_name,email), reviewer:profiles!print_jobs_reviewed_by_fkey(full_name,email)'
const dayStart = (s) => new Date(`${s}T00:00:00`)
const addDay = (s) => { const d = dayStart(s); d.setDate(d.getDate() + 1); return d }

function build(f, select, opts) {
  let q = supabase.from('print_jobs').select(select, opts)
  if (f.status.length) q = q.in('status', f.status)
  if (f.mode) q = q.eq('mode', f.mode)
  if (f.printer) q = q.eq('printer_id', f.printer)
  if (f.user) q = q.eq('user_id', f.user)
  if (f.type === 'document') q = q.is('settings->layout->>type', null)
  else if (f.type) q = q.eq('settings->layout->>type', f.type)
  if (f.color === 'color') q = q.eq('settings->>color', 'color')
  else if (f.color === 'bw') q = q.neq('settings->>color', 'color')
  if (f.sides === 'double') q = q.in('settings->>duplex', ['long-edge', 'short-edge'])
  else if (f.sides === 'single') q = q.eq('settings->>duplex', 'one-sided')
  if (f.from) q = q.gte('created_at', dayStart(f.from).toISOString())
  if (f.to) q = q.lt('created_at', addDay(f.to).toISOString())
  const text = f.q.replace(/[,()%*]/g, ' ').trim()
  if (text) q = q.or(`file_name.ilike.%${text}%,notes.ilike.%${text}%`)
  return q.order('created_at', { ascending: f.sort === 'old' })
}

export default function AdminHistory() {
  const [f, setF] = useState(EMPTY)
  const [rows, setRows] = useState([])
  const [count, setCount] = useState(0)
  const [printers, setPrinters] = useState([])
  const [users, setUsers] = useState([])
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  const [open, setOpen] = useState(null)
  const [log, setLog] = useState([])

  useEffect(() => {
    supabase.from('printers').select('id,name').order('name').then(({ data }) => setPrinters(data || []))
    supabase.from('profiles').select('id,full_name,email').order('full_name').then(({ data }) => setUsers(data || []))
  }, [])
  const load = useCallback(async () => {
    setBusy(true); setErr('')
    const { data, error, count: c } = await build(f, SELECT, { count: 'exact' }).range(f.page * f.size, f.page * f.size + f.size - 1)
    setBusy(false)
    if (error) return setErr(error.message)
    setRows(data || []); setCount(c || 0)
  }, [f])
  useEffect(() => { const t = setTimeout(load, f.q ? 300 : 0); return () => clearTimeout(t) }, [load]) // eslint-disable-line

  const set = (k) => (e) => setF({ ...f, [k]: e.target.value, page: 0 })
  const toggle = (s) => setF({ ...f, status: f.status.includes(s) ? f.status.filter((x) => x !== s) : [...f.status, s], page: 0 })
  const range = (days) => { const t = new Date(), a = new Date(); a.setDate(a.getDate() - days + 1); const iso = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; setF({ ...f, from: days ? iso(a) : '', to: days ? iso(t) : '', page: 0 }) }
  const active = JSON.stringify({ ...f, page: 0, size: 0, sort: 0 }) !== JSON.stringify({ ...EMPTY, page: 0, size: 0, sort: 0 })

  async function timeline(j) {
    if (open === j.id) return setOpen(null)
    setOpen(j.id); setLog([])
    const { data } = await supabase.from('job_status_log').select('status,created_at,note').eq('job_id', j.id).order('created_at')
    setLog(data || [])
  }
  async function openFile(j) {
    const { data, error } = await supabase.storage.from('print-files').createSignedUrl(j.archive_path || j.file_path, 120)
    if (error) return setErr('This file is no longer stored.')
    window.open(data.signedUrl, '_blank')
  }
  async function exportCsv() {
    setBusy(true)
    const all = []
    for (let p = 0; p < 10; p++) {
      const { data, error } = await build(f, SELECT).range(p * 1000, p * 1000 + 999)
      if (error) { setErr(error.message); break }
      all.push(...data); if (data.length < 1000) break
    }
    setBusy(false)
    const head = ['Created', 'User', 'Email', 'Printer', 'Mode', 'Type', 'File', 'Status', 'Copies', 'Pages', 'Printed sides', 'Colour', 'Sides', 'Paper', 'Reviewed by', 'Reviewed at', 'Started', 'Completed', 'Sent size', 'Stored size', 'Error', 'Note']
    const rows = all.map((j) => [fmtDate(j.created_at), j.profiles?.full_name, j.profiles?.email, j.printers?.name, MODES[j.mode], TYPES[j.settings?.layout?.type || 'document'], j.file_name,
      STATUS[j.status], j.settings?.copies, j.page_count, j.sheet_count, j.settings?.color === 'color' ? 'Colour' : 'B&W', j.settings?.duplex, j.settings?.paper,
      j.reviewer?.full_name || j.reviewer?.email, fmtDate(j.reviewed_at), fmtDate(j.started_at), fmtDate(j.completed_at), j.file_size, j.archive_size, j.error, j.review_note || j.notes])
    const csv = '\ufeff' + [head, ...rows].map((r) => r.map((c) => `"${String(c ?? '').replace(/"/g, '""')}"`).join(',')).join('\n')
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv' })); a.download = `print-history-${new Date().toISOString().slice(0, 10)}.csv`; a.click()
  }

  const pages = Math.max(1, Math.ceil(count / f.size))
  return (
    <>
      <div className="card">
        <div className="fgrid">
          <div><label>Search file name or note</label><input value={f.q} onChange={set('q')} placeholder="e.g. invoice" /></div>
          <div><label>User</label><select value={f.user} onChange={set('user')}><option value="">All users</option>{users.map((u) => <option key={u.id} value={u.id}>{u.full_name || u.email}</option>)}</select></div>
          <div><label>Printer</label><select value={f.printer} onChange={set('printer')}><option value="">All printers</option>{printers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
          <div><label>Print mode</label><select value={f.mode} onChange={set('mode')}><option value="">All modes</option>{Object.entries(MODES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div><label>Print type</label><select value={f.type} onChange={set('type')}><option value="">All types</option>{Object.entries(TYPES).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div><label>Colour</label><select value={f.color} onChange={set('color')}><option value="">Any</option><option value="color">Colour</option><option value="bw">Black & white</option></select></div>
          <div><label>Sides</label><select value={f.sides} onChange={set('sides')}><option value="">Any</option><option value="single">Single-sided</option><option value="double">Double-sided</option></select></div>
          <div><label>From date</label><input type="date" value={f.from} onChange={set('from')} /></div>
          <div><label>To date</label><input type="date" value={f.to} onChange={set('to')} /></div>
          <div><label>Sort</label><select value={f.sort} onChange={set('sort')}><option value="new">Newest first</option><option value="old">Oldest first</option></select></div>
        </div>
        <label>Status</label>
        <div>{Object.entries(STATUS).map(([k, v]) => <label key={k} className="chk"><input type="checkbox" checked={f.status.includes(k)} onChange={() => toggle(k)} />{v}</label>)}</div>
        <div className="flex sp" style={{ marginTop: 10 }}>
          <div className="flex"><button className="sec" onClick={() => range(1)}>Today</button><button className="sec" onClick={() => range(7)}>7 days</button><button className="sec" onClick={() => range(30)}>30 days</button><button className="sec" onClick={() => range(0)}>All time</button></div>
          <div className="flex">{active && <button className="sec" onClick={() => setF(EMPTY)}>Clear filters</button>}<button className="sec" disabled={busy || !count} onClick={exportCsv}>Download CSV</button></div>
        </div>
      </div>

      <div className="flex sp" style={{ margin: '4px 2px 10px' }}>
        <span className="muted">{busy ? 'Loading…' : count ? `Showing ${f.page * f.size + 1}–${Math.min(count, f.page * f.size + rows.length)} of ${count} print orders` : 'No print orders match these filters.'}</span>
        <select value={f.size} onChange={(e) => setF({ ...f, size: Number(e.target.value), page: 0 })} style={{ width: 'auto' }}>{[10, 25, 50, 100].map((n) => <option key={n} value={n}>{n} per page</option>)}</select>
      </div>
      {err && <div className="err">{err}</div>}
      {rows.map((j) => (
        <div className="card jobrow" key={j.id}>
          <Thumb job={j} />
          <div>
            <div className="flex sp" style={{ flexWrap: 'nowrap' }}><b style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{j.file_name}</b><span className={`badge ${j.needs_review && j.status === 'failed' ? 'processing' : j.status}`}>{j.needs_review && j.status === 'failed' ? 'Needs confirmation' : STATUS[j.status]}</span></div>
            <div className="muted"><b>{j.profiles?.full_name || j.profiles?.email}</b> · {j.printers?.name} · {MODES[j.mode]} · {TYPES[j.settings?.layout?.type || 'document']}</div>
            <div className="muted">{describeSettings(j.settings)}</div>
            <div className="muted">Sent {fmtDate(j.created_at)}{j.completed_at ? ` · Finished ${fmtDate(j.completed_at)}` : ''}{j.reviewer ? ` · Reviewed by ${j.reviewer.full_name || j.reviewer.email}` : ''}{j.review_note ? ` · ${j.review_note}` : ''}</div>
            {(j.page_count || j.sheet_count || j.file_size) && <div className="muted">{j.page_count ? `${j.page_count} page${j.page_count > 1 ? 's' : ''}` : ''}{j.sheet_count ? ` · ${j.sheet_count} printed side${j.sheet_count > 1 ? 's' : ''} per copy` : ''}{j.file_size ? ` · sent ${fmtBytes(j.file_size)}` : ''}{j.archive_size ? ` · stored ${fmtBytes(j.archive_size)}` : ''}</div>}
            {j.notes && <div className="muted">Note: {j.notes}</div>}
            {j.confirm_note && <div className="muted">{j.confirm_note} · {fmtDate(j.confirmed_at)}{j.attempts ? ` · retried ${j.attempts}×` : ''}</div>}
            {j.error && <div className="err">Error: {j.error}</div>}
            <div className="flex" style={{ marginTop: 8 }}>
              <button className="sec" onClick={() => openFile(j)}>Open file</button>
              <button className="sec" onClick={() => timeline(j)}>{open === j.id ? 'Hide timeline' : 'Timeline'}</button>
            </div>
            {open === j.id && <div style={{ marginTop: 8 }}>{log.map((l, i) => <div key={i} className="muted">{fmtDate(l.created_at)} · <b>{STATUS[l.status]}</b>{l.note ? ` · ${l.note}` : ''}</div>)}{!log.length && <div className="muted">Loading…</div>}</div>}
          </div>
        </div>))}
      {count > f.size && (
        <div className="flex sp"><button className="sec" disabled={f.page === 0} onClick={() => setF({ ...f, page: f.page - 1 })}>← Previous</button>
          <span className="muted">Page {f.page + 1} of {pages}</span>
          <button className="sec" disabled={f.page + 1 >= pages} onClick={() => setF({ ...f, page: f.page + 1 })}>Next →</button></div>)}
    </>
  )
}
