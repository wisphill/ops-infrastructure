// Run on the OM origin so the OM session cookie stays first-party.
async function connect() {
  const params = new URLSearchParams(location.hash.slice(1))
  const email = params.get('email')
  history.replaceState(null, '', location.pathname)
  if (!email || !window.opener) throw new Error('Missing portal login')
  sessionStorage.removeItem('catalog-return-portal')
  const callback = new URL('/catalog-sso/callback.html', location.origin)
  // A stale session or a failed profile lookup can be recovered by signing in.
  try {
    const response = await fetch('/api/v1/auth/refresh', { method: 'POST', cache: 'no-store' })
    if (response.ok) {
      const { accessToken } = await response.json()
      if (accessToken) {
        const profile = await fetch('/api/v1/users/loggedInUser', {
          headers: { Authorization: 'Bearer ' + accessToken }, cache: 'no-store',
        })
        if (profile.ok) {
          const user = await profile.json()
          if (user.email?.toLowerCase() === email.toLowerCase()) {
            callback.hash = new URLSearchParams({ id_token: accessToken, email: user.email, name: user.name }).toString()
            location.replace(callback.href)
            return
          }
        }
      }
    }
  } catch {
    // Continue through the normal login flow if the session cannot be checked.
  }
  const login = new URL('/api/v1/auth/login', location.origin)
  login.searchParams.set('redirectUri', callback.href)
  if (params.get('mode') !== 'interactive') login.searchParams.set('prompt', 'none')
  location.replace(login.href)
}
connect().catch(() => {
  document.getElementById('status').textContent = 'Chưa kết nối được OpenMetadata. Đóng cửa sổ này và dùng nút đăng nhập lại trong catalog.'
})
