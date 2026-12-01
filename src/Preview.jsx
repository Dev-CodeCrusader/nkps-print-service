import { useEffect, useRef, useState } from 'react'
import { openPdf, renderPage, parseRange, bookletPlan } from './preview.js'

const EMPTY = { kind: null, pages: null, thumbs: [], url: '', approx: false, err: '' }

export default function Preview({ type, file, s, onPages, knownPages }) {
  const [info, setInfo] = useState(EMPTY)
  const host = useRef(null)

  useEffect(() => {
    let dead = false
    setInfo(EMPTY); onPages?.(null)
    if (!file) return
    const name = file.name.toLowerCase()
    ;(async () => {
      try {
        if (file.type === 'application/pdf' || name.endsWith('.pdf')) {
          const doc = await openPdf(await file.arrayBuffer()); if (dead) return
          setInfo((i) => ({ ...i, kind: 'pdf', pages: doc.numPages })); onPages?.(doc.numPages)
          for (let n = 1; n <= Math.min(doc.numPages, 40); n++) {
            const url = await renderPage(doc, n, 150); if (dead) return
            setInfo((i) => ({ ...i, thumbs: [...i.thumbs, url] }))
          }
        } else if (file.type.startsWith('image/')) {
          setInfo((i) => ({ ...i, kind: 'image', pages: 1, url: URL.createObjectURL(file) })); onPages?.(1)
        } else if (name.endsWith('.docx')) {
          setInfo((i) => ({ ...i, kind: 'docx' }))
          const { renderAsync } = await import('docx-preview'); if (dead) return
          host.current.innerHTML = ''
          await renderAsync(await file.arrayBuffer(), host.current, null, { inWrapper: true, breakPages: true })
          const n = host.current.querySelectorAll('section.docx').length || 1
          if (!dead) { setInfo((i) => ({ ...i, pages: n, approx: true })); onPages?.(n) }
        } else setInfo((i) => ({ ...i, kind: 'other' }))
      } catch { if (!dead) setInfo((i) => ({ ...i, kind: 'other', err: 'A preview could not be made for this file. It can still be printed.' })) }
    })()
    return () => { dead = true }
  }, [file]) // eslint-disable-line

  if (!file) return null
  const total = type === 'booklet2' && knownPages ? knownPages : info.pages
  const copies = Number(s.copies) || 1
  const lines = []
  let selected = null
  if (type === 'booklet2') {
    if (total === 2) {
      lines.push('2 pages → 1 A4 sheet, printed on both sides, makes 2 copies (pages 1 | 2 | 1 | 2)')
      lines.push(`${copies} copies = ${copies / 2} sheet${copies / 2 > 1 ? 's' : ''} of paper in total`)
    } else if (total) lines.push(`⚠ This mode needs exactly 2 pages (this file has ${total}${info.approx ? ', approx.' : ''}).`)
    else lines.push('The page count is checked when printing. The file must have exactly 2 pages.')
  } else if (type === 'booklet') {
    if (total) {
      const plan = bookletPlan(total)
      lines.push(`${total} page${total > 1 ? 's' : ''}${info.approx ? ' (approx.)' : ''} → ${plan.sheets.length} A4 sheet${plan.sheets.length > 1 ? 's' : ''} printed on both sides`)
      if (plan.blanks) lines.push(`${plan.blanks} blank page${plan.blanks > 1 ? 's' : ''} added at the end to complete the booklet`)
      lines.push(`${copies} booklet${copies > 1 ? 's' : ''} = ${plan.sheets.length * copies} sheets of paper in total`)
    } else lines.push('The booklet layout is worked out when printing.')
  } else {
    const r = parseRange(s.pages, total)
    if (r.error) lines.push(`⚠ ${r.error}`)
    else {
      selected = r.pages
      const used = r.pages ? r.pages.length : total
      if (used) {
        const per = Number(s.per_sheet) || 1, sides = Math.ceil(used / per), paper = s.duplex === 'one-sided' ? sides : Math.ceil(sides / 2)
        lines.push(`Pages that will print: ${r.pages ? s.pages.replace(/\s/g, '') : 'all'} (${used} of ${total}${info.approx ? ', approx.' : ''})`)
        if (per > 1) lines.push(`${per} pages per side → ${sides} printed side${sides > 1 ? 's' : ''} per copy`)
        lines.push(`${copies} cop${copies > 1 ? 'ies' : 'y'} · ${s.duplex === 'one-sided' ? 'single' : 'double'}-sided → ${paper * copies} sheet${paper * copies > 1 ? 's' : ''} of paper in total`)
      } else if (r.unknown) lines.push(`Pages ${s.pages} will be printed. The page count is checked when printing.`)
      else lines.push('The page count is checked when printing.')
    }
  }
  const plan = type === 'booklet2' && total === 2 ? { sheets: [{ front: [2, 1], back: [2, 1] }], two: true } : type === 'booklet' && total ? bookletPlan(total) : null
  const T = (n) => (n && info.thumbs[n - 1] ? <img src={info.thumbs[n - 1]} alt="" /> : <span>{n || 'blank'}</span>)
  return (
    <div className="card">
      <b>Preview</b>
      <div style={{ margin: '6px 0' }}>{lines.map((l, i) => <div key={i} className="muted" style={{ color: l.startsWith('⚠') ? '#b42318' : undefined }}>{l}</div>)}</div>
      {info.err && <div className="muted">{info.err}</div>}
      {info.kind === 'pdf' && !plan && (
        <div className="hscroll">{info.thumbs.map((u, i) => (
          <div key={i} className="pg" style={{ opacity: !selected || selected.includes(i + 1) ? 1 : 0.28 }}><img src={u} alt="" /><small>{i + 1}</small></div>))}
          {info.pages > 40 && <div className="muted">Showing the first 40 pages</div>}</div>)}
      {info.kind === 'image' && <img src={info.url} alt="" style={{ maxHeight: 260, maxWidth: '100%', borderRadius: 10 }} />}
      {info.kind === 'other' && !info.err && <div className="muted">No picture preview for this file type before printing. The print summary above still applies, and the history shows a thumbnail once it is printed.</div>}
      <div ref={host} className="docxhost" style={{ display: info.kind === 'docx' && !plan ? 'block' : 'none' }} />
      {plan && (
        <div className="hscroll">{plan.sheets.map((sh, i) => (
          <div key={i} className="bk"><small>Sheet {i + 1}</small>
            <div className="side"><b>Front</b><div className="two">{sh.front.map((n, j) => <div key={j} className="pg mini">{T(n)}</div>)}</div></div>
            <div className="side"><b>Back</b><div className="two">{sh.back.map((n, j) => <div key={j} className="pg mini">{T(n)}</div>)}</div></div>
          </div>))}</div>)}
      {plan?.two && <div className="muted">✂ Cut along the middle fold line for 2 separate copies, or fold the sheet to make a 4-page booklet. Every sheet makes 2 copies.</div>}
      {info.kind === 'docx' && plan && <div className="muted">Word files are shown as page numbers; the exact layout is made when printing.</div>}
    </div>
  )
}
