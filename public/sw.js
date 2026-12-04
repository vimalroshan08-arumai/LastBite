const CACHE_NAME = 'lastbite-static-v1'
const DEVELOPMENT = new URL(self.location.href).searchParams.has('dev')
const APP_SHELL = ['/', '/manifest.webmanifest', '/icons/lastbite-192.png', '/icons/lastbite-512.png', '/lastbite.svg']

self.addEventListener('install', (event) => {
  event.waitUntil((async () => {
    if (!DEVELOPMENT) {
      const cache = await caches.open(CACHE_NAME)
      await cache.addAll(APP_SHELL)
    }
    await self.skipWaiting()
  })())
})

self.addEventListener('activate', (event) => {
  event.waitUntil((async () => {
    if (!DEVELOPMENT) {
      const keys = await caches.keys()
      await Promise.all(keys
        .filter((key) => key.startsWith('lastbite-static-') && key !== CACHE_NAME)
        .map((key) => caches.delete(key)))
    }
    await self.clients.claim()
  })())
})

self.addEventListener('fetch', (event) => {
  const request = event.request
  if (request.method !== 'GET') return

  const url = new URL(request.url)
  if (url.origin !== self.location.origin || url.pathname.startsWith('/api/')) return

  if (DEVELOPMENT) {
    event.respondWith(fetch(request))
    return
  }

  if (request.mode === 'navigate') {
    event.respondWith(fetch(request).then(async (response) => {
      if (response.ok) {
        const cache = await caches.open(CACHE_NAME)
        await cache.put('/', response.clone())
      }
      return response
    }).catch(async () => (await caches.match('/')) || Response.error()))
    return
  }

  if (['script', 'style', 'image', 'font'].includes(request.destination)) {
    event.respondWith(caches.match(request).then((cached) => cached || fetch(request).then(async (response) => {
      if (response.ok && response.type === 'basic') {
        const cache = await caches.open(CACHE_NAME)
        await cache.put(request, response.clone())
      }
      return response
    })))
  }
})
