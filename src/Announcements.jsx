import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase.js'
import { useBrand } from './brands.js'
import { pushSupported, pushState, enablePush, disablePush } from './push.js'
import { fmtDate } from './labels.js'

/* ---------- ready-made message templates ---------- */
const fmtD = (iso) => new Date(`${iso}T00:00:00`).toLocaleDateString('en-GB', { day: 'numeric', month: 'short' })
const fmtDT = (v) => (v ? new Date(v).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: 'numeric', minute: '2-digit' }) : '…')
const list = (a) => (a.length <= 1 ? a.join('') : `${a.slice(0, -1).join(', ')} & ${a[a.length - 1]}`)
const dl = (v) => list((v.dates || []).map(fmtD)) || '…'

export const TEMPLATES = [
  { key: 'unavailable', label: 'Printing unavailable (on dates)', kind: 'warning', title: 'Printing service unavailable', fields: [{ k: 'dates', type: 'dates', label: 'Dates' }],
    build: (v) => `Printing Service will not be available on ${dl(v)}.` },
  { key: 'maintenance', label: 'Printer maintenance (from – until)', kind: 'maintenance', title: 'Printer under maintenance', fields: [{ k: 'from', type: 'datetime-local', label: 'From' }, { k: 'to', type: 'datetime-local', label: 'Until' }],
    build: (v) => `The printer is under maintenance from ${fmtDT(v.from)} to ${fmtDT(v.to)}. Prints you send meanwhile wait in the queue and print once it is back.` },
  { key: 'offline', label: 'Printer offline / technical issue', kind: 'warning', title: 'Printer temporarily offline', fields: [],
    build: () => 'The printer is offline because of a technical issue. Your prints are safe in the queue and will print automatically when it is back.' },
  { key: 'hours', label: 'Limited printing hours', kind: 'info', title: 'Printing hours', fields: [{ k: 'dates', type: 'dates', label: 'Date(s)' }, { k: 'start', type: 'time', label: 'From' }, { k: 'end', type: 'time', label: 'Until' }],
    build: (v) => `Printing will be available only between ${v.start || '…'} and ${v.end || '…'} on ${dl(v)}.` },
  { key: 'holiday', label: 'Holiday / print room closed', kind: 'warning', title: 'Print room closed', fields: [{ k: 'occasion', type: 'text', label: 'Occasion' }, { k: 'dates', type: 'dates', label: 'Closed on' }, { k: 'resume', type: 'date', label: 'Printing resumes on' }],
    build: (v) => `The print room is closed${v.occasion ? ` for ${v.occasion}` : ''} on ${dl(v)}. Printing resumes on ${v.resume ? fmtD(v.resume) : '…'}.` },
  { key: 'supplies', label: 'Paper / toner running low', kind: 'warning', title: 'Please save paper', fields: [],
    build: () => 'Paper or toner is running low. Please print only what you need and use double-sided printing.' },
  { key: 'approval', label: 'Approval reminder', kind: 'info', title: 'Approval needed for Normal prints', fields: [{ k: 'name', type: 'text', label: 'Contact person' }],
    build: (v) => `Prints sent in Normal mode wait for approval. For urgent approvals please contact ${v.name || 'the approver'}.` },
  { key: 'exam', label: 'Exam period / bulk printing', kind: 'info', title: 'Exam printing', fields: [{ k: 'days', type: 'number', label: 'Days in advance' }],
    build: (v) => `Exam period: please send bulk print requests at least ${v.days || '…'} day(s) in advance.` },
  { key: 'feature', label: 'New feature / update', kind: 'info', title: 'What is new', fields: [{ k: 'text', type: 'text', label: 'What is new?' }], build: (v) => v.text || '' },
  { key: 'urgent', label: 'Urgent notice', kind: 'urgent', title: 'Important notice', fields: [{ k: 'text', type: 'text', label: 'Message' }], build: (v) => v.text || '' },
  { key: 'custom', label: 'Write my own', kind: 'info', title: '', fields: [], build: () => '' },
]
const KINDS = { info: ['Information', '#2563eb', 'ℹ️'], warning: ['Warning', '#d97706', '⚠️'], maintenance: ['Maintenance', '#7c3aed', '🛠️'], urgent: ['Urgent', '#dc2626', '🚨'] }
const isLive = (a, t = Date.now()) => a.is_active && (!a.starts_at || new Date(a.starts_at) <= t) && (!a.ends_at || new Date(a.ends_at) >= t)

/* ---------- the banner users see (only when something is live) ---------- */
export function Notice({ a, onClose }) {
  const [label, color, icon] = KINDS[a.kind] || KINDS.info
  return (
    <div className="notice" style={{ borderLeftColor: color, background: `color-mix(in srgb, ${color} 9%, #fff)` }}>
      <span className="ni">{icon}</span>
      <div style={{ flex: 1, minWidth: 0 }}>
        <b style={{ color }}>{a.title || label}</b>
        <div style={{ whiteSpace: 'pre-line' }}>{a.body}</div>
        {a.ends_at && <div className="muted">Until {fmtDate(a.ends_at)}</div>}
      </div>
      {onClose && <button className="x" aria-label="Dismiss" onClick={onClose}>×</button>}
    </div>
  )
}

export function Banners() {
  const [items, setItems] = useState([])
  const [hidden, setHidden] = useState(() => { try { return JSON.parse(localStorage.getItem('dismissed') || '{}') } catch { return {} } })
  const [, tick] = useState(0)
  const load = useCallback(async () => {
    const { data } = await supabase.from('announcements').select('*').eq('is_active', true).order('created_at', { ascending: false })
    setItems(data || [])
  }, [])
  useEffect(() => {
    load()
    const ch = supabase.channel('ann-' + Math.random()).on('postgres_changes', { event: '*', schema: 'public', table: 'announcements' }, load).subscribe()
    const t = setInterval(() => { load(); tick((n) => n + 1) }, 120000)
    return () => { supabase.removeChannel(ch); clearInterval(t) }
  }, [load])
  const dismiss = (a) => { const h = { ...hidden, [a.id]: a.updated_at }; setHidden(h); try { localStorage.setItem('dismissed', JSON.stringify(h)) } catch { /* ignore */ } }
  const live = items.filter((a) => isLive(a) && (a.kind === 'urgent' || hidden[a.id] !== a.updated_at))
  if (!live.length) return null
  return <div style={{ marginBottom: 12 }}>{live.map((a) => <Notice key={a.id} a={a} onClose={a.kind === 'urgent' ? null : () => dismiss(a)} />)}</div>
}

/* ---------- turn phone/browser notifications on or off ---------- */
export function PushToggle({ uid }) {
  const [st, setSt] = useState('…')
  const [msg, setMsg] = useState('')
  useEffect(() => { pushState().then(setSt) }, [])
  if (st === 'unsupported') return <div className="card muted">This browser cannot show notifications. On iPhone, add the app to your Home Screen first, then open it from there.</div>
  async function on() { setMsg(''); try { await enablePush(uid); setSt('on') } catch (e) { setMsg(e.message); setSt(await pushState()) } }
  async function off() { await disablePush(); setSt('off') }
  return (
    <div className="card">
      <div className="flex sp"><div><b>Notifications</b><div className="muted">{st === 'on' ? 'On: you get a notification when the admin posts important information.' : st === 'denied' ? 'Blocked in your browser settings. Allow notifications for this site to turn them on.' : 'Get notified when the admin posts important information.'}</div></div>
        {st === 'off' && <button className="sec" onClick={on}>Turn on</button>}{st === 'on' && <button className="sec" onClick={off}>Turn off</button>}</div>
      {msg && <div className="err">{msg}</div>}
    </div>
  )
}

/* ---------- admin: post and manage announcements ---------- */
function DatesField({ value = [], onChange }) {
  const [d, setD] = useState('')
  const add = () => { if (d && !value.includes(d)) onChange([...value, d].sort()); setD('') }
  return (
    <div><div className="flex" style={{ flexWrap: 'nowrap' }}><input type="date" value={d} onChange={(e) => setD(e.target.value)} /><button type="button" className="sec" style={{ flex: 'none' }} onClick={add}>Add date</button></div>
      <div style={{ marginTop: 6 }}>{value.map((x) => <span key={x} className="badge" style={{ marginRight: 6 }}>{fmtD(x)} <a style={{ cursor: 'pointer' }} onClick={() => onChange(value.filter((y) => y !== x))}>×</a></span>)}</div></div>
  )
}

const EMPTY = { id: null, tpl: 'unavailable', values: {}, title: '', body: '', kind: 'warning', starts: '', ends: '', push: true, edited: false }
const toLocal = (iso) => (iso ? new Date(new Date(iso).getTime() - new Date(iso).getTimezoneOffset() * 60000).toISOString().slice(0, 16) : '')

export function AdminAnnouncements({ uid }) {
  const brand = useBrand()
  const [f, setF] = useState({ ...EMPTY, title: TEMPLATES[0].title })
  const [rows, setRows] = useState([])
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const tpl = TEMPLATES.find((t) => t.key === f.tpl)
  const load = useCallback(async () => { const { data } = await supabase.from('announcements').select('*').order('created_at', { ascending: false }).limit(50); setRows(data || []) }, [])
  useEffect(() => { load() }, [load])

  const pickTpl = (key) => { const t = TEMPLATES.find((x) => x.key === key); setF({ ...f, tpl: key, values: {}, title: t.title, kind: t.kind, body: t.build({}), edited: false }) }
  const setVal = (k, v) => { const values = { ...f.values, [k]: v }; setF({ ...f, values, body: f.edited ? f.body : tpl.build(values) }) }
  const preview = { title: f.title, body: f.body, kind: f.kind, ends_at: f.ends ? new Date(f.ends).toISOString() : null }

  async function notify(id) {
    const { data, error } = await supabase.functions.invoke('push', { body: { action: 'notify', announcement_id: id } })
    if (error) { let m = error.message; try { m = (await error.context.json()).error || m } catch { /* keep */ } return `Posted, but the notification failed: ${m}` }
    return `Posted. Notification sent to ${data.sent} device${data.sent === 1 ? '' : 's'}${data.total === 0 ? ' (nobody has turned notifications on yet)' : ''}.`
  }
  async function save(e) {
    e.preventDefault(); setMsg('')
    if (!f.title.trim() || !f.body.trim()) return setMsg('Add a title and a message.')
    if (f.starts && f.ends && new Date(f.ends) <= new Date(f.starts)) return setMsg('“Show until” must be after “Show from”.')
    setBusy(true)
    const row = { title: f.title.trim(), body: f.body.trim(), kind: f.kind, template: f.tpl, starts_at: f.starts ? new Date(f.starts).toISOString() : null, ends_at: f.ends ? new Date(f.ends).toISOString() : null, is_active: true }
    const q = f.id ? supabase.from('announcements').update(row).eq('id', f.id).select().single() : supabase.from('announcements').insert({ ...row, brand_id: brand.id, created_by: uid }).select().single()
    const { data, error } = await q
    if (error) { setBusy(false); return setMsg(error.message) }
    setMsg(f.push ? await notify(data.id) : 'Posted.')
    setBusy(false); setF({ ...EMPTY, title: TEMPLATES[0].title }); load()
  }
  const edit = (a) => setF({ id: a.id, tpl: a.template || 'custom', values: {}, title: a.title, body: a.body, kind: a.kind, starts: toLocal(a.starts_at), ends: toLocal(a.ends_at), push: false, edited: true })
  const toggle = async (a) => { await supabase.from('announcements').update({ is_active: !a.is_active }).eq('id', a.id); load() }
  const del = async (a) => { if (confirm('Delete this announcement?')) { await supabase.from('announcements').delete().eq('id', a.id); load() } }
  const status = (a) => (!a.is_active ? ['Off', '#94a3b8'] : a.ends_at && new Date(a.ends_at) < Date.now() ? ['Expired', '#94a3b8'] : a.starts_at && new Date(a.starts_at) > Date.now() ? ['Scheduled', '#3b82f6'] : ['Live now', '#16a34a'])

  return (
    <>
      <form className="card" onSubmit={save}>
        <b>{f.id ? 'Edit announcement' : 'Post important information'}</b>
        <div className="muted">It appears as a banner for all users while it is live, and can send a notification to their phones and browsers.</div>
        <label>Template</label>
        <select value={f.tpl} onChange={(e) => pickTpl(e.target.value)}>{TEMPLATES.map((t) => <option key={t.key} value={t.key}>{t.label}</option>)}</select>
        {tpl.fields.map((fl) => (
          <div key={fl.k}><label>{fl.label}</label>
            {fl.type === 'dates' ? <DatesField value={f.values[fl.k]} onChange={(v) => setVal(fl.k, v)} />
              : <input type={fl.type} value={f.values[fl.k] || ''} onChange={(e) => setVal(fl.k, e.target.value)} />}</div>))}
        <div className="row">
          <div><label>Title</label><input value={f.title} onChange={(e) => setF({ ...f, title: e.target.value })} /></div>
          <div><label>Type</label><select value={f.kind} onChange={(e) => setF({ ...f, kind: e.target.value })}>{Object.entries(KINDS).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}</select></div>
        </div>
        <label>Message (you can edit this)</label>
        <textarea rows={3} value={f.body} onChange={(e) => setF({ ...f, body: e.target.value, edited: true })} />
        {f.edited && f.tpl !== 'custom' && <button type="button" className="sec" style={{ marginTop: 6 }} onClick={() => setF({ ...f, body: tpl.build(f.values), edited: false })}>Rewrite from template</button>}
        <div className="row">
          <div><label>Show from (optional)</label><input type="datetime-local" value={f.starts} onChange={(e) => setF({ ...f, starts: e.target.value })} /></div>
          <div><label>Show until (optional)</label><input type="datetime-local" value={f.ends} onChange={(e) => setF({ ...f, ends: e.target.value })} /></div>
        </div>
        <label className="chk" style={{ marginTop: 10 }}><input type="checkbox" checked={f.push} onChange={(e) => setF({ ...f, push: e.target.checked })} /> Also send a notification to users</label>
        <label>Preview</label>
        {f.body.trim() ? <Notice a={preview} /> : <div className="muted">Choose a template or write a message.</div>}
        {msg && <div className="muted" style={{ marginTop: 8 }}>{msg}</div>}
        <div className="flex"><button className="pri" style={{ flex: 1 }} disabled={busy}>{busy ? 'Posting…' : f.id ? 'Save changes' : 'Post now'}</button>
          {f.id && <button type="button" className="sec" style={{ marginTop: 16 }} onClick={() => setF({ ...EMPTY, title: TEMPLATES[0].title })}>Cancel edit</button>}</div>
      </form>

      <h3>Posted announcements</h3>
      {!rows.length && <div className="card muted">Nothing posted yet. Users see no banner until you post something.</div>}
      {rows.map((a) => { const [st, c] = status(a); return (
        <div className="card" key={a.id}>
          <div className="flex sp"><b>{a.title}</b><span className="badge" style={{ background: `color-mix(in srgb, ${c} 14%, #fff)`, color: c }}>{st}</span></div>
          <div style={{ whiteSpace: 'pre-line' }}>{a.body}</div>
          <div className="muted">Posted {fmtDate(a.created_at)}{a.starts_at ? ` · from ${fmtDate(a.starts_at)}` : ''}{a.ends_at ? ` · until ${fmtDate(a.ends_at)}` : ''}{a.push_sent_at ? ` · notified ${fmtDate(a.push_sent_at)}` : ''}</div>
          <div className="flex" style={{ marginTop: 8 }}>
            <button className="sec" onClick={() => edit(a)}>Edit</button>
            <button className="sec" onClick={() => toggle(a)}>{a.is_active ? 'Turn off' : 'Turn on'}</button>
            <button className="sec" onClick={async () => setMsg(await notify(a.id))}>Send notification again</button>
            <button className="bad" onClick={() => del(a)}>Delete</button>
          </div>
        </div>) })}
    </>
  )
}
