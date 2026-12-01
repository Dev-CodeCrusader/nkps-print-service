import { useRef, useState } from 'react'
import { Icon } from './ui.jsx'
import { fmtBytes } from './preview.js'

// One area: drag & drop a file onto it, or click it (or press Enter) to browse.
export default function DropZone({ file, onFile, accept, hint }) {
  const ref = useRef(null)
  const [over, setOver] = useState(false)
  const [note, setNote] = useState('')
  const stop = (e) => { e.preventDefault(); e.stopPropagation() }
  function take(list) {
    const arr = [...(list || [])]
    if (!arr.length) return
    if (!arr[0].size) return setNote('That looks like a folder or an empty file. Please choose a file.')
    setNote(arr.length > 1 ? 'Only one file at a time, so the first one was used.' : '')
    onFile(arr[0])
  }
  return (
    <div>
      <div role="button" tabIndex={0} className={`drop ${over ? 'over' : ''} ${file ? 'has' : ''}`}
        onClick={() => ref.current.click()}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); ref.current.click() } }}
        onDragEnter={(e) => { stop(e); setOver(true) }}
        onDragOver={(e) => { stop(e); e.dataTransfer.dropEffect = 'copy'; setOver(true) }}
        onDragLeave={(e) => { stop(e); if (!e.currentTarget.contains(e.relatedTarget)) setOver(false) }}
        onDrop={(e) => { stop(e); setOver(false); take(e.dataTransfer.files) }}>
        <input ref={ref} type="file" accept={accept} hidden onChange={(e) => { take(e.target.files); e.target.value = '' }} />
        {file ? (
          <div className="dz-file">
            <span className="dz-ic"><Icon n="doc" /></span>
            <div style={{ minWidth: 0, flex: 1 }}>
              <b className="dz-name">{file.name}</b>
              <div className="muted">{fmtBytes(file.size)} · click or drop another file to replace it</div>
            </div>
            <button type="button" className="sec" onClick={(e) => { stop(e); setNote(''); onFile(null) }}>Remove</button>
          </div>
        ) : (
          <div className="dz-empty">
            <span className="dz-ic"><Icon n="upload" size={26} /></span>
            <b>{over ? 'Drop the file here' : 'Drag & drop a file here, or click to upload'}</b>
            <div className="muted">{hint}</div>
          </div>
        )}
      </div>
      {note && <div className="muted" style={{ color: '#8a5a00', marginTop: 6 }}>{note}</div>}
    </div>
  )
}
