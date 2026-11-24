import { useEffect, useState, useCallback } from 'react'
import { supabase } from './supabase.js'
import { currentBrand } from './brands.js'

const MODES = { urgent: 'Urgent', high_priority: 'High priority', normal: 'Normal (needs approval)' }
const STATUS = {
  pending_approval: 'Pending approval', processing: 'Processing', ready_for_printing: 'Ready for printing',
  queued: 'Queued', printing_started: 'Printing started', printing_completed: 'Printing completed',
  cancelled: 'Cancelled', rejected: 'Rejected', failed: 'Failed',
}
const fmt = (d) => (d ? new Date(d).toLocaleString() : '')
const Badge = ({ s }) => <span className={`badge ${s}`}>{STATUS[s] || s}</span>

export default function App() {
  const [session, setSession] = useState(undefined)
  useEffect(() => {
    supabase.auth.getSession().then(({ data }) => setSession(data.session))
    const { data } = supabase.auth.onAuthStateChange((_e, s) => setSession(s))
    return () => data.subscription.unsubscribe()
  }, [])
  if (session === undefined) return null
  return session ? <Shell session={session} /> : <Login />
}

function Login() {
  const brand = currentBrand()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [err, setErr] = useState('')
  const [first, setFirst] = useState(false)
  async function submit(e) {
    e.preventDefault(); setErr('')
    const fn = first
      ? supabase.auth.signUp({ email, password, options: { data: { brand_slug: brand.slug, full_name: email.split('@')[0] } } })
      : supabase.auth.signInWithPassword({ email, password })
    const { error } = await fn
    if (error) setErr(error.message)
  }
  return (
    <main style={{ maxWidth: 380, marginTop: 60 }}>
      <h2 style={{ color: 'var(--brand)' }}>{brand.name}</h2>
      <form className="card" onSubmit={submit}>
        <label>Email</label><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <label>Password</label><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} />
        {err && <div className="err">{err}</div>}
        <button className="pri">{first ? 'Create first admin account' : 'Sign in'}</button>
        <div className="muted" style={{ marginTop: 12 }}>
          <a href="#" onClick={(e) => { e.preventDefault(); setFirst(!first) }}>
            {first ? 'Back to sign in' : 'First-time setup (admin only)'}
          </a>
        </div>
      </form>
    </main>
  )
}

function Shell({ session }) {
  const brand = currentBrand()
  const uid = session.user.id
  const [me, setMe] = useState(null)
  const [printers, setPrinters] = useState([])
  const [modes, setModes] = useState([])
  const [approver, setApprover] = useState(false)
  const [tab, setTab] = useState('new')

  const load = useCallback(async () => {
    const [p, up, um, ap] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', uid).single(),
      supabase.from('user_printers').select('printers(*)').eq('user_id', uid),
      supabase.from('user_modes').select('mode').eq('user_id', uid),
      supabase.from('printer_approvers').select('printer_id').eq('approver_id', uid),
    ])
    setMe(p.data); setPrinters((up.data || []).map((x) => x.printers).filter((x) => x?.is_active))
    setModes((um.data || []).map((x) => x.mode)); setApprover((ap.data || []).length > 0)
  }, [uid])
  useEffect(() => { load() }, [load])

  if (!me) return null
  const isAdmin = me.role === 'admin'
  const tabs = [['new', 'New print'], ['history', 'My history']]
  if (approver || isAdmin) tabs.push(['approvals', 'Approvals'])
  if (isAdmin) tabs.push(['admin', 'Admin'])
  return (
    <>
      <header><b>{brand.name}</b>
        <span className="flex"><span className="muted" style={{ color: '#fff' }}>{me.full_name || me.email}</span>
          <button className="sec" onClick={() => supabase.auth.signOut()}>Sign out</button></span></header>
      <nav>{tabs.map(([k, l]) => <button key={k} className={tab === k ? 'on' : ''} onClick={() => setTab(k)}>{l}</button>)}</nav>
      <main>
        {tab === 'new' && <NewPrint uid={uid} printers={printers} modes={modes} done={() => setTab('history')} />}
        {tab === 'history' && <Jobs mine uid={uid} />}
        {tab === 'approvals' && <Approvals />}
        {tab === 'admin' && isAdmin && <Admin />}
      </main>
    </>
  )
}

const defaults = { copies: 1, color: 'bw', duplex: 'one-sided', orientation: 'portrait', paper: 'A4', pages: '', per_sheet: 1, scale: 'fit', collate: true }

function NewPrint({ uid, printers, modes, done }) {
  const [file, setFile] = useState(null)
  const [printerId, setPrinterId] = useState('')
  const [mode, setMode] = useState('')
  const [s, setS] = useState(defaults)
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  useEffect(() => { if (!printerId && printers[0]) setPrinterId(printers[0].id) }, [printers, printerId])
  useEffect(() => { if (!mode && modes[0]) setMode(modes[0]) }, [modes, mode])
  const set = (k) => (e) => setS({ ...s, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const caps = printers.find((p) => p.id === printerId)?.capabilities || {}

  if (!printers.length || !modes.length)
    return <div className="card">No printer or print mode has been assigned to your account yet. Ask your admin.</div>

  async function send(e) {
    e.preventDefault(); setErr('')
    if (!file) return setErr('Choose a file first.')
    setBusy(true)
    const path = `${uid}/${crypto.randomUUID()}-${file.name.replace(/[^\w.\-]+/g, '_')}`
    const up = await supabase.storage.from('print-files').upload(path, file, { contentType: file.type || undefined })
    if (up.error) { setBusy(false); return setErr(up.error.message) }
    const { error } = await supabase.rpc('submit_print_job', {
      p_printer_id: printerId, p_mode: mode, p_file_path: path, p_file_name: file.name,
      p_file_type: file.type, p_file_size: file.size, p_page_count: null,
      p_settings: { ...s, copies: Number(s.copies), per_sheet: Number(s.per_sheet) }, p_notes: notes || null,
    })
    setBusy(false)
    if (error) return setErr(error.message)
    done()
  }
  return (
    <form className="card" onSubmit={send}>
      <label>File (PDF, Word, Excel, PowerPoint, image, text · max 20 MB)</label>
      <input type="file" onChange={(e) => setFile(e.target.files[0])} />
      <div className="row">
        <div><label>Printer</label><select value={printerId} onChange={(e) => setPrinterId(e.target.value)}>
          {printers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select></div>
        <div><label>Print mode</label><select value={mode} onChange={(e) => setMode(e.target.value)}>
          {modes.map((m) => <option key={m} value={m}>{MODES[m]}</option>)}</select></div>
      </div>
      <div className="row">
        <div><label>Copies</label><input type="number" min="1" max="500" value={s.copies} onChange={set('copies')} /></div>
        <div><label>Colour</label><select value={s.color} onChange={set('color')}>
          <option value="bw">Black & white</option>{caps.color !== false && <option value="color">Colour</option>}</select></div>
        <div><label>Sides</label><select value={s.duplex} onChange={set('duplex')}>
          <option value="one-sided">Single-sided</option>
          {caps.duplex !== false && <><option value="long-edge">Double-sided (long edge)</option><option value="short-edge">Double-sided (short edge)</option></>}</select></div>
        <div><label>Orientation</label><select value={s.orientation} onChange={set('orientation')}>
          <option value="portrait">Portrait</option><option value="landscape">Landscape</option></select></div>
        <div><label>Paper size</label><select value={s.paper} onChange={set('paper')}>
          {(caps.paper_sizes || ['A4']).map((x) => <option key={x}>{x}</option>)}</select></div>
        <div><label>Page range (blank = all)</label><input placeholder="e.g. 1-3,5" value={s.pages} onChange={set('pages')} /></div>
        <div><label>Pages per sheet</label><select value={s.per_sheet} onChange={set('per_sheet')}>
          {[1, 2, 4, 6, 9].map((n) => <option key={n}>{n}</option>)}</select></div>
        <div><label>Scaling</label><select value={s.scale} onChange={set('scale')}>
          <option value="fit">Fit to page</option><option value="shrink">Shrink only</option><option value="none">Actual size</option></select></div>
      </div>
      <label className="chk"><input type="checkbox" checked={s.collate} onChange={set('collate')} /> Collate copies</label>
      <label>Note for approver / operator (optional)</label>
      <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
      {err && <div className="err">{err}</div>}
      <button className="pri" disabled={busy}>{busy ? 'Sending…' : 'Send to print'}</button>
    </form>
  )
}

function Jobs({ mine, uid }) {
  const [jobs, setJobs] = useState([])
  const [now, setNow] = useState(Date.now())
  const [err, setErr] = useState('')
  const load = useCallback(async () => {
    let q = supabase.from('print_jobs').select('*, printers(name)').order('created_at', { ascending: false }).limit(100)
    if (mine) q = q.eq('user_id', uid)
    const { data } = await q; setJobs(data || [])
  }, [mine, uid])
  useEffect(() => {
    load()
    const ch = supabase.channel('jobs-' + Math.random()).on('postgres_changes', { event: '*', schema: 'public', table: 'print_jobs' }, load).subscribe()
    const t = setInterval(() => { setNow(Date.now()); load() }, 30000)
    return () => { supabase.removeChannel(ch); clearInterval(t) }
  }, [load])
  useEffect(() => { const t = setInterval(() => setNow(Date.now()), 1000); return () => clearInterval(t) }, [])

  async function cancel(id) {
    const { error } = await supabase.rpc('cancel_print_job', { p_job_id: id })
    if (error) setErr(error.message); load()
  }
  const canCancel = (j) => (j.status === 'processing' && new Date(j.cancel_until) > now) || j.status === 'pending_approval'
  const left = (j) => { const s = Math.max(0, Math.round((new Date(j.cancel_until) - now) / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }
  return (
    <>
      {err && <div className="err">{err}</div>}
      {!jobs.length && <div className="card muted">No print orders yet.</div>}
      {jobs.map((j) => (
        <div className="card" key={j.id}>
          <div className="flex" style={{ justifyContent: 'space-between' }}><b>{j.file_name}</b><Badge s={j.status} /></div>
          <div className="muted">{j.printers?.name} · {MODES[j.mode]} · {j.settings.copies} copy · {j.settings.color === 'color' ? 'Colour' : 'B&W'} · {j.settings.duplex} · {j.settings.paper}{j.settings.pages ? ` · pages ${j.settings.pages}` : ''}</div>
          <div className="muted">Sent {fmt(j.created_at)}{j.completed_at ? ` · Finished ${fmt(j.completed_at)}` : ''}{j.review_note ? ` · ${j.review_note}` : ''}{j.error ? ` · Error: ${j.error}` : ''}</div>
          {canCancel(j) && mine && (
            <div className="flex" style={{ marginTop: 8 }}>
              {j.status === 'processing' && <span className="muted">Cancel window closes in {left(j)}</span>}
              <button className="bad" onClick={() => cancel(j.id)}>Cancel print</button>
            </div>)}
        </div>))}
    </>
  )
}

function Approvals() {
  const [jobs, setJobs] = useState([])
  const [err, setErr] = useState('')
  const load = useCallback(async () => {
    const { data } = await supabase.from('print_jobs').select('*, printers(name), profiles!print_jobs_user_id_fkey(full_name,email)')
      .eq('status', 'pending_approval').order('created_at')
    setJobs(data || [])
  }, [])
  useEffect(() => { load() }, [load])
  async function review(id, approve) {
    const note = approve ? null : prompt('Reason for rejecting (optional)') || null
    const { error } = await supabase.rpc('review_print_job', { p_job_id: id, p_approve: approve, p_note: note })
    if (error) setErr(error.message); load()
  }
  async function preview(j) {
    const { data } = await supabase.storage.from('print-files').createSignedUrl(j.file_path, 120)
    if (data) window.open(data.signedUrl, '_blank')
  }
  return (
    <>
      {err && <div className="err">{err}</div>}
      {!jobs.length && <div className="card muted">Nothing waiting for approval.</div>}
      {jobs.map((j) => (
        <div className="card" key={j.id}>
          <b>{j.file_name}</b>
          <div className="muted">{j.profiles?.full_name || j.profiles?.email} · {j.printers?.name} · {j.settings.copies} copy · {fmt(j.created_at)}</div>
          {j.notes && <div>{j.notes}</div>}
          <div className="flex" style={{ marginTop: 8 }}>
            <button className="sec" onClick={() => preview(j)}>Open file</button>
            <button className="pri" style={{ marginTop: 0 }} onClick={() => review(j.id, true)}>Approve</button>
            <button className="bad" onClick={() => review(j.id, false)}>Reject</button>
          </div>
        </div>))}
    </>
  )
}

function Admin() {
  const [sub, setSub] = useState('users')
  return (
    <>
      <div className="flex" style={{ marginBottom: 12 }}>
        {['users', 'printers', 'all jobs', 'settings'].map((k) => (
          <button key={k} className={sub === k ? 'pri' : 'sec'} style={{ marginTop: 0 }} onClick={() => setSub(k)}>{k}</button>))}
      </div>
      {sub === 'users' && <Users />}{sub === 'printers' && <Printers />}
      {sub === 'all jobs' && <Jobs />}{sub === 'settings' && <Settings />}
    </>
  )
}

function Users() {
  const [users, setUsers] = useState([])
  const [printers, setPrinters] = useState([])
  const [up, setUp] = useState([])
  const [um, setUm] = useState([])
  const [f, setF] = useState({ email: '', password: '', full_name: '' })
  const [msg, setMsg] = useState('')
  const load = useCallback(async () => {
    const [u, p, a, b] = await Promise.all([
      supabase.from('profiles').select('*').order('created_at'), supabase.from('printers').select('*').is('deleted_at', null).order('name'),
      supabase.from('user_printers').select('*'), supabase.from('user_modes').select('*')])
    setUsers(u.data || []); setPrinters(p.data || []); setUp(a.data || []); setUm(b.data || [])
  }, [])
  useEffect(() => { load() }, [load])
  const has = (list, k, id, v) => list.some((x) => x.user_id === id && x[k] === v)
  async function toggle(table, k, uid, v, on) {
    if (on) await supabase.from(table).delete().eq('user_id', uid).eq(k, v)
    else await supabase.from(table).insert({ user_id: uid, [k]: v })
    load()
  }
  async function patch(id, p) { await supabase.from('profiles').update(p).eq('id', id); load() }
  async function create(e) {
    e.preventDefault(); setMsg('')
    const { data, error } = await supabase.functions.invoke('admin-create-user', { body: f })
    if (error || data?.error) return setMsg(error?.message || data.error)
    setF({ email: '', password: '', full_name: '' }); setMsg('User created.'); load()
  }
  return (
    <>
      <form className="card" onSubmit={create}>
        <b>Add user</b>
        <div className="row">
          <div><label>Name</label><input value={f.full_name} onChange={(e) => setF({ ...f, full_name: e.target.value })} required /></div>
          <div><label>Email</label><input type="email" value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} required /></div>
          <div><label>Temporary password</label><input value={f.password} onChange={(e) => setF({ ...f, password: e.target.value })} required minLength={6} /></div>
        </div>
        {msg && <div className="muted">{msg}</div>}
        <button className="pri">Create user</button>
      </form>
      {users.map((u) => (
        <div className="card" key={u.id}>
          <div className="flex" style={{ justifyContent: 'space-between' }}>
            <div><b>{u.full_name || '(no name)'}</b> <span className="muted">{u.email}</span></div>
            <div className="flex">
              <select value={u.role} onChange={(e) => patch(u.id, { role: e.target.value })} style={{ width: 'auto' }}>
                <option value="staff">Staff</option><option value="admin">Admin</option></select>
              <label className="chk"><input type="checkbox" checked={u.is_active} onChange={(e) => patch(u.id, { is_active: e.target.checked })} /> Active</label>
            </div></div>
          <label>Print modes allowed</label>
          {Object.entries(MODES).map(([m, l]) => { const on = has(um, 'mode', u.id, m); return (
            <label className="chk" key={m}><input type="checkbox" checked={on} onChange={() => toggle('user_modes', 'mode', u.id, m, on)} /> {l}</label>) })}
          <label>Printers assigned</label>
          {printers.map((p) => { const on = has(up, 'printer_id', u.id, p.id); return (
            <label className="chk" key={p.id}><input type="checkbox" checked={on} onChange={() => toggle('user_printers', 'printer_id', u.id, p.id, on)} /> {p.name}</label>) })}
        </div>))}
    </>
  )
}

function Printers() {
  const [printers, setPrinters] = useState([])
  const [users, setUsers] = useState([])
  const [pa, setPa] = useState([])
  const [f, setF] = useState({ name: '', system_name: '' })
  const load = useCallback(async () => {
    const [p, u, a] = await Promise.all([supabase.from('printers').select('*').is('deleted_at', null).order('name'),
      supabase.from('profiles').select('id,full_name,email').eq('is_active', true), supabase.from('printer_approvers').select('*')])
    setPrinters(p.data || []); setUsers(u.data || []); setPa(a.data || [])
  }, [])
  useEffect(() => { load() }, [load])
  async function add(e) { e.preventDefault(); await supabase.from('printers').insert(f); setF({ name: '', system_name: '' }); load() }
  async function toggleAp(pid, uid, on) {
    if (on) await supabase.from('printer_approvers').delete().eq('printer_id', pid).eq('approver_id', uid)
    else await supabase.from('printer_approvers').insert({ printer_id: pid, approver_id: uid })
    load()
  }
  async function caps(p, k, v) { await supabase.from('printers').update({ capabilities: { ...p.capabilities, [k]: v } }).eq('id', p.id); load() }
  async function remove(p) {
    if (!confirm(`Remove "${p.name}"? Past print records are kept. Users will no longer be able to select it.`)) return
    const { error } = await supabase.rpc('remove_printer', { p_printer_id: p.id })
    if (error) alert(error.message)
    load()
  }
  const online = (p) => p.last_seen_at && Date.now() - new Date(p.last_seen_at) < 60000
  return (
    <>
      <form className="card" onSubmit={add}>
        <b>Add printer</b>
        <div className="row">
          <div><label>Display name</label><input value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} required /></div>
          <div><label>System name on the laptop</label><input value={f.system_name} onChange={(e) => setF({ ...f, system_name: e.target.value })} required /></div>
        </div>
        <button className="pri">Add printer</button>
      </form>
      {printers.map((p) => (
        <div className="card" key={p.id}>
          <div className="flex" style={{ justifyContent: 'space-between' }}><b>{p.name}</b>
            <span className="flex"><span className="muted">{online(p) ? 'Agent online' : 'Agent offline'} · {p.system_name}</span>
              <button className="bad" onClick={() => remove(p)}>Remove printer</button></span></div>
          <label className="chk"><input type="checkbox" checked={p.capabilities.color !== false} onChange={(e) => caps(p, 'color', e.target.checked)} /> Colour</label>
          <label className="chk"><input type="checkbox" checked={p.capabilities.duplex !== false} onChange={(e) => caps(p, 'duplex', e.target.checked)} /> Duplex</label>
          <label>Approvers for Normal mode</label>
          {users.map((u) => { const on = pa.some((x) => x.printer_id === p.id && x.approver_id === u.id); return (
            <label className="chk" key={u.id}><input type="checkbox" checked={on} onChange={() => toggleAp(p.id, u.id, on)} /> {u.full_name || u.email}</label>) })}
        </div>))}
    </>
  )
}

function Settings() {
  const [v, setV] = useState({ processing_minutes: 10, ready_minutes: 2 })
  const [msg, setMsg] = useState('')
  useEffect(() => { supabase.from('app_settings').select('*').then(({ data }) => {
    const o = {}; (data || []).forEach((r) => { o[r.key] = Number(r.value) }); setV((x) => ({ ...x, ...o })) }) }, [])
  async function save() {
    await supabase.from('app_settings').upsert(Object.entries(v).map(([key, value]) => ({ key, value })))
    setMsg('Saved. Applies to new jobs.')
  }
  return (
    <div className="card">
      <b>High-priority timing</b>
      <label>Cancel window (minutes)</label><input type="number" min="0" value={v.processing_minutes} onChange={(e) => setV({ ...v, processing_minutes: Number(e.target.value) })} />
      <label>"Ready for printing" hold (minutes)</label><input type="number" min="0" value={v.ready_minutes} onChange={(e) => setV({ ...v, ready_minutes: Number(e.target.value) })} />
      {msg && <div className="muted">{msg}</div>}
      <button className="pri" onClick={save}>Save settings</button>
    </div>
  )
}
