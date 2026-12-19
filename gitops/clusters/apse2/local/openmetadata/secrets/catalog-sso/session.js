const portals = ['https://governance-portal.foolosophy.dev', 'http://localhost:5173']
const params = new URLSearchParams(location.hash.slice(1))
const portal = params.get('portal')
async function connect() {
  history.replaceState(null, '', location.pathname)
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
  if (response.status === 401 || response.status === 403) {
    parent.postMessage('catalog-session-required', portal)
    return
  }
  if (!response.ok) {
    parent.postMessage('catalog-session-required', portal)
    return
  }
  const { accessToken } = await response.json()
  const profile = await fetch('/api/v1/users/loggedInUser', { headers: { Authorization: 'Bearer ' + accessToken }, cache: 'no-store' })
  if (!profile.ok) {
    parent.postMessage('catalog-session-required', portal)
    return
  }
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
  document.getElementById('status').textContent = 'Chưa hoàn tất kết nối OpenMetadata.'
})
