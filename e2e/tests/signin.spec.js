// Passkeys and two-step recovery codes, through the real pages. Each test has its own throwaway account (turning on
// two-step sign-in signs every other login out, which would break the shared test account), deleted at the end.
// Passkeys use Chromium's virtual authenticator: a platform passkey with the user "verified".
import { test as base, expect } from '@playwright/test'
import { createHmac, randomUUID } from 'node:crypto'

const test = base.extend({
  owner: async ({ playwright, baseURL }, use) => {
    const request = await playwright.request.newContext({ baseURL })
    const password = `E2e-${randomUUID()}`
    const email = `e2e-signin-${Date.now()}-${randomUUID().slice(0, 6)}@example.com`
    const res = await request.post('/api/auth/register', { data: { name: 'E2E Signin', email, password, adult: true } })
    expect(res.status(), await res.text()).toBe(201)
    const owner = { email, password, token: (await res.json()).access_token }
    await use(owner)
    // the newest login token (earlier ones may have been signed out)
    await request.delete('/api/auth/me', { headers: { Authorization: `Bearer ${owner.token}` }, data: { password, confirm: 'DELETE' } })
    await request.dispose()
  },
})

test.use({ viewport: { width: 1440, height: 900 } })

// what a real login leaves behind: the HttpOnly session cookie, and the page's note that it's signed in
async function signedIn(context, baseURL, token) {
  await context.addCookies([{ name: 'skillforge_session', value: token, url: new URL('/api/', baseURL).href, httpOnly: true, sameSite: 'Strict' }])
  await context.addInitScript(() => { if (!sessionStorage.getItem('__e2e')) { sessionStorage.setItem('__e2e', '1'); localStorage.setItem('skillforge.signedIn', '1') } })
}

// the session token of a page's browser, for cleaning up afterwards
const tokenOf = async (context) => (await context.cookies()).find((c) => c.name === 'skillforge_session')?.value

function totpNow(secret, at = Date.now()) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let bits = ''
  for (const ch of secret.replace(/[\s=]/g, '').toUpperCase()) bits += alphabet.indexOf(ch).toString(2).padStart(5, '0')
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)))
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 1000 / 30)))
  const h = createHmac('sha1', key).update(counter).digest()
  const o = h[h.length - 1] & 15
  return String(((h.readUInt32BE(o) & 0x7fffffff) % 1_000_000)).padStart(6, '0')
}

test('a passkey is added in Account settings and signs in from the login page', async ({ browser, baseURL: base, owner }) => {
  // passkeys belong to a site name, never an IP address: the same server at localhost
  const baseURL = base.replace('//127.0.0.1', '//localhost')
  const context = await browser.newContext({ baseURL })
  const page = await context.newPage()
  const cdp = await context.newCDPSession(page)
  await cdp.send('WebAuthn.enable')
  await cdp.send('WebAuthn.addVirtualAuthenticator', { options: {
    protocol: 'ctap2', transport: 'internal', hasResidentKey: true, hasUserVerification: true, isUserVerified: true,
    automaticPresenceSimulation: true } })
  await signedIn(context, baseURL, owner.token)

  await page.goto('/account#passkeys')
  const card = page.locator('#passkeys')
  await card.getByRole('button', { name: 'Add a passkey' }).click()
  await card.getByLabel('Password').fill(owner.password)
  await card.getByLabel('Name (optional)').fill('E2E virtual key')
  await card.getByRole('button', { name: 'Create passkey' }).click()
  await expect(card.getByText('Passkey added')).toBeVisible()
  await expect(card.getByText('E2E virtual key')).toBeVisible()

  // sign out, then back in with only the passkey
  await context.clearCookies()
  await page.evaluate(() => localStorage.removeItem('skillforge.signedIn'))
  await page.goto('/login')
  await page.getByRole('button', { name: 'Sign in with a passkey' }).click()
  await expect(page).toHaveURL(/\/$/)
  await expect(page.getByRole('heading', { level: 1 })).toBeVisible()
  owner.token = await tokenOf(context)
  await context.close()
})

test('two-step sign-in shows recovery codes once, and one signs in in place of an app code', async ({ browser, baseURL, owner }) => {
  const context = await browser.newContext()
  const page = await context.newPage()
  await signedIn(context, baseURL, owner.token)
  await page.goto('/account#two-step')
  const card = page.locator('#two-step')
  await card.getByLabel('Password').fill(owner.password)
  await card.getByRole('button', { name: 'Set up two-step sign-in' }).click()
  const secret = (await card.getByLabel('Setup key').textContent()).replace(/\s/g, '')
  await card.getByLabel('6-digit code from the app').fill(totpNow(secret))
  await card.getByRole('button', { name: 'Turn on' }).click()

  const codes = card.getByRole('region', { name: 'Recovery codes' }).locator('li code')
  await expect(codes).toHaveCount(10)
  const first = await codes.first().textContent()
  owner.token = await tokenOf(context)
  await card.getByRole('button', { name: "I've saved them" }).click()
  await expect(card.getByText('10 recovery codes left.')).toBeVisible()
  await context.close()

  // a fresh browser: password, then a recovery code instead of the app's code
  const fresh = await browser.newContext()
  const login = await fresh.newPage()
  await login.goto('/login')
  await login.getByLabel('Email').fill(owner.email)
  await login.getByLabel('Password').fill(owner.password)
  const submit = login.locator('form').getByRole('button', { name: 'Log in' })
  await submit.click()
  await login.getByLabel('Code from your authenticator app').fill(first)
  await submit.click()
  await expect(login).toHaveURL(/\/$/)
  owner.token = await tokenOf(fresh)
  await login.goto('/account#two-step')
  await expect(login.locator('#two-step').getByText('9 recovery codes left.')).toBeVisible()
  await fresh.close()
})
