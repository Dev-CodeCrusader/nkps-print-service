import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase.js'
import { MODES, fmtDate } from './labels.js'
import { describeSettings } from './ui.jsx'

// Prints whose result is unclear. The admin checks the printer and says what really happened.
export default function Confirmations({ onChange }) {
  const [jobs, setJobs] = useState([])
  const [busy, setBusy] = useState('')
  const [err, setErr] = useState('')
  const load = useCallback(async () => {
    const { data } = await supabase.from('print_jobs').select('*, printers(name), profiles!print_jobs_user_id_fkey(full_name,email)')
      .eq('needs_review', true).order('created_at')
    setJobs(data || []); onChange?.((data || []).length)
  }, [onChange])
  useEffect(() => {
    load()
    const ch = supabase.channel('review-' + Math.random()).on('postgres_changes', { event: '*', schema: 'public', table: 'print_jobs' }, load).subscribe()
    return () => { supabase.removeChannel(ch) }
  }, [load])

  async function decide(j, printed) {
    const q = printed
      ? 'Did the printout come out correctly?\n\nOK = Yes, mark it as printed and continue with the next prints.'
      : 'Confirm that nothing (or nothing usable) was printed?\n\nOK = Send this print to the printer again.'
    if (!confirm(q)) return
    setBusy(j.id); setErr('')
    const { error } = await supabase.rpc('confirm_print_job', { p_job_id: j.id, p_printed: printed })
    setBusy(''); if (error) setErr(error.message); load()
  }
  if (!jobs.length) return null
  const paused = [...new Set(jobs.filter((j) => j.mode === 'normal').map((j) => j.printers?.name))]
  return (
    <div className="card" style={{ borderColor: '#f1b9b9', background: '#fff8f7' }}>
      <b style={{ color: '#b42318' }}>⚠ {jobs.length} print{jobs.length > 1 ? 's' : ''} need{jobs.length > 1 ? '' : 's'} your confirmation</b>
      <div className="muted" style={{ margin: '4px 0 8px' }}>
        Look at the printer and tell the system what really happened. A print is never sent again unless you choose “Retry”.
        {!!paused.length && <> <b>Normal-mode printing is paused on {paused.join(', ')}</b> until you decide. Urgent and High priority prints keep going.</>}
      </div>
      {err && <div className="err">{err}</div>}
      {jobs.map((j) => (
        <div key={j.id} style={{ borderTop: '1px solid var(--line)', paddingTop: 10, marginTop: 10 }}>
          <b>{j.file_name}</b>
          <div className="muted">{j.profiles?.full_name || j.profiles?.email} · {j.printers?.name} · {MODES[j.mode]} · {describeSettings(j.settings)}</div>
          <div className="muted">Sent {fmtDate(j.created_at)}{j.attempts ? ` · retried ${j.attempts} time${j.attempts > 1 ? 's' : ''}` : ''}</div>
          {j.error && <div className="err">{j.error}</div>}
          <div className="flex" style={{ marginTop: 8 }}>
            <button className="pri" style={{ marginTop: 0, width: 'auto', padding: '9px 14px', fontSize: 13 }} disabled={busy === j.id} onClick={() => decide(j, true)}>✔ Printed successfully, resume printing</button>
            <button className="bad" disabled={busy === j.id} onClick={() => decide(j, false)}>✖ Not printed, retry printing</button>
          </div>
        </div>))}
    </div>
  )
}
