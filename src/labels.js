export const MODES = { urgent: 'Urgent', high_priority: 'High priority', normal: 'Normal (approval)' }
export const STATUS = {
  pending_approval: 'Pending approval', processing: 'Processing', ready_for_printing: 'Ready for printing', queued: 'Queued',
  printing_started: 'Printing started', printing_completed: 'Printing completed', cancelled: 'Cancelled', rejected: 'Rejected', failed: 'Failed',
}
export const STATUS_COLOR = { printing_completed: '#16a34a', failed: '#dc2626', cancelled: '#94a3b8', rejected: '#f59e0b', pending_approval: '#eab308', processing: '#eab308', ready_for_printing: '#3b82f6', queued: '#3b82f6', printing_started: '#8b5cf6' }
export const TYPES = { document: 'Document', photos: 'Photo layout', booklet: 'Book print', booklet2: '2-page booklet' }
export const fmtDate = (d) => (d ? new Date(d).toLocaleString() : '')
export function fmtDur(s) {
  if (s == null) return '–'
  s = Math.round(s)
  if (s < 60) return `${s}s`
  if (s < 3600) return `${Math.round(s / 60)} min`
  return `${Math.floor(s / 3600)} h ${Math.round((s % 3600) / 60)} min`
}
