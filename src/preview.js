// Helpers for previews and thumbnails. Heavy libraries load only when needed.
let pdfjs
async function lib() {
  if (!pdfjs) {
    const [l, w] = await Promise.all([import('pdfjs-dist'), import('pdfjs-dist/build/pdf.worker.min.js?url')])
    l.GlobalWorkerOptions.workerSrc = w.default
    pdfjs = l
  }
  return pdfjs
}
export async function openPdf(buf) { return (await lib()).getDocument({ data: new Uint8Array(buf) }).promise }
export async function renderPage(doc, n, width) {
  const p = await doc.getPage(n), v0 = p.getViewport({ scale: 1 }), v = p.getViewport({ scale: width / v0.width })
  const c = document.createElement('canvas'); c.width = Math.round(v.width); c.height = Math.round(v.height)
  const ctx = c.getContext('2d'); ctx.fillStyle = '#fff'; ctx.fillRect(0, 0, c.width, c.height)
  await p.render({ canvasContext: ctx, viewport: v }).promise
  return c.toDataURL('image/jpeg', 0.6)
}

// "1-3,5,8-" -> {pages:[1,2,3,5,8..total]} or {error}; empty text = all pages (pages:null)
export function parseRange(str, total) {
  if (!str || !str.trim()) return { pages: null }
  if (!total) return { pages: null, unknown: true }
  const out = []
  for (const part of str.replace(/\s/g, '').split(',').filter(Boolean)) {
    const m = part.match(/^(\d+)(?:-(\d*))?$/)
    if (!m) return { error: `"${part}" is not a valid page range` }
    const a = Number(m[1]), b = m[2] === undefined ? a : m[2] === '' ? total : Number(m[2])
    if (a < 1 || b < a || b > total) return { error: `"${part}" is outside the document (it has ${total} pages)` }
    for (let i = a; i <= b; i++) if (!out.includes(i)) out.push(i)
  }
  return { pages: out }
}

export function bookletPlan(n) {
  const P = Math.ceil(n / 4) * 4, pg = (i) => (i < n ? i + 1 : null), sheets = []
  for (let k = 0; k < P / 4; k++) sheets.push({ front: [pg(P - 1 - 2 * k), pg(2 * k)], back: [pg(2 * k + 1), pg(P - 2 - 2 * k)] })
  return { P, blanks: P - n, sheets }
}

export const fmtBytes = (b) => (b == null ? '' : b < 1024 ? `${b} B` : b < 1048576 ? `${Math.round(b / 1024)} KB` : `${(b / 1048576).toFixed(1)} MB`)
