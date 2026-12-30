const portals = ['https://governance-portal.foolosophy.dev', 'http://localhost:5173']
const params = new URLSearchParams(location.hash.slice(1))
const portal = params.get('portal')
// Network and server failures should retry the check, not start another OIDC login.
function canUseSession(response) {
  if (response.status === 401 || response.status === 403) {
    parent.postMessage('catalog-session-required', portal)
    return false
  }
  if (!response.ok) throw new Error()
  return true
}

async function connect() {
  history.replaceState(null, '', location.pathname)
  if (params.get('mode') === 'logout' && self !== top && portals.includes(portal)) {
    // A URL alone must never sign someone out. Require the trusted parent to confirm.
    window.addEventListener('message', function confirmLogout(event) {
      if (event.origin !== portal || event.source !== parent || event.data !== 'catalog-logout') return
      window.removeEventListener('message', confirmLogout)
      logout().then(
        () => parent.postMessage('catalog-logout-complete', portal),
        () => parent.postMessage('catalog-logout-failed', portal),
      )
    })
    parent.postMessage('catalog-logout-ready', portal)
    return
  }
  const email = params.get('email')?.toLowerCase()
  if (!portals.includes(portal) || !email) throw new Error()
  if (['login', 'interactive'].includes(params.get('mode')) && self === top) {
    sessionStorage.setItem('catalog-return-portal', portal)
    const login = new URL('/api/v1/auth/login', location.origin)
    login.searchParams.set('redirectUri', new URL('/catalog-sso/callback.html', location.origin).href)
    if (params.get('mode') === 'login') login.searchParams.set('prompt', 'none')
    location.replace(login.href)
    return
  }
  if (self === top || params.get('mode') !== 'embed') throw new Error()
  const response = await fetch('/api/v1/auth/refresh', { method: 'POST', cache: 'no-store' })
  if (!canUseSession(response)) return
  const { accessToken } = await response.json()
  if (!accessToken) throw new Error()
  const profile = await fetch('/api/v1/users/loggedInUser', { headers: { Authorization: 'Bearer ' + accessToken }, cache: 'no-store' })
  if (!canUseSession(profile)) return
  const user = await profile.json()
  if (user.email?.toLowerCase() !== email) {
    parent.postMessage('catalog-session-required', portal)
    return
  }
  parent.postMessage('catalog-session-ready', portal)
  location.replace('/auth/callback#' + new URLSearchParams({ id_token: accessToken, email: user.email, name: user.name }))
}
connect().catch(() => {
  if (self !== top && portals.includes(portal)) parent.postMessage('catalog-session-error', portal)
  const status = document.getElementById('status')
  status.closest('main')?.setAttribute('data-pending', 'false')
  status.textContent = 'Không thể kết nối với OpenMetadata. Vui lòng thử lại từ Portal.'
})


// Match OpenMetadata's ReauthGuard and SwTokenStorageUtils without deleting unrelated data.
async function clearCatalogTokens() {
  localStorage.setItem('om-signed-out-at', String(Date.now()))
  localStorage.removeItem('om-reauth')
  localStorage.removeItem('app_state')
  sessionStorage.removeItem('catalog-return-portal')
  if (!window.indexedDB) return
  await new Promise((resolve, reject) => {
    const request = indexedDB.open('AppDataStore')
    // Do not create an empty database when the OM worker has never stored tokens.
    request.onupgradeneeded = () => request.transaction.abort()
    request.onerror = () => request.error?.name === 'AbortError' ? resolve() : reject(request.error)
    request.onsuccess = () => {
      const db = request.result
      try {
        if (!db.objectStoreNames.contains('keyValueStore')) return resolve()
        const tx = db.transaction('keyValueStore', 'readwrite')
        tx.oncomplete = () => resolve()
        tx.onabort = () => reject(tx.error)
        tx.objectStore('keyValueStore').delete('app_state')
      } catch (error) {
        reject(error)
      } finally {
        db.close()
      }
    }
  })
}

async function logout() {
  const results = await Promise.allSettled([
    fetch('/api/v1/auth/logout', { method: 'POST', cache: 'no-store', redirect: 'manual' })
      .then(response => {
        // The OM OIDC handler redirects to /logout after revoking the session.
        if (response.type !== 'opaqueredirect' && !response.ok && response.status !== 401) throw new Error()
      }),
    clearCatalogTokens(),
  ])
  if (results.some(result => result.status === 'rejected')) throw new Error()
}
