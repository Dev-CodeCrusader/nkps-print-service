// Add one entry per brand/domain. Same web code serves all of them.
export const BRANDS = {
  'print-service.nkps.in': { slug:'nkps', name:'NKPS Print Service', color:'#1d4ed8' },
  'edubreeds': { slug:'edubreeds', name:'Edubreeds Print', color:'#059669' },
}
export function currentBrand() {
  const h = location.hostname
  const key = Object.keys(BRANDS).find(k => h === k || h.includes(k))
  return BRANDS[key] || BRANDS['print-service.nkps.in']
}
export function applyBrand(b) {
  document.title = b.name
  document.querySelector('meta[name=theme-color]').content = b.color
  document.documentElement.style.setProperty('--brand', b.color)
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 512 512'><rect width='512' height='512' rx='96' fill='${b.color}'/><text x='256' y='330' font-size='240' text-anchor='middle' fill='white' font-family='sans-serif' font-weight='700'>${b.name[0]}</text></svg>`
  const m = { name:b.name, short_name:b.name, start_url:'/', display:'standalone',
    background_color:'#ffffff', theme_color:b.color,
    icons:[{ src:'data:image/svg+xml,' + encodeURIComponent(svg), sizes:'512x512', type:'image/svg+xml' }] }
  const l = document.createElement('link'); l.rel = 'manifest'
  l.href = URL.createObjectURL(new Blob([JSON.stringify(m)], { type:'application/manifest+json' }))
  document.head.appendChild(l)
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(()=>{})
}
