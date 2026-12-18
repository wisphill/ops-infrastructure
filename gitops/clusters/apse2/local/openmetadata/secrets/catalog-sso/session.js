const portals = ['https://governance-portal.foolosophy.dev', 'http://localhost:5173']
async function connect() {
  const params = new URLSearchParams(location.hash.slice(1))
  history.replaceState(null, '', location.pathname)
  const portal = params.get('portal')
  const email = params.get('email')?.toLowerCase()
  if (!portals.includes(portal) || !email) throw new Error()
  if (params.get('mode') === 'login' && self === top) {
    sessionStorage.setItem('catalog-return-portal', portal)
    const login = new URL('/api/v1/auth/login', location.origin)
    login.searchParams.set('redirectUri', new URL('/catalog-sso/callback.html', location.origin).href)
    location.replace(login.href)
    return
  }
  if (self === top || params.get('mode') !== 'embed') throw new Error()
  const response = await fetch('/api/v1/auth/refresh', { method: 'POST', cache: 'no-store' })
  if (!response.ok) throw new Error()
  const { accessToken } = await response.json()
  const profile = await fetch('/api/v1/users/loggedInUser', { headers: { Authorization: 'Bearer ' + accessToken }, cache: 'no-store' })
  if (!profile.ok) throw new Error()
  const user = await profile.json()
  if (user.email?.toLowerCase() !== email) throw new Error()
  location.replace('/auth/callback#' + new URLSearchParams({ id_token: accessToken, email: user.email, name: user.name }))
}
connect().catch(() => {
  document.getElementById('status').textContent = 'Hãy chọn Kết nối ở Catalog và đăng nhập bằng cùng tài khoản Portal.'
})
