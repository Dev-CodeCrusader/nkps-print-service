import { useState, useEffect } from 'react'

const P = {
  home: 'M3 11l9-8 9 8M5 10v10h5v-6h4v6h5V10',
  history: 'M3 12a9 9 0 1 0 3-6.7M3 4v5h5M12 8v5l3 2',
  printer: 'M7 9V3h10v6M7 17H5a2 2 0 0 1-2-2v-4a2 2 0 0 1 2-2h14a2 2 0 0 1 2 2v4a2 2 0 0 1-2 2h-2M7 14h10v7H7z',
  check: 'M20 6L9 17l-5-5',
  shield: 'M12 3l8 3v6c0 5-3.5 8-8 9-4.5-1-8-4-8-9V6z',
  user: 'M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8zM4 21a8 8 0 0 1 16 0',
  bolt: 'M13 2L4 14h7l-1 8 9-12h-7z',
  clock: 'M12 21a9 9 0 1 0 0-18 9 9 0 0 0 0 18zM12 7v5l3 2',
  doc: 'M14 3H7a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h10a2 2 0 0 0 2-2V8zM14 3v5h5M9 13h6M9 17h6',
  image: 'M4 5h16v14H4zM8.5 10a1.5 1.5 0 1 0 0-3 1.5 1.5 0 0 0 0 3zM4 17l5-5 4 4 3-3 4 4',
  book: 'M4 5a2 2 0 0 1 2-2h13v16H6a2 2 0 0 0-2 2zM4 19V5M8 7h7',
  hand: 'M12 3v18M3 12h18',
  upload: 'M12 16V4M7 9l5-5 5 5M4 20h16',
}
export const Icon = ({ n, size = 22, sw = 1.9 }) => (
  <svg width={size} height={size} viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={sw} strokeLinecap="round" strokeLinejoin="round"><path d={P[n]} /></svg>
)

export function Logo({ brand }) {
  const [bad, setBad] = useState(false)
  useEffect(() => setBad(false), [brand.logo])
  return <div className="logo">{bad ? <span>{brand.name[0]}</span> : <img src={brand.logo} alt="" onError={() => setBad(true)} />}</div>
}

export const printerOnline = (p) => !!p && p.os_status === 'online' && p.last_seen_at && Date.now() - new Date(p.last_seen_at) < 60000
export function printerText(p) {
  if (!p) return ''
  if (printerOnline(p)) return 'Online · ready to print'
  if (p.os_status === 'missing' && p.last_seen_at && Date.now() - new Date(p.last_seen_at) < 60000) return 'Printer not found on the print computer · jobs wait in queue'
  if (p.last_seen_at && Date.now() - new Date(p.last_seen_at) < 60000) return 'Printer offline · jobs wait in queue'
  return 'Print service offline · jobs wait in queue'
}
export const PrinterDot = ({ p }) => <span className={`dot ${printerOnline(p) ? 'on' : 'off'}`} />

export function describeSettings(s = {}) {
  const L = s.layout
  if (L?.type === 'photos') return `Photo layout · ${L.copies} photo${L.copies > 1 ? 's' : ''}, ${L.per_page} per A4 page${s.color === 'color' ? '' : ' · B&W'}`
  if (L?.type === 'booklet2') return `2-page booklet · ${s.copies} cop${s.copies > 1 ? 'ies' : 'y'} (${Math.ceil(s.copies / 2)} A4 sheet${Math.ceil(s.copies / 2) > 1 ? 's' : ''})${s.color === 'color' ? '' : ' · B&W'}`
  if (L?.type === 'booklet') return `Book print (A4 booklet) · ${s.copies} copy${s.copies > 1 ? 's' : ''}${s.color === 'color' ? '' : ' · B&W'}`
  return `${s.copies} copy · ${s.color === 'color' ? 'Colour' : 'B&W'} · ${s.duplex} · ${s.paper}${s.pages ? ` · pages ${s.pages}` : ''}`
}

export const HeroArt = () => (
  <svg viewBox="0 0 160 130" fill="none">
    <rect x="38" y="8" width="84" height="46" rx="6" style={{ fill: "#fff" }} opacity=".95" transform="rotate(-6 80 30)" />
    <rect x="22" y="48" width="116" height="48" rx="16" style={{ fill: "color-mix(in srgb, var(--brand) 70%, #000)" }} />
    <rect x="22" y="48" width="116" height="48" rx="16" style={{ stroke: "color-mix(in srgb, var(--accent) 60%, #fff)" }} strokeWidth="2" />
    <circle cx="122" cy="64" r="4" style={{ fill: "var(--accent)" }} />
    <rect x="40" y="82" width="80" height="40" rx="5" fill="#fff" />
    <path d="M52 96h56M52 106h40" style={{ stroke: "var(--accent)" }} strokeWidth="4" strokeLinecap="round" />
  </svg>
)
