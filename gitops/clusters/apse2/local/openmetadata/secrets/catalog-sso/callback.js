// This page and the receiving iframe are both served on the OpenMetadata origin.
const fragment = location.hash
history.replaceState(null, '', location.pathname)
const params = new URLSearchParams(fragment.slice(1))
const email = params.get('email')?.toLowerCase()
const portals = ['https://governance-portal.foolosophy.dev', 'http://localhost:5173']
const statusText = document.getElementById('status')
const returnPortal = sessionStorage.getItem('catalog-return-portal')
sessionStorage.removeItem('catalog-return-portal')
function notify(message) {
  for (const origin of portals) window.opener?.postMessage(message, origin)
}

if (self === top && portals.includes(returnPortal) && email && params.get('id_token')) {
  location.replace(new URL('/catalog', returnPortal).href)
} else if (!window.opener || !email || !params.get('id_token')) {
  notify('catalog-sso-error')
  statusText.textContent = 'Hãy mở lại catalog từ portal.'
} else {
  const interval = setInterval(() => notify('catalog-sso-ready'), 400)
  const timeout = setTimeout(() => {
    clearInterval(interval)
    window.removeEventListener('message', receive)
    notify('catalog-sso-error')
    statusText.textContent = 'Không kết nối được với portal. Hãy mở lại catalog.'
  }, 15000)
  function receive(event) {
    if (event.source !== window.opener || !portals.includes(event.origin) ||
        event.data?.type !== 'catalog-sso-connect') return
    clearInterval(interval)
    clearTimeout(timeout)
    window.removeEventListener('message', receive)
    if (event.data.email?.toLowerCase() !== email) {
      window.opener.postMessage('catalog-sso-account-mismatch', event.origin)
      statusText.textContent = 'Tài khoản đăng nhập catalog khác tài khoản portal. Hãy chọn cùng tài khoản.'
      return
    }
    for (let index = 0; index < window.opener.length; index++) {
      const frame = window.opener.frames[index]
      try {
        if (frame.location.origin !== location.origin || frame.location.pathname !== '/catalog-sso/waiting.html') continue
        frame.location.replace('/auth/callback' + fragment)
        window.opener.postMessage('catalog-sso-complete', event.origin)
        window.close()
        return
      } catch { /* Ignore unrelated frames. */ }
    }
    window.opener.postMessage('catalog-sso-error', event.origin)
    statusText.textContent = 'Không tìm thấy khung catalog. Hãy quay lại portal và thử lại.'
  }
  window.addEventListener('message', receive)
  notify('catalog-sso-ready')
}
