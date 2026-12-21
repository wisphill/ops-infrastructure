// Run on the OM origin so the OM session cookie stays first-party.
async function connect() {
  const params = new URLSearchParams(location.hash.slice(1))
  const email = params.get('email')
  history.replaceState(null, '', location.pathname)
  if (!email || !window.opener) throw new Error('Missing portal login')
  sessionStorage.removeItem('catalog-return-portal')
  const callback = new URL('/catalog-sso/callback.html', location.origin)
  // A VDP Catalog click starts a new OM login with the portal's current SSO identity.
  // The embedded page can still refresh a matching session on a page reload.
  const login = new URL('/api/v1/auth/login', location.origin)
  login.searchParams.set('redirectUri', callback.href)
  if (params.get('mode') !== 'interactive') login.searchParams.set('prompt', 'none')
  location.replace(login.href)
}
connect().catch(() => {
  document.getElementById('status').textContent = 'Chưa kết nối được OpenMetadata. Đóng cửa sổ này và dùng nút đăng nhập lại trong catalog.'
})
