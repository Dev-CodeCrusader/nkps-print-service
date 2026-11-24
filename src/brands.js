import { useSyncExternalStore } from 'react'
import { supabase } from './supabase.js'

// Built-in defaults (used until the database answers, and if it is unreachable).
const FALLBACK = {
  id: null, slug: 'nkps', name: 'NKPS Print Service', by: 'By N K PUBLIC SCHOOL',
  color: '#143907', accent: '#E38B2A', logo: '/logo.png', radius: 'large', font: 'jakarta',
  heroTitle: 'Print smarter.\nWait less.', heroText: 'Send documents, photos and booklets to the school printer.',
}
export const FONTS = {
  jakarta: ['Plus Jakarta Sans', 'Plus+Jakarta+Sans:wght@400;500;600;700;800'],
  inter: ['Inter', 'Inter:wght@400;500;600;700;800'],
  poppins: ['Poppins', 'Poppins:wght@400;500;600;700'],
  system: ['System default', null],
}
export const RADII = { small: 10, medium: 16, large: 22 }

let brand = (() => { try { return { ...FALLBACK, ...JSON.parse(localStorage.getItem('brand') || '{}') } } catch { return FALLBACK } })()
const subs = new Set()
export const getBrand = () => brand
export const useBrand = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f) }, getBrand)

function apply(b) {
  const r = document.documentElement.style
  r.setProperty('--brand', b.color); r.setProperty('--accent', b.accent)
  r.setProperty('--r', (RADII[b.radius] || 22) + 'px')
  const f = FONTS[b.font] || FONTS.jakarta
  r.setProperty('--font', f[1] ? `'${f[0]}',system-ui,sans-serif` : 'system-ui,-apple-system,Segoe UI,Roboto,sans-serif')
  if (f[1]) {
    let l = document.getElementById('brand-font')
    if (!l) { l = document.createElement('link'); l.id = 'brand-font'; l.rel = 'stylesheet'; document.head.appendChild(l) }
    l.href = `https://fonts.googleapis.com/css2?family=${f[1]}&display=swap`
  }
  document.title = b.name
  document.querySelector('meta[name=theme-color]')?.setAttribute('content', b.color)
}

export function setBrand(patch, persist = false) {
  brand = { ...brand, ...patch }; apply(brand)
  if (persist) { try { localStorage.setItem('brand', JSON.stringify(brand)) } catch { /* ignore */ } }
  subs.forEach((f) => f())
}

export function applyManifest(b = brand) {
  const m = { name: b.name, short_name: b.name, start_url: '/', display: 'standalone', background_color: '#ffffff', theme_color: b.color,
    icons: [{ src: new URL(b.logo, location.href).href, sizes: '512x512', type: 'image/png', purpose: 'any' }] }
  document.querySelectorAll('link[rel=manifest]').forEach((e) => e.remove())
  const l = document.createElement('link'); l.rel = 'manifest'
  l.href = URL.createObjectURL(new Blob([JSON.stringify(m)], { type: 'application/manifest+json' }))
  document.head.appendChild(l)
}

function fromRow(r) {
  const t = r.theme || {}
  return { id: r.id, slug: r.slug, name: r.name, by: r.tagline || '', color: r.primary_color || FALLBACK.color,
    accent: t.accent || FALLBACK.accent, logo: r.logo_url || '/logo.png', radius: t.radius || 'large', font: t.font || 'jakarta',
    heroTitle: t.hero_title || FALLBACK.heroTitle, heroText: t.hero_text || FALLBACK.heroText }
}

// Picks the brand whose domain matches this website; any other address (testing, previews) uses NKPS.
export async function loadBrand() {
  let { data } = await supabase.from('brands').select('*').eq('domain', location.hostname).maybeSingle()
  if (!data) ({ data } = await supabase.from('brands').select('*').eq('slug', 'nkps').maybeSingle())
  if (data) setBrand(fromRow(data), true)
  applyManifest()
}
