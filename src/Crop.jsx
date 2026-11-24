import { useState, useMemo } from 'react'
import Cropper from 'react-easy-crop'

const load = (u) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = u })

async function exportCrop(url, px, rot) {
  const img = await load(url), r = (rot * Math.PI) / 180
  const sin = Math.abs(Math.sin(r)), cos = Math.abs(Math.cos(r))
  const bw = img.width * cos + img.height * sin, bh = img.width * sin + img.height * cos
  const c = document.createElement('canvas'); c.width = bw; c.height = bh
  const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, bw, bh)
  x.translate(bw / 2, bh / 2); x.rotate(r); x.translate(-img.width / 2, -img.height / 2); x.drawImage(img, 0, 0)
  const a = px || { x: 0, y: 0, width: bw, height: bh }
  const k = Math.min(1, 3200 / Math.max(a.width, a.height))
  const o = document.createElement('canvas'); o.width = Math.round(a.width * k); o.height = Math.round(a.height * k)
  o.getContext('2d').drawImage(c, a.x, a.y, a.width, a.height, 0, 0, o.width, o.height)
  return new Promise((res) => o.toBlob(res, 'image/jpeg', 0.92))
}

const PRESETS = [['Fit', null], ['1:1', 1], ['3:4', 3 / 4], ['4:3', 4 / 3], ['2:3', 2 / 3], ['3:2', 3 / 2], ['Passport', 35 / 45]]

export default function CropModal({ file, cellAspect, onDone, onCancel }) {
  const url = useMemo(() => URL.createObjectURL(file), [file])
  const [crop, setCrop] = useState({ x: 0, y: 0 })
  const [zoom, setZoom] = useState(1)
  const [rot, setRot] = useState(0)
  const [asp, setAsp] = useState(cellAspect)
  const [area, setArea] = useState(null)
  const [busy, setBusy] = useState(false)
  const finish = async (full) => { setBusy(true); onDone(await exportCrop(url, full ? null : area, rot)) }
  return (
    <div className="modal">
      <div className="stage">
        <Cropper image={url} crop={crop} zoom={zoom} rotation={rot} aspect={asp} onCropChange={setCrop} onZoomChange={setZoom}
          onCropComplete={(_a, px) => setArea(px)} />
      </div>
      <div className="bar">
        <div className="chips">
          {PRESETS.map(([l, v]) => {
            const val = v ?? cellAspect
            return <button type="button" key={l} className={`chip ${asp === val ? 'on' : ''}`} onClick={() => setAsp(val)}>{l === 'Fit' ? 'Fit to layout' : l}</button>
          })}
        </div>
        <div className="flex">
          <span style={{ fontSize: 12 }}>Zoom</span>
          <input type="range" min="1" max="4" step="0.05" value={zoom} onChange={(e) => setZoom(Number(e.target.value))} style={{ flex: 1 }} />
          <button type="button" className="sec" onClick={() => setRot((rot + 90) % 360)}>Rotate</button>
        </div>
        <div className="flex sp" style={{ marginTop: 10 }}>
          <button type="button" className="sec" onClick={onCancel}>Cancel</button>
          <button type="button" className="sec" disabled={busy} onClick={() => finish(true)}>Use whole photo</button>
          <button type="button" className="pill" disabled={busy || !area} onClick={() => finish(false)}>{busy ? 'Working…' : 'Crop & use'}</button>
        </div>
      </div>
    </div>
  )
}
