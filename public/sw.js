self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))
self.addEventListener('fetch', () => {})
self.addEventListener('push', (e) => {
  let d = {}
  try { d = e.data.json() } catch { /* plain text push */ }
  e.waitUntil(self.registration.showNotification(d.title || 'Important information', {
    body: d.body || '', icon: '/logo.png', badge: '/logo.png', tag: d.tag, data: { url: d.url || '/' },
  }))
})
self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  e.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    for (const c of list) if ('focus' in c) return c.focus()
    return self.clients.openWindow((e.notification.data && e.notification.data.url) || '/')
  }))
})
