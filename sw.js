// 서비스 워커 (2026-12-20): 휴대폰 알림을 받아 띄우고, 누르면 그 페이지를 연다.
// 보내는 쪽은 supabase/functions/send-push. 받는 내용은 { title, body, link } (link는 '/characters/…' 같은 사이트 안 주소).
// 사이트 파일을 미리 저장해 두는 일(캐시)은 하지 않는다.

self.addEventListener('install', () => self.skipWaiting())
self.addEventListener('activate', (e) => e.waitUntil(self.clients.claim()))

self.addEventListener('push', (e) => {
  let data = {}
  try {
    data = e.data ? e.data.json() : {}
  } catch {
    data = { body: e.data ? e.data.text() : '' }
  }
  e.waitUntil(
    self.registration.showNotification(data.title || '통합세계', {
      body: data.body || '새 알림이 있습니다.',
      icon: 'icon-192.png',
      badge: 'icon-192.png',
      data: { link: data.link || '/' },
    }),
  )
})

self.addEventListener('notificationclick', (e) => {
  e.notification.close()
  // 사이트는 HashRouter라 주소가 …/trpg-world-site/#/characters/… 꼴이다
  const url = new URL(self.registration.scope).href.replace(/\/?$/, '/') + '#' + (e.notification.data?.link || '/')
  e.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
      const open = list.find((c) => c.url.startsWith(self.registration.scope))
      if (open) {
        open.navigate(url)
        return open.focus()
      }
      return self.clients.openWindow(url)
    }),
  )
})
