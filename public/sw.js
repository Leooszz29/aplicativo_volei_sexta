const CACHE_NAME = 'volei-sexta-v3'
const APP_BASE_URL = self.registration.scope
const APP_SHELL = ['', 'index.html', 'manifest.json', 'logo.png', 'logo-192.png', 'logo-512.png']
  .map((path) => new URL(path, APP_BASE_URL).href)
const APP_SHELL_PATHS = new Set(APP_SHELL.map((url) => new URL(url).pathname))
const APP_ASSETS_PATH = new URL('assets/', APP_BASE_URL).pathname
const SERVICE_WORKER_PATH = new URL('sw.js', APP_BASE_URL).pathname

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) => cache.addAll(APP_SHELL)).then(() => self.skipWaiting()),
  )
})

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys()
      .then((keys) => Promise.all(keys.filter((key) => key !== CACHE_NAME).map((key) => caches.delete(key))))
      .then(() => self.clients.claim()),
  )
})

self.addEventListener('fetch', (event) => {
  const requestUrl = new URL(event.request.url)
  if (event.request.method !== 'GET' || requestUrl.origin !== self.location.origin) return
  const isAppAsset = APP_SHELL_PATHS.has(requestUrl.pathname)
    || requestUrl.pathname === SERVICE_WORKER_PATH
    || requestUrl.pathname.startsWith(APP_ASSETS_PATH)
  if (!isAppAsset) return

  event.respondWith(
    caches.match(event.request).then((cached) => {
      if (cached) return cached
      return fetch(event.request).then((response) => {
        if (response.ok && response.type === 'basic') {
          const copy = response.clone()
          event.waitUntil(caches.open(CACHE_NAME).then((cache) => cache.put(event.request, copy)))
        }
        return response
      })
    }),
  )
})
