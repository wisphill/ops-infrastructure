// Run on the OM origin so the OM session cookie stays first-party.
async function connect() {
  const params = new URLSearchParams(location.hash.slice(1))
  const email = params.get('email')
  history.replaceState(null, '', location.pathname)
  if (!email || !window.opener) throw new Error('Missing portal login')
  sessionStorage.removeItem('catalog-return-portal')
  const callback = new URL('/catalog-sso/callback.html', location.origin)
  const login = new URL('/api/v1/auth/login', location.origin)
  login.searchParams.set('redirectUri', callback.href)
  if (params.get('mode') !== 'interactive') login.searchParams.set('prompt', 'none')
  location.replace(login.href)
}
connect().catch(() => {
  const status = document.getElementById('status')
  status.closest('main')?.setAttribute('data-pending', 'false')
  status.textContent = 'Không thể kết nối với OpenMetadata. Hãy đóng cửa sổ này và đăng nhập lại từ Portal.'
})
