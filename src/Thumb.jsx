import { useEffect, useRef, useState } from 'react'
import { supabase } from './supabase.js'
import { openPdf, renderPage } from './preview.js'

const cache = new Map()
const IMG = ['jpg', 'jpeg', 'png', 'webp', 'gif']

export default function Thumb({ job }) {
  const ref = useRef(null)
  const ext = (job.file_name.split('.').pop() || '').toLowerCase()
  const path = job.archive_path || job.file_path
  const can = !!job.archive_path || ext === 'pdf' || IMG.includes(ext)
  const key = job.id + (job.archive_path ? ':a' : '')
  const [src, setSrc] = useState(cache.get(key) || '')
  useEffect(() => {
    if (src || !can || !ref.current) return
    let dead = false
    const io = new IntersectionObserver(async ([e]) => {
      if (!e.isIntersecting) return
      io.disconnect()
      try {
        const { data, error } = await supabase.storage.from('print-files').download(path)
        if (error || dead) return
        const url = job.archive_path || ext === 'pdf' ? await renderPage(await openPdf(await data.arrayBuffer()), 1, 150) : URL.createObjectURL(data)
        cache.set(key, url); if (!dead) setSrc(url)
      } catch { /* keep the file-type tile */ }
    }, { rootMargin: '200px' })
    io.observe(ref.current)
    return () => { dead = true; io.disconnect() }
  }, [key]) // eslint-disable-line
  return <div ref={ref} className="thumb">{src ? <img src={src} alt="" /> : <span>{ext.slice(0, 4).toUpperCase()}</span>}</div>
}
