import { useEffect, useState, useCallback } from 'react'
import { supabase } from './supabase.js'
import { useBrand, getBrand, setBrand, applyManifest, FONTS } from './brands.js'
import ImageEditor from './ImageEditor.jsx'
import Preview from './Preview.jsx'
import Thumb from './Thumb.jsx'
import AdminHistory from './AdminHistory.jsx'
import DropZone from './DropZone.jsx'
import Confirmations from './Confirm.jsx'
import Analytics from './Analytics.jsx'
import { fmtBytes, countPages } from './preview.js'
import { Banners, AdminAnnouncements, PushToggle } from './Announcements.jsx'
import { Icon, Logo, PrinterDot, printerOnline, printerText, describeSettings, HeroArt } from './ui.jsx'

const MODES = { urgent: 'Urgent', high_priority: 'High priority', normal: 'Normal (needs approval)' }
const STATUS = {
  pending_approval: 'Pending approval', processing: 'Processing', ready_for_printing: 'Ready for printing',
  queued: 'Queued', printing_started: 'Printing started', printing_completed: 'Printing completed',
  cancelled: 'Cancelled', rejected: 'Rejected', failed: 'Failed',
}
const fmt = (d) => (d ? new Date(d).toLocaleString() : '')
const Badge = ({ s, review }) => (review && s === 'failed'
  ? <span className="badge processing">Checking printout</span>
  : <span className={`badge ${s}`}>{STATUS[s] || s}</span>)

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
  const brand = useBrand()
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
    <div className="app" style={{ maxWidth: 420, paddingTop: 50 }}>
      <div className="brandrow" style={{ marginBottom: 20 }}><Logo brand={brand} /><div><b>{brand.name}</b><small>{brand.by}</small></div></div>
      <div className="hero" style={{ marginBottom: 14 }}>
        <div><h1>{brand.heroTitle}</h1><p>Sign in to send your prints.</p></div><HeroArt />
      </div>
      <form className="card" onSubmit={submit}>
        <label>Email</label><input type="email" value={email} onChange={(e) => setEmail(e.target.value)} required />
        <label>Password</label><input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={6} />
        {err && <div className="err">{err}</div>}
        <button className="pri">{first ? 'Create first admin account' : 'Sign in'}</button>
        <div className="muted" style={{ marginTop: 12, textAlign: 'center' }}>
          <a href="#" onClick={(e) => { e.preventDefault(); setFirst(!first) }}>{first ? 'Back to sign in' : 'First-time setup (admin only)'}</a>
        </div>
      </form>
    </div>
  )
}

function Shell({ session }) {
  const brand = useBrand()
  const uid = session.user.id
  const [me, setMe] = useState(null)
  const [printers, setPrinters] = useState([])
  const [modes, setModes] = useState([])
  const [approver, setApprover] = useState(false)
  const [reviewCount, setReviewCount] = useState(0)
  const [tab, setTab] = useState('home')
  const [newType, setNewType] = useState('document')
  const [, tickState] = useState(0)

  const load = useCallback(async () => {
    const [p, up, um, ap] = await Promise.all([
      supabase.from('profiles').select('*').eq('id', uid).single(),
      supabase.from('user_printers').select('printers(*)').eq('user_id', uid),
      supabase.from('user_modes').select('mode').eq('user_id', uid),
      supabase.from('printer_approvers').select('printer_id').eq('approver_id', uid),
    ])
    setMe(p.data); setPrinters((up.data || []).map((x) => x.printers).filter((x) => x && x.is_active && !x.deleted_at))
    setModes((um.data || []).map((x) => x.mode)); setApprover((ap.data || []).length > 0)
    if (p.data?.role === 'admin') { const { count } = await supabase.from('print_jobs').select('id', { count: 'exact', head: true }).eq('needs_review', true); setReviewCount(count || 0) } else setReviewCount(0)
  }, [uid])
  useEffect(() => { load(); const t = setInterval(() => { load(); tickState((n) => n + 1) }, 15000); return () => clearInterval(t) }, [load])

  if (!me) return null
  const isAdmin = me.role === 'admin'
  const go = (t, type) => { if (type) setNewType(type); setTab(t) }
  const Btn = ({ k, icon, label, count }) => (
    <button className={tab === k ? 'on' : ''} onClick={() => go(k)}><Icon n={icon} /><span>{label}</span>{count > 0 && <i className="cnt">{count}</i>}</button>)
  return (
    <>
      <div className="app">
        <div className="top">
          <div className="brandrow"><Logo brand={brand} /><div><b>{brand.name}</b><small>{brand.by}</small></div></div>
          <button className="avatar" onClick={() => setTab('me')}>{(me.full_name || me.email || '?')[0].toUpperCase()}</button>
        </div>
        <Banners />
        {isAdmin && reviewCount > 0 && tab !== 'admin' && (
          <div className="notice" style={{ borderLeftColor: '#dc2626', background: '#fff1f0', cursor: 'pointer' }} onClick={() => setTab('admin')}>
            <span className="ni">⚠️</span><div><b style={{ color: '#b42318' }}>{reviewCount} print{reviewCount > 1 ? 's' : ''} need{reviewCount > 1 ? '' : 's'} your confirmation</b><div>Tap to check the printer and confirm what happened.</div></div></div>)}
        {tab === 'home' && <Home uid={uid} me={me} printers={printers} go={go} />}
        {tab === 'new' && <NewPrint key={newType} uid={uid} printers={printers} modes={modes} type={newType} done={() => setTab('history')} />}
        {tab === 'history' && <Jobs mine uid={uid} />}
        {tab === 'approvals' && <Approvals />}
        {tab === 'admin' && isAdmin && <Admin uid={uid} />}
        {tab === 'me' && <Account me={me} printers={printers} modes={modes} />}
      </div>
      <div className="dock">
        <Btn k="home" icon="home" label="Home" />
        <Btn k="history" icon="history" label="History" />
        <button className="fab" onClick={() => go('new', 'document')} aria-label="New print"><Icon n="printer" size={28} /></button>
        {(approver || isAdmin) ? <Btn k="approvals" icon="check" label="Approvals" /> : null}
        {isAdmin ? <Btn k="admin" icon="shield" label="Admin" count={reviewCount} /> : null}
        <Btn k="me" icon="user" label="Account" />
      </div>
    </>
  )
}

function Home({ uid, me, printers, go }) {
  const brand = useBrand()
  const [jobs, setJobs] = useState([])
  useEffect(() => {
    supabase.from('print_jobs').select('id,file_name,status,created_at,settings,needs_review').eq('user_id', uid).order('created_at', { ascending: false }).limit(8)
      .then(({ data }) => setJobs(data || []))
  }, [uid])
  const types = [['document', 'doc', 'Document'], ['photos', 'image', 'Photos'], ['booklet', 'book', 'Book print'], ['booklet2', 'book', '2-page booklet']]
  return (
    <>
      <div className="hero">
        <div><h1>{brand.heroTitle}</h1><p>Hi {(me.full_name || '').split(' ')[0] || 'there'}. {brand.heroText}</p>
          <button className="pill" onClick={() => go('new', 'document')}>New print</button></div>
        <HeroArt />
      </div>
      <div className="chips">
        {types.map(([k, ic, l]) => <button key={k} className="chip" onClick={() => go('new', k)}><Icon n={ic} />{l}</button>)}
      </div>
      <h3>Printer status</h3>
      {!printers.length && <div className="card muted">No printer assigned to you yet. Ask your admin.</div>}
      {printers.map((p) => (
        <div className="card pstat" key={p.id}>
          <div><b>{p.name}</b><div className="muted">{printerText(p)}</div></div>
          <span className="badge" style={printerOnline(p) ? {} : { background: '#fee4e2', color: '#b42318' }}><PrinterDot p={p} />{printerOnline(p) ? 'Online' : 'Offline'}</span>
        </div>))}
      <h3>Recent prints <a onClick={() => go('history')}>View all</a></h3>
      {!jobs.length && <div className="card muted">Nothing printed yet.</div>}
      <div className="hscroll">
        {jobs.map((j) => (
          <div className="tile" key={j.id}>
            <div className="ft">{(j.file_name.split('.').pop() || 'file').slice(0, 4).toUpperCase()}</div>
            <b>{j.file_name}</b><div className="muted" style={{ margin: '2px 0 8px' }}>{fmt(j.created_at)}</div><Badge s={j.status} review={j.needs_review} />
          </div>))}
      </div>
    </>
  )
}

function Account({ me, printers, modes }) {
  return (
    <>
      <div className="card"><b style={{ fontSize: 18 }}>{me.full_name || 'Your account'}</b><div className="muted">{me.email} · {me.role === 'admin' ? 'Admin' : 'Staff'}</div>
        <label>Your print modes</label><div>{modes.length ? modes.map((m) => <span key={m} className="badge" style={{ marginRight: 6 }}>{MODES[m]}</span>) : <span className="muted">None assigned</span>}</div>
        <label>Your printers</label>{printers.map((p) => <div key={p.id}><PrinterDot p={p} />{p.name} <span className="muted">· {printerText(p)}</span></div>)}
      </div>
      <PushToggle uid={me.id} />
      <button className="bad" style={{ width: '100%', padding: 14 }} onClick={() => supabase.auth.signOut()}>Sign out</button>
    </>
  )
}

const defaults = { copies: 1, color: 'bw', duplex: 'one-sided', orientation: 'auto', paper: 'A4', pages: '', per_sheet: 1, scale: 'fit', collate: true }
const GRID = { 1: [1, 1], 2: [1, 2], 4: [2, 2], 6: [2, 3], 8: [2, 4] }
const A4 = [595.28, 841.89]
function gridInfo(per, orient, mm = 10, gp = 5) {
  let [c, r] = GRID[per]; let [W, H] = A4
  if (orient === 'landscape') { [c, r] = [r, c]; [W, H] = [H, W] }
  const m = mm * 2.8346, g = gp * 2.8346
  return { c, r, W, H, m, g, aspect: (W - 2 * m - (c - 1) * g) / c / ((H - 2 * m - (r - 1) * g) / r) }
}
const MODE_ICON = { urgent: 'bolt', high_priority: 'clock', normal: 'check' }

function NewPrint({ uid, printers, modes, type, done }) {
  const [file, setFile] = useState(null)
  const [cropped, setCropped] = useState(null)
  const [preview, setPreview] = useState('')
  const [cropping, setCropping] = useState(false)
  const [printerId, setPrinterId] = useState('')
  const [mode, setMode] = useState('')
  const [s, setS] = useState(type === 'booklet2' ? { ...defaults, copies: 2 } : defaults)
  const [lay, setLay] = useState({ per_page: 2, copies: 2, orientation: 'portrait', fit: 'contain', margin: 10, gap: 5, guides: false })
  const [urlText, setUrlText] = useState('')
  const [fetching, setFetching] = useState(false)
  const [pageCount, setPageCount] = useState(null)
  const [bk2Pages, setBk2Pages] = useState(null)
  const [cropFile, setCropFile] = useState(null)
  const [notes, setNotes] = useState('')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState('')
  useEffect(() => { if (!printerId && printers[0]) setPrinterId(printers[0].id) }, [printers, printerId])
  useEffect(() => { if (!mode && modes[0]) setMode(modes[0]) }, [modes, mode])
  const set = (k) => (e) => setS({ ...s, [k]: e.target.type === 'checkbox' ? e.target.checked : e.target.value })
  const printer = printers.find((p) => p.id === printerId)
  const caps = printer?.capabilities || {}
  const gi = gridInfo(lay.per_page, lay.orientation, Number(lay.margin) || 0, Number(lay.gap) || 0)

  if (!printers.length || !modes.length)
    return <div className="card">No printer or print mode has been assigned to your account yet. Ask your admin.</div>

  async function pick(f) {
    setFile(f || null); setCropped(null); setPreview(''); setErr('')
    if (!f) return
    if (type !== 'photos' && !/\.(pdf|docx?|xlsx?|pptx?|png|jpe?g|txt)$/i.test(f.name)) { setFile(null); return setErr('This file type is not supported. Use PDF, Word, Excel, PowerPoint, an image or a text file.') }
    if (type === 'booklet2') {
      setBk2Pages(null)
      const reject = (m) => { setFile(null); setErr(m) }
      try {
        const n = await countPages(f)
        if (n !== null && n !== 2) return reject(`This mode needs a file with exactly 2 pages. Your file has ${n} page${n === 1 ? '' : 's'}.`)
        setBk2Pages(n)
      } catch {
        if (/\.pdf$/i.test(f.name)) return reject('This PDF could not be read. Please choose another file.')
      }
    }
    if (type === 'photos') { if (!f.type.startsWith('image/')) return setErr('Please choose a photo (JPG, PNG or WebP).'); setCropFile(null); setCropping(true) }
  }
  function sniff(b) {
    const u = new Uint8Array(b)
    if (u[0] === 0xff && u[1] === 0xd8) return 'image/jpeg'
    if (u[0] === 0x89 && u[1] === 0x50) return 'image/png'
    if (u[0] === 0x47 && u[1] === 0x49) return 'image/gif'
    if (u[0] === 0x52 && u[1] === 0x49 && u[8] === 0x57) return 'image/webp'
    return null
  }
  async function fetchUrl() {
    setErr('')
    const link = urlText.trim()
    if (!/^https?:\/\//i.test(link)) return setErr('Paste a full link that starts with http:// or https://')
    setFetching(true)
    const { data, error } = await supabase.functions.invoke('fetch-image', { body: { url: link } })
    if (error) {
      setFetching(false); let m = error.message
      try { m = (await error.context.json()).error || m } catch { /* keep message */ }
      return setErr(m)
    }
    const type = sniff(await data.slice(0, 12).arrayBuffer())
    setFetching(false)
    if (!type) return setErr('That link did not return a picture we can use (JPG, PNG, WebP or GIF).')
    let name = 'picture'
    try { name = decodeURIComponent(new URL(link).pathname.split('/').filter(Boolean).pop() || 'picture').replace(/\.[a-z0-9]{2,5}$/i, '') } catch { /* default */ }
    const f = new File([data], `${name.slice(0, 60)}.${type.split('/')[1].replace('jpeg', 'jpg')}`, { type })
    setFile(f); setCropped(null); setPreview(''); setCropFile(null); setCropping(true)
  }
  function cropDone(blob) { setCropped(blob); setPreview(URL.createObjectURL(blob)); setCropFile(blob); setCropping(false) }

  const noDuplex = (type === 'booklet' || type === 'booklet2') && caps.duplex === false
  const badCopies = type === 'booklet2' && (!Number.isInteger(Number(s.copies)) || Number(s.copies) < 2 || Number(s.copies) % 2 !== 0)
  async function send(e) {
    e.preventDefault(); setErr('')
    if (!file) return setErr('Choose a file first.')
    if (type === 'photos' && !cropped) return setErr('Crop the photo first.')
    if (badCopies) return setErr('Enter an even number of copies (2, 4, 6 …) for the 2-page booklet.')
    let upload = file, settings
    if (type === 'photos') {
      upload = new File([cropped], file.name.replace(/\.\w+$/, '') + '.jpg', { type: 'image/jpeg' })
      settings = { ...defaults, color: s.color, scale: 'none', orientation: lay.orientation, layout: { type: 'photos', ...lay, copies: Number(lay.copies), margin: Number(lay.margin) || 0, gap: Number(lay.gap) || 0 } }
    } else if (type === 'booklet2') {
      settings = { ...defaults, color: s.color, copies: Number(s.copies), duplex: 'short-edge', scale: 'none', layout: { type: 'booklet2' } }
    } else if (type === 'booklet') {
      settings = { ...defaults, color: s.color, copies: Number(s.copies), duplex: 'short-edge', scale: 'none', layout: { type: 'booklet' } }
    } else settings = { ...s, copies: Number(s.copies), per_sheet: Number(s.per_sheet) }
    setBusy(true)
    const path = `${uid}/${crypto.randomUUID()}-${upload.name.replace(/[^\w.\-]+/g, '_')}`
    const up = await supabase.storage.from('print-files').upload(path, upload, { contentType: upload.type || undefined })
    if (up.error) { setBusy(false); return setErr(up.error.message) }
    const { error } = await supabase.rpc('submit_print_job', {
      p_printer_id: printerId, p_mode: mode, p_file_path: path, p_file_name: file.name,
      p_file_type: upload.type, p_file_size: upload.size, p_page_count: type === 'photos' ? Number(lay.copies) || 1 : type === 'booklet2' ? bk2Pages : pageCount, p_settings: settings, p_notes: notes || null,
    })
    setBusy(false)
    if (error) return setErr(error.message)
    done()
  }
  const sheets = Math.ceil((Number(lay.copies) || 1) / lay.per_page)
  const titles = { document: 'Print a document', photos: 'Print photos', booklet: 'Book print (A4 booklet)', booklet2: '2-page booklet (2 copies per sheet)' }
  return (
    <form onSubmit={send}>
      {cropping && file && <ImageEditor file={file} cellAspect={gi.aspect} onDone={cropDone} onCancel={() => { setCropping(false); if (!cropped) setFile(null) }} />}
      <h3 style={{ marginTop: 4 }}>{titles[type]}</h3>
      <div className="card">
        <label style={{ marginTop: 0 }}>{type === 'photos' ? 'Photo' : 'File'}</label>
        <DropZone file={file} onFile={pick} accept={type === 'photos' ? 'image/*' : undefined}
          hint={type === 'photos' ? 'JPG, PNG or WebP' : type === 'booklet2' ? 'PDF, Word, PowerPoint… with exactly 2 pages · max 20 MB' : 'PDF, Word, Excel, PowerPoint, image or text · max 20 MB'} />
        {type === 'photos' && <>
          <label>Or paste a picture link (we fetch the full-size image)</label>
          <div className="flex" style={{ flexWrap: 'nowrap' }}>
            <input placeholder="https://…" value={urlText} onChange={(e) => setUrlText(e.target.value)} />
            <button type="button" className="sec" style={{ flex: 'none' }} disabled={fetching || !urlText.trim()} onClick={fetchUrl}>{fetching ? 'Fetching…' : 'Fetch'}</button>
          </div></>}
        {type === 'booklet2' && <div className="muted" style={{ marginTop: 8 }}>For a file with exactly 2 pages (PDF, Word, PowerPoint and more). Pages are laid out 1 | 2 | 1 | 2 on one A4 sheet printed on both sides, so each sheet makes 2 copies. Cut the sheet in the middle, or fold it as a 4-page booklet.</div>}
        {type === 'booklet2' && file && bk2Pages === null && <div className="muted" style={{ marginTop: 6, color: '#8a5a00' }}>We can’t count the pages of this file type before printing. It must have exactly 2 pages, otherwise the print is rejected. To be sure, export it as a PDF first.</div>}
        {type === 'booklet' && <div className="muted" style={{ marginTop: 8 }}>Your file is arranged as a folded booklet on A4 sheets, printed on both sides. Fold the stack in half to read it like a book.</div>}
        {type === 'photos' && preview && <div className="flex" style={{ marginTop: 10 }}><img src={preview} alt="" style={{ height: 64, borderRadius: 10 }} />
          <button type="button" className="sec" onClick={() => setCropping(true)}>Edit photo</button></div>}
      </div>

      <div className="card">
        <div className="muted" style={{ fontWeight: 600, marginBottom: 6 }}>Print mode</div>
        <div className="chips">
          {modes.map((m) => <button type="button" key={m} className={`chip ${mode === m ? 'on' : ''}`} onClick={() => setMode(m)}><Icon n={MODE_ICON[m]} />{MODES[m].replace(' (needs approval)', '')}</button>)}
        </div>
        <div className="muted">{{ urgent: 'Sent to the printer straight away.', high_priority: 'Held for a short window so you can cancel, then printed.', normal: 'Waits for approval before printing.' }[mode]}</div>
        <label>Printer</label>
        <select value={printerId} onChange={(e) => setPrinterId(e.target.value)}>{printers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}</select>
        <div className="muted" style={{ marginTop: 6 }}><PrinterDot p={printer} />{printerText(printer)}</div>
        {!printerOnline(printer) && <div className="muted" style={{ color: '#8a5a00', marginTop: 4 }}>You can still send. Your print waits in the queue and starts when the printer is back.</div>}
      </div>

      <div className="card">
        {type === 'photos' && <>
          <div className="row">
            <div><label style={{ marginTop: 0 }}>Photos per A4 page</label><select value={lay.per_page} onChange={(e) => setLay({ ...lay, per_page: Number(e.target.value) })}>
              {[1, 2, 4, 6, 8].map((n) => <option key={n}>{n}</option>)}</select></div>
            <div><label style={{ marginTop: 0 }}>Total copies of the photo</label><input type="number" min="1" max="200" value={lay.copies} onChange={(e) => setLay({ ...lay, copies: e.target.value })} /></div>
            <div><label style={{ marginTop: 0 }}>Page orientation</label><select value={lay.orientation} onChange={(e) => setLay({ ...lay, orientation: e.target.value })}>
              <option value="portrait">Portrait</option><option value="landscape">Landscape</option></select></div>
            <div><label style={{ marginTop: 0 }}>Colour</label><select value={s.color} onChange={set('color')}><option value="bw">Black & white</option>{caps.color !== false && <option value="color">Colour</option>}</select></div>
          </div>
          <div className="row" style={{ marginTop: 10 }}>
            <div><label style={{ marginTop: 0 }}>How the photo fills each frame</label><select value={lay.fit} onChange={(e) => setLay({ ...lay, fit: e.target.value })}>
              <option value="contain">Fit inside (whole photo, white edges)</option><option value="cover">Fill (trim the edges)</option><option value="stretch">Stretch to fill (changes proportions)</option></select></div>
            <div><label style={{ marginTop: 0 }}>Page margin (mm)</label><input type="number" min="0" max="40" value={lay.margin} onChange={(e) => setLay({ ...lay, margin: e.target.value })} /></div>
            <div><label style={{ marginTop: 0 }}>Gap between photos (mm)</label><input type="number" min="0" max="40" value={lay.gap} onChange={(e) => setLay({ ...lay, gap: e.target.value })} /></div>
          </div>
          <label className="chk" style={{ marginTop: 10 }}><input type="checkbox" checked={lay.guides} onChange={(e) => setLay({ ...lay, guides: e.target.checked })} /> Print cut guides between photos</label>
          <div className="muted" style={{ marginTop: 6 }}>Preview · {Number(lay.copies) || 1} photo{(Number(lay.copies) || 1) > 1 ? 's' : ''}, {lay.per_page} per page → {sheets} A4 sheet{sheets > 1 ? 's' : ''} of paper (one-sided). Cropped and adjusted exactly as shown below.</div>
          <div className="sheet" style={{ width: gi.W > gi.H ? 260 : 190, aspectRatio: `${gi.W} / ${gi.H}`, gridTemplateColumns: `repeat(${gi.c},1fr)`, gridTemplateRows: `repeat(${gi.r},1fr)`,
            padding: (gi.m * (gi.W > gi.H ? 260 : 190)) / gi.W, gap: (gi.g * (gi.W > gi.H ? 260 : 190)) / gi.W }}>
            {Array.from({ length: lay.per_page }).map((_, i) => <div key={i}>{preview && i < (Number(lay.copies) || 1) && <img src={preview} alt="" style={{ objectFit: lay.fit === 'stretch' ? 'fill' : lay.fit }} />}</div>)}
          </div>
        </>}
        {type === 'booklet' && <div className="row">
          <div><label style={{ marginTop: 0 }}>Booklet copies</label><input type="number" min="1" max="200" value={s.copies} onChange={set('copies')} /></div>
          <div><label style={{ marginTop: 0 }}>Colour</label><select value={s.color} onChange={set('color')}><option value="bw">Black & white</option>{caps.color !== false && <option value="color">Colour</option>}</select></div>
          {noDuplex && <div className="err">This printer does not do double-sided printing, so Book print is not available on it.</div>}
        </div>}
        {type === 'booklet2' && <div className="row">
          <div><label style={{ marginTop: 0 }}>Number of copies (even numbers only)</label><input type="number" min="2" step="2" value={s.copies} onChange={set('copies')} />
            <div className="muted" style={{ marginTop: 4, color: badCopies ? '#b42318' : undefined }}>{badCopies ? 'Please enter an even number: 2, 4, 6 …' : `${Number(s.copies)} copies = ${Number(s.copies) / 2} A4 sheet${Number(s.copies) / 2 > 1 ? 's' : ''}, printed on both sides`}</div></div>
          <div><label style={{ marginTop: 0 }}>Colour</label><select value={s.color} onChange={set('color')}><option value="bw">Black & white</option>{caps.color !== false && <option value="color">Colour</option>}</select></div>
          {noDuplex && <div className="err">This printer does not do double-sided printing, so this mode is not available on it.</div>}
        </div>}
        {type === 'document' && <>
          <div className="row">
            <div><label style={{ marginTop: 0 }}>Copies</label><input type="number" min="1" max="500" value={s.copies} onChange={set('copies')} /></div>
            <div><label style={{ marginTop: 0 }}>Colour</label><select value={s.color} onChange={set('color')}>
              <option value="bw">Black & white</option>{caps.color !== false && <option value="color">Colour</option>}</select></div>
            <div><label style={{ marginTop: 0 }}>Sides</label><select value={s.duplex} onChange={set('duplex')}>
              <option value="one-sided">Single-sided</option>
              {caps.duplex !== false && <><option value="long-edge">Double-sided (long edge)</option><option value="short-edge">Double-sided (short edge)</option></>}</select></div>
            <div><label style={{ marginTop: 0 }}>Orientation</label><select value={s.orientation} onChange={set('orientation')}>
              <option value="auto">Automatic (recommended)</option><option value="portrait">Portrait</option><option value="landscape">Landscape</option></select></div>
            <div><label style={{ marginTop: 0 }}>Paper size</label><select value={s.paper} onChange={set('paper')}>
              {(caps.paper_sizes || ['A4']).map((x) => <option key={x}>{x}</option>)}</select></div>
            <div><label style={{ marginTop: 0 }}>Page range (blank = all)</label><input placeholder="e.g. 1-3,5" value={s.pages} onChange={set('pages')} /></div>
            <div><label style={{ marginTop: 0 }}>Pages per sheet</label><select value={s.per_sheet} onChange={set('per_sheet')}>
              {[1, 2, 4, 6, 9].map((n) => <option key={n}>{n}</option>)}</select></div>
            <div><label style={{ marginTop: 0 }}>Scaling</label><select value={s.scale} onChange={set('scale')}>
              <option value="fit">Fit to page</option><option value="shrink">Shrink only</option><option value="none">Actual size</option></select></div>
          </div>
          <label className="chk" style={{ marginTop: 12 }}><input type="checkbox" checked={s.collate} onChange={set('collate')} /> Collate copies</label>
        </>}
        <label>Note for approver / operator (optional)</label>
        <textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>
      {type !== 'photos' && <Preview type={type} file={file} s={s} onPages={setPageCount} knownPages={bk2Pages} />}
      {err && <div className="err">{err}</div>}
      <button className="pri" disabled={busy || noDuplex || badCopies}>{busy ? 'Sending…' : 'Send to print'}</button>
    </form>
  )
}

function Jobs({ mine, uid }) {
  const [jobs, setJobs] = useState([])
  const [now, setNow] = useState(Date.now())
  const [err, setErr] = useState('')
  const load = useCallback(async () => {
    let q = supabase.from('print_jobs').select('*, printers(name,last_seen_at,os_status)').order('created_at', { ascending: false }).limit(100)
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
  async function openFile(j) {
    const { data, error } = await supabase.storage.from('print-files').createSignedUrl(j.archive_path || j.file_path, 120)
    if (error) return setErr('This file is no longer stored.')
    window.open(data.signedUrl, '_blank')
  }
  const canCancel = (j) => (j.status === 'processing' && new Date(j.cancel_until) > now) || j.status === 'pending_approval'
  const left = (j) => { const s = Math.max(0, Math.round((new Date(j.cancel_until) - now) / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}` }
  return (
    <>
      {err && <div className="err">{err}</div>}
      {!jobs.length && <div className="card muted">No print orders yet.</div>}
      {jobs.map((j) => (
        <div className="card jobrow" key={j.id}>
          <Thumb job={j} />
          <div>
            <div className="flex" style={{ justifyContent: 'space-between', flexWrap: 'nowrap' }}><b style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{j.file_name}</b><Badge s={j.status} review={j.needs_review} /></div>
            <div className="muted">{j.printers?.name} · {MODES[j.mode]} · {describeSettings(j.settings)}</div>
            {['queued', 'ready_for_printing'].includes(j.status) && !printerOnline(j.printers) && <div className="muted" style={{ color: '#8a5a00' }}>Waiting for the printer to come online. It will print automatically.</div>}
            <div className="muted">Sent {fmt(j.created_at)}{j.completed_at ? ` · Finished ${fmt(j.completed_at)}` : ''}{j.review_note ? ` · ${j.review_note}` : ''}{j.error ? ` · Error: ${j.error}` : ''}</div>
            {(j.page_count || j.sheet_count) && <div className="muted">{j.page_count ? `${j.page_count} page${j.page_count > 1 ? 's' : ''}` : ''}{j.sheet_count ? ` · ${j.sheet_count} printed side${j.sheet_count > 1 ? 's' : ''} per copy` : ''}</div>}
            <div className="flex" style={{ marginTop: 8 }}>
              <button className="sec" onClick={() => openFile(j)}>Open file{j.archive_size ? ` (${fmtBytes(j.archive_size)})` : ''}</button>
              {canCancel(j) && mine && <>
                {j.status === 'processing' && <span className="muted">Cancel window closes in {left(j)}</span>}
                <button className="bad" onClick={() => cancel(j.id)}>Cancel print</button></>}
            </div>
            {j.needs_review && j.status === 'failed' && <div className="muted" style={{ color: '#8a5a00' }}>The admin is checking whether this printout came out. Please do not send it again yet.</div>}
            {j.status === 'printing_completed' && !j.archive_path && <div className="muted">Full-quality original kept until {new Date(new Date(j.completed_at).getTime() + 864e5).toLocaleString()}, then stored as a small history copy.</div>}
            {j.archive_size && j.file_size > j.archive_size && <div className="muted">Saved copy is {fmtBytes(j.archive_size)} (sent: {fmtBytes(j.file_size)})</div>}
          </div>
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
    const { data } = await supabase.storage.from('print-files').createSignedUrl(j.archive_path || j.file_path, 120)
    if (data) window.open(data.signedUrl, '_blank')
  }
  return (
    <>
      {err && <div className="err">{err}</div>}
      {!jobs.length && <div className="card muted">Nothing waiting for approval.</div>}
      {jobs.map((j) => (
        <div className="card" key={j.id}>
          <b>{j.file_name}</b>
          <div className="muted">{j.profiles?.full_name || j.profiles?.email} · {j.printers?.name} · {describeSettings(j.settings)} · {fmt(j.created_at)}</div>
          {j.notes && <div>{j.notes}</div>}
          <div className="flex" style={{ marginTop: 8 }}>
            <button className="sec" onClick={() => preview(j)}>Open file</button>
            <button className="pri" style={{ marginTop: 0, width: 'auto', padding: '8px 16px', fontSize: 13 }} onClick={() => review(j.id, true)}>Approve</button>
            <button className="bad" onClick={() => review(j.id, false)}>Reject</button>
          </div>
        </div>))}
    </>
  )
}

function Admin({ uid }) {
  const [sub, setSub] = useState('users')
  return (
    <>
      <Confirmations />
      <div className="flex" style={{ marginBottom: 12 }}>
        {['users', 'printers', 'history', 'analytics', 'announcements', 'branding', 'settings'].map((k) => (
          <button key={k} className={sub === k ? 'pri' : 'sec'} style={{ marginTop: 0, width: 'auto', padding: '8px 14px', fontSize: 13 }} onClick={() => setSub(k)}>{k}</button>))}
      </div>
      {sub === 'users' && <Users />}{sub === 'printers' && <Printers />}
      {sub === 'history' && <AdminHistory />}{sub === 'analytics' && <Analytics />}{sub === 'announcements' && <AdminAnnouncements uid={uid} />}{sub === 'branding' && <Branding />}{sub === 'settings' && <Settings />}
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
            <span className="flex"><span className="muted"><PrinterDot p={p} />{printerText(p)} · {p.system_name}</span>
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

const PRESETS = [['School green', '#143907', '#E38B2A'], ['Royal blue', '#1e3a8a', '#f59e0b'], ['Maroon', '#7f1d1d', '#eab308'],
  ['Teal', '#0f5c63', '#fb7185'], ['Purple', '#4c1d95', '#22c55e'], ['Charcoal', '#1f2937', '#14b8a6']]

function Branding() {
  const b = useBrand()
  const [snap] = useState(b)
  const [msg, setMsg] = useState('')
  const [busy, setBusy] = useState(false)
  const on = (k) => (e) => setBrand({ [k]: e.target.value })
  async function logo(e) {
    const f = e.target.files[0]; if (!f) return
    setMsg('Uploading logo…')
    const path = `${b.slug}/logo-${Date.now()}.${f.name.split('.').pop().toLowerCase()}`
    const { error } = await supabase.storage.from('brand-assets').upload(path, f, { contentType: f.type })
    if (error) return setMsg(error.message)
    setBrand({ logo: supabase.storage.from('brand-assets').getPublicUrl(path).data.publicUrl }); setMsg('Logo uploaded. Press Save to keep it.')
  }
  async function save() {
    const x = getBrand()
    if (!x.id) return setMsg('Could not find this brand in the database. Refresh and try again.')
    setBusy(true)
    const { data, error } = await supabase.from('brands').update({
      name: x.name, tagline: x.by || null, primary_color: x.color, logo_url: x.logo === '/logo.png' ? null : x.logo,
      theme: { accent: x.accent, radius: x.radius, font: x.font, hero_title: x.heroTitle, hero_text: x.heroText },
    }).eq('id', x.id).select('id')
    setBusy(false)
    if (error || !data?.length) return setMsg(error?.message || 'Not allowed: only admins can change branding.')
    setBrand({}, true); applyManifest(); setMsg('Saved. Everyone sees the new look the next time they open the app.')
  }
  return (
    <div className="card">
      <b>Branding for {b.slug.toUpperCase()}</b>
      <div className="muted">Changes show instantly on this screen. Press Save to apply them for everyone.</div>
      <label>Colour themes</label>
      <div className="chips">{PRESETS.map(([n, c, a]) => (
        <button type="button" key={n} className="chip" onClick={() => setBrand({ color: c, accent: a })}>
          <span style={{ display: 'flex', gap: 3, justifyContent: 'center', marginBottom: 6 }}><i style={{ width: 16, height: 16, borderRadius: 8, background: c }} /><i style={{ width: 16, height: 16, borderRadius: 8, background: a }} /></span>{n}</button>))}
      </div>
      <div className="row">
        <div><label>Main colour (header, buttons, bar)</label><input type="color" value={b.color} onChange={on('color')} style={{ height: 44, padding: 4 }} /></div>
        <div><label>Accent colour (highlights, print button)</label><input type="color" value={b.accent} onChange={on('accent')} style={{ height: 44, padding: 4 }} /></div>
      </div>
      <div className="row">
        <div><label>Corner style</label><select value={b.radius} onChange={on('radius')}><option value="small">Sharp</option><option value="medium">Soft</option><option value="large">Very round</option></select></div>
        <div><label>Font</label><select value={b.font} onChange={on('font')}>{Object.entries(FONTS).map(([k, v]) => <option key={k} value={k}>{v[0]}</option>)}</select></div>
      </div>
      <label>App name</label><input value={b.name} onChange={on('name')} />
      <label>Line under the name (e.g. By N K PUBLIC SCHOOL)</label><input value={b.by} onChange={on('by')} />
      <label>Home banner heading (Enter = new line)</label><textarea rows={2} value={b.heroTitle} onChange={on('heroTitle')} />
      <label>Home banner text</label><input value={b.heroText} onChange={on('heroText')} />
      <label>Logo (PNG, JPG or WebP, max 2 MB)</label>
      <div className="flex"><Logo brand={b} /><input type="file" accept="image/png,image/jpeg,image/webp" onChange={logo} style={{ flex: 1 }} />
        {b.logo !== '/logo.png' && <button type="button" className="sec" onClick={() => setBrand({ logo: '/logo.png' })}>Use default logo</button>}</div>
      {msg && <div className="muted" style={{ marginTop: 8 }}>{msg}</div>}
      <div className="flex" style={{ marginTop: 6 }}>
        <button className="pri" style={{ flex: 1 }} onClick={save} disabled={busy}>{busy ? 'Saving…' : 'Save branding'}</button>
        <button className="sec" style={{ marginTop: 16 }} onClick={() => { setBrand(snap); setMsg('Reverted.') }}>Undo changes</button>
      </div>
    </div>
  )
}
