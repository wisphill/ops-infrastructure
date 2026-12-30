// Run with node --test tests/catalog-sso.test.mjs. These files are not served by nginx.
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { test } from 'node:test'
import { runInNewContext } from 'node:vm'

const session = readFileSync(new URL('../session.js', import.meta.url), 'utf8')
const callback = readFileSync(new URL('../callback.js', import.meta.url), 'utf8')
const portal = 'http://localhost:5173'
const origin = 'https://catalog.example.org'
const email = 'alice@example.org'

function page(hash) {
  const messages = []
  const redirects = []
  const attributes = { 'data-pending': 'true' }
  const main = { setAttribute: (key, value) => { attributes[key] = value } }
  const context = {
    URLSearchParams, URL, self: {}, top: {},
    location: { origin, hash, replace: url => redirects.push(url) },
    history: { replaceState() {} },
    document: { getElementById: () => ({ closest: () => main }) },
    sessionStorage: { getItem: () => null, removeItem() {} },
    parent: { postMessage: (data, target) => messages.push([data, target]) },
  }
  return { context, messages, redirects, attributes }
}

const token = { accessToken: 'test-value' }
for (const [name, refresh, profile, result] of [
  ['matching profile', token, { email: email.toUpperCase() }, 'ready'],
  ['other account', token, { email: 'bob@example.org' }, 'required'],
  ['no session', 401, null, 'required'],
  ['expired session', token, 403, 'required'],
  ['refresh unavailable', 503, null, 'error'],
  ['profile unavailable', token, 502, 'error'],
  ['missing access token', {}, null, 'error'],
]) {
  test(name, async () => {
    const { context, messages, redirects, attributes } = page('#' + new URLSearchParams({ email, portal, mode: 'embed' }))
    const calls = []
    context.fetch = async url => {
      calls.push(url)
      const response = calls.length === 1 ? refresh : profile
      return typeof response === 'number' ? { status: response, ok: false } : { ok: true, json: () => response }
    }
    await runInNewContext(session, context)
    assert.deepEqual(messages, [['catalog-session-' + result, portal]])
    assert.equal(calls.length, profile === null ? 1 : 2)
    assert.equal(redirects.length, result === 'ready' ? 1 : 0)
    if (result === 'error') assert.equal(attributes['data-pending'], 'false')
  })
}

function openCallback() {
  const { context, messages, redirects, attributes } = page('#' + new URLSearchParams({ email, id_token: 'test-value' }))
  const frame = { location: { ...context.location, pathname: '/catalog-sso/waiting.html' } }
  const opener = { ...context.parent, length: 1, frames: [frame] }
  let receive
  context.window = {
    opener, close() {},
    addEventListener: (_, handler) => { receive = handler },
    removeEventListener: () => { receive = undefined },
  }
  Object.assign(context, { setInterval() {}, clearInterval() {}, setTimeout() {}, clearTimeout() {} })
  runInNewContext(callback, context)
  messages.length = 0
  const send = (address, from = portal, source = opener) =>
    receive({ origin: from, source, data: { type: 'catalog-sso-connect', email: address } })
  return { messages, redirects, send, frame, attributes }
}

test('only hands a matching account to the waiting frame after a trusted handshake', () => {
  const { messages, redirects, send } = openCallback()
  send(email, 'https://other.example.org')
  send(email, portal, {})
  assert.equal(redirects.length, 0)
  send(email)
  assert.deepEqual(messages, [['catalog-sso-complete', portal]])
  assert.match(redirects[0], /^\/auth\/callback#/)
})

test('reports an account mismatch without passing credentials', () => {
  const { messages, redirects, send, attributes } = openCallback()
  send('other@example.org')
  assert.equal(attributes['data-pending'], 'false')
  assert.deepEqual(messages, [['catalog-sso-account-mismatch', portal]])
  assert.equal(redirects.length, 0)
})

test('reports a missing waiting frame immediately', () => {
  const { messages, redirects, send, frame } = openCallback()
  frame.location.pathname = '/other'
  send(email)
  assert.deepEqual(messages, [['catalog-sso-error', portal]])
  assert.equal(redirects.length, 0)
})
