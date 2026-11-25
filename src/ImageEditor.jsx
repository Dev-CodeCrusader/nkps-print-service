import { useState, useRef, useEffect } from 'react'

const loadImg = (blob) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = URL.createObjectURL(blob) })
const rad = (d) => (d * Math.PI) / 180
const clamp = (x, a, b) => Math.min(Math.max(x, a), b)
const DEF = { rot: 0, fh: false, fv: false, zoom: 1, px: 0, py: 0, sx: 1, sy: 1, b: 100, c: 100, s: 100, bw: false }
const ASPECTS = [['Free', 'free'], ['Original', 'orig'], ['Layout cell', 'cell'], ['1:1', 1], ['3:4', 3 / 4], ['4:3', 4 / 3], ['2:3', 2 / 3], ['3:2', 3 / 2], ['Passport', 35 / 45]]
const HANDLES = { nw: [0, 0], n: [50, 0], ne: [100, 0], e: [100, 50], se: [100, 100], s: [50, 100], sw: [0, 100], w: [0, 50] }
const CURSOR = { nw: 'nwse-resize', se: 'nwse-resize', ne: 'nesw-resize', sw: 'nesw-resize', n: 'ns-resize', s: 'ns-resize', e: 'ew-resize', w: 'ew-resize' }

// same maths as the CSS filters used in the live preview
function applyAdjust(ctx, w, h, v) {
  if (v.b === 100 && v.c === 100 && v.s === 100 && !v.bw) return
  const d = ctx.getImageData(0, 0, w, h), p = d.data, B = v.b / 100, C = v.c / 100, S = v.s / 100
  for (let i = 0; i < p.length; i += 4) {
    let r = (p[i] / 255) * B, g = (p[i + 1] / 255) * B, b = (p[i + 2] / 255) * B
    r = (r - 0.5) * C + 0.5; g = (g - 0.5) * C + 0.5; b = (b - 0.5) * C + 0.5
    const l = 0.2126 * r + 0.7152 * g + 0.0722 * b
    r = l + (r - l) * S; g = l + (g - l) * S; b = l + (b - l) * S
    if (v.bw) { const y = 0.2126 * r + 0.7152 * g + 0.0722 * b; r = g = b = y }
    p[i] = clamp(r, 0, 1) * 255; p[i + 1] = clamp(g, 0, 1) * 255; p[i + 2] = clamp(b, 0, 1) * 255
  }
  ctx.putImageData(d, 0, 0)
}

const Rng = ({ label, value, min, max, step = 1, unit = '', onChange }) => (
  <div className="rng"><span>{label}</span>
    <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} />
    <span>{Math.round(value * 10) / 10}{unit}</span></div>
)

export default function ImageEditor({ file, cellAspect, onDone, onCancel }) {
  const box = useRef(null)
  const drag = useRef(null)
  const [size, setSize] = useState({ w: 320, h: 420 })
  const [ready, setReady] = useState(false)
  const [img, setImg] = useState(null)
  const [v, setV] = useState(DEF)
  const [crop, setCrop] = useState(null)
  const [lock, setLock] = useState(null)
  const [tab, setTab] = useState('crop')
  const [busy, setBusy] = useState(false)
  const [note, setNote] = useState('')

  useEffect(() => { let on = true; loadImg(file).then((i) => on && setImg(i)); return () => { on = false } }, [file])
  useEffect(() => {
    const el = box.current
    const measure = () => { setSize({ w: el.clientWidth, h: el.clientHeight }); setReady(true) }
    const ro = new ResizeObserver(measure); ro.observe(el); measure()
    return () => ro.disconnect()
  }, [])

  const iw = img?.naturalWidth || 1, ih = img?.naturalHeight || 1
  const base = 0.92 * Math.min(size.w / iw, size.h / ih)
  const sc = base * v.zoom
  const cx = size.w / 2 + v.px, cy = size.h / 2 + v.py

  function bboxOf(vv) {
    const s = base * vv.zoom, w = iw * s * vv.sx, h = ih * s * vv.sy, r = rad(vv.rot)
    const bw = Math.abs(w * Math.cos(r)) + Math.abs(h * Math.sin(r)), bh = Math.abs(w * Math.sin(r)) + Math.abs(h * Math.cos(r))
    const x = size.w / 2 + vv.px - bw / 2, y = size.h / 2 + vv.py - bh / 2
    const x0 = clamp(x, 0, size.w), y0 = clamp(y, 0, size.h), x1 = clamp(x + bw, 0, size.w), y1 = clamp(y + bh, 0, size.h)
    return { x: x0, y: y0, w: Math.max(40, x1 - x0), h: Math.max(40, y1 - y0) }
  }
  function refit(vv) { // zoom so the whole rotated photo fits the screen
    const r = rad(vv.rot), w = iw * vv.sx, h = ih * vv.sy
    const bw = Math.abs(w * Math.cos(r)) + Math.abs(h * Math.sin(r)), bh = Math.abs(w * Math.sin(r)) + Math.abs(h * Math.cos(r))
    return { ...vv, px: 0, py: 0, zoom: (0.92 * Math.min(size.w / bw, size.h / bh)) / base }
  }
  useEffect(() => { if (img && ready && !crop) setCrop(bboxOf(v)) }, [img, ready]) // eslint-disable-line

  const upd = (p) => setV((o) => ({ ...o, ...p }))
  function apply(next) { const f = refit(next); setV(f); setCrop(bboxOf(f)); setLock(null) }
  const rotate90 = (d) => apply({ ...v, rot: (Math.round(v.rot / 90) * 90 + d * 90 + 360) % 360 })

  function setAspect(a) {
    const L = a === 'free' ? null : a === 'orig' ? (Math.round(v.rot / 90) % 2 ? ih / iw : iw / ih) : a === 'cell' ? cellAspect : a
    setLock(L)
    if (L) { const w = Math.min(size.w * 0.92, size.h * 0.92 * L), h = w / L; setCrop({ x: (size.w - w) / 2, y: (size.h - h) / 2, w, h }) }
  }

  function down(e, type) {
    e.stopPropagation(); box.current.setPointerCapture(e.pointerId)
    drag.current = { type, x: e.clientX, y: e.clientY, crop: { ...crop }, px: v.px, py: v.py }
  }
  function move(e) {
    const d = drag.current; if (!d) return
    const dx = e.clientX - d.x, dy = e.clientY - d.y, s = d.crop, h = d.type
    if (h === 'pan') return upd({ px: d.px + dx, py: d.py + dy })
    if (h === 'move') return setCrop({ ...s, x: clamp(s.x + dx, 0, size.w - s.w), y: clamp(s.y + dy, 0, size.h - s.h) })
    if (lock && h.length === 2) {
      let w = h.includes('e') ? s.w + dx : s.w - dx
      const h2 = h.includes('s') ? s.h + dy : s.h - dy
      if (Math.abs(h2 - s.h) > Math.abs(w - s.w) / lock) w = h2 * lock
      const maxW = Math.min(h.includes('e') ? size.w - s.x : s.x + s.w, (h.includes('s') ? size.h - s.y : s.y + s.h) * lock)
      w = clamp(w, 30, maxW); const hh = w / lock
      return setCrop({ x: h.includes('e') ? s.x : s.x + s.w - w, y: h.includes('s') ? s.y : s.y + s.h - hh, w, h: hh })
    }
    let l = s.x, t = s.y, r = s.x + s.w, b = s.y + s.h
    if (h.includes('w')) l = clamp(s.x + dx, 0, r - 30)
    if (h.includes('e')) r = clamp(r + dx, l + 30, size.w)
    if (h.includes('n')) t = clamp(s.y + dy, 0, b - 30)
    if (h.includes('s')) b = clamp(b + dy, t + 30, size.h)
    setCrop({ x: l, y: t, w: r - l, h: b - t })
  }

  function stretchToFill() {
    const q = ((v.rot % 90) + 90) % 90
    if (q > 0.5 && q < 89.5) return setNote('Set the angle to 0°, 90°, 180° or 270° first.')
    const swap = Math.round(v.rot / 90) % 2 !== 0
    const sx = swap ? crop.h / (iw * sc) : crop.w / (iw * sc), sy = swap ? crop.w / (ih * sc) : crop.h / (ih * sc)
    setNote(''); upd({ sx, sy, px: crop.x + crop.w / 2 - size.w / 2, py: crop.y + crop.h / 2 - size.h / 2 })
  }

  async function finish() {
    setBusy(true)
    const m = Math.min(1 / sc, 6000 / Math.max(crop.w, crop.h), Math.sqrt(16e6 / (crop.w * crop.h))) // keep full resolution, within phone canvas limits
    const W = Math.max(1, Math.round(crop.w * m)), H = Math.max(1, Math.round(crop.h * m))
    const c = document.createElement('canvas'); c.width = W; c.height = H
    const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, W, H)
    x.scale(W / crop.w, H / crop.h); x.translate(-crop.x, -crop.y); x.translate(cx, cy); x.rotate(rad(v.rot))
    x.scale(v.fh ? -1 : 1, v.fv ? -1 : 1); x.scale(v.sx * sc, v.sy * sc); x.drawImage(img, -iw / 2, -ih / 2)
    x.setTransform(1, 0, 0, 1, 0, 0); applyAdjust(x, W, H, v)
    const enc = (q) => new Promise((r) => c.toBlob(r, 'image/jpeg', q))
    let b = await enc(0.98)
    for (const q of [0.95, 0.92, 0.88, 0.84]) { if (b.size <= 18 * 1024 * 1024) break; b = await enc(q) } // stay under the 20 MB upload limit
    onDone(b)
  }

  return (
    <div className="modal">
      <div ref={box} className="stage" style={{ overflow: 'hidden', touchAction: 'none' }}
        onPointerDown={(e) => down(e, 'pan')} onPointerMove={move} onPointerUp={() => (drag.current = null)} onPointerCancel={() => (drag.current = null)}
        onWheel={(e) => upd({ zoom: clamp(v.zoom * (e.deltaY < 0 ? 1.06 : 0.94), 0.2, 6) })}>
        {img && <img src={img.src} alt="" draggable={false} style={{ position: 'absolute', left: 0, top: 0, width: iw * sc, height: ih * sc, maxWidth: 'none', transformOrigin: '0 0', pointerEvents: 'none', userSelect: 'none',
          transform: `translate(${cx}px,${cy}px) rotate(${v.rot}deg) scale(${v.fh ? -1 : 1},${v.fv ? -1 : 1}) scale(${v.sx},${v.sy}) translate(-50%,-50%)`,
          filter: `brightness(${v.b}%) contrast(${v.c}%) saturate(${v.s}%) grayscale(${v.bw ? 1 : 0})` }} />}
        {crop && (
          <div onPointerDown={(e) => down(e, 'move')} style={{ position: 'absolute', left: crop.x, top: crop.y, width: crop.w, height: crop.h, cursor: 'move',
            boxShadow: '0 0 0 9999px rgba(0,0,0,.6)', border: '2px solid #fff',
            backgroundImage: 'linear-gradient(#fff5 1px,transparent 1px),linear-gradient(90deg,#fff5 1px,transparent 1px)', backgroundSize: '33.34% 33.34%' }}>
            {Object.entries(HANDLES).filter(([k]) => !lock || k.length === 2).map(([k, [hx, hy]]) => (
              <span key={k} onPointerDown={(e) => down(e, k)} style={{ position: 'absolute', left: `${hx}%`, top: `${hy}%`, width: 30, height: 30, marginLeft: -15, marginTop: -15, display: 'grid', placeItems: 'center', cursor: CURSOR[k], touchAction: 'none' }}>
                <i style={{ width: 13, height: 13, background: '#fff', borderRadius: 4, boxShadow: '0 0 0 2px var(--brand)' }} /></span>))}
          </div>)}
      </div>
      <div className="bar" style={{ maxHeight: '46vh', overflowY: 'auto' }}>
        <div className="seg" style={{ background: '#ffffff26' }}>
          {[['crop', 'Crop'], ['rotate', 'Rotate'], ['adjust', 'Adjust'], ['stretch', 'Stretch']].map(([k, l]) => (
            <button type="button" key={k} className={tab === k ? 'on' : ''} style={tab === k ? { background: '#fff', color: 'var(--brand)' } : { color: '#fff' }} onClick={() => setTab(k)}>{l}</button>))}
        </div>
        {tab === 'crop' && <>
          <div className="chips">{ASPECTS.map(([l, a]) => {
            const on = a === 'free' ? lock === null : lock !== null && Math.abs(lock - (a === 'orig' ? (Math.round(v.rot / 90) % 2 ? ih / iw : iw / ih) : a === 'cell' ? cellAspect : a)) < 0.001
            return <button type="button" key={l} className={`chip ${on ? 'on' : ''}`} style={on ? { background: '#fff', color: 'var(--brand)' } : {}} onClick={() => setAspect(a)}>{l}</button> })}</div>
          <div style={{ fontSize: 12, opacity: .85 }}>Drag the corners or edges to crop. Drag inside the frame to move it, drag outside to move the photo.</div>
          <button type="button" className="sec" style={{ marginTop: 8 }} onClick={() => { setLock(null); setCrop(bboxOf(v)) }}>Reset crop</button>
        </>}
        {tab === 'rotate' && <>
          <div className="flex" style={{ margin: '4px 0 6px' }}>
            <button type="button" className="sec" onClick={() => rotate90(-1)}>⟲ 90°</button>
            <button type="button" className="sec" onClick={() => rotate90(1)}>⟳ 90°</button>
            <button type="button" className="sec" onClick={() => apply({ ...v, fh: !v.fh })}>Flip ↔</button>
            <button type="button" className="sec" onClick={() => apply({ ...v, fv: !v.fv })}>Flip ↕</button>
          </div>
          <Rng label="Angle" value={v.rot > 180 ? v.rot - 360 : v.rot} min={-180} max={180} step={0.5} unit="°" onChange={(x) => upd({ rot: x })} />
          <Rng label="Zoom" value={Math.round(v.zoom * 100)} min={20} max={400} unit="%" onChange={(x) => upd({ zoom: x / 100 })} />
          <button type="button" className="sec" onClick={() => apply({ ...v, rot: 0, fh: false, fv: false, sx: 1, sy: 1 })}>Reset position</button>
        </>}
        {tab === 'adjust' && <>
          <Rng label="Brightness" value={v.b} min={40} max={160} unit="%" onChange={(x) => upd({ b: x })} />
          <Rng label="Contrast" value={v.c} min={40} max={160} unit="%" onChange={(x) => upd({ c: x })} />
          <Rng label="Colour" value={v.s} min={0} max={200} unit="%" onChange={(x) => upd({ s: x })} />
          <label className="chk" style={{ color: '#fff' }}><input type="checkbox" checked={v.bw} onChange={(e) => upd({ bw: e.target.checked })} /> Black & white</label>
          <div><button type="button" className="sec" onClick={() => upd({ b: 100, c: 100, s: 100, bw: false })}>Reset adjustments</button></div>
        </>}
        {tab === 'stretch' && <>
          <Rng label="Width" value={Math.round(v.sx * 100)} min={25} max={300} unit="%" onChange={(x) => upd({ sx: x / 100 })} />
          <Rng label="Height" value={Math.round(v.sy * 100)} min={25} max={300} unit="%" onChange={(x) => upd({ sy: x / 100 })} />
          <div className="flex"><button type="button" className="sec" onClick={stretchToFill}>Stretch to fill the frame</button>
            <button type="button" className="sec" onClick={() => upd({ sx: 1, sy: 1 })}>Reset stretch</button></div>
          {note && <div style={{ fontSize: 12, marginTop: 6 }}>{note}</div>}
          <div style={{ fontSize: 12, opacity: .85, marginTop: 6 }}>Stretching changes the photo's proportions so it exactly fills the frame. Areas outside the photo print white.</div>
        </>}
        <div className="flex sp" style={{ marginTop: 12 }}>
          <button type="button" className="sec" onClick={onCancel}>Cancel</button>
          <button type="button" className="pill" disabled={busy || !crop} onClick={finish}>{busy ? 'Working…' : 'Use this photo'}</button>
        </div>
      </div>
    </div>
  )
}
