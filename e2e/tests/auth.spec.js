// Signing up, logging out and in through the real pages: the login lives in an HttpOnly cookie (never in
// localStorage), a logged-out token stops working, a token left by an older version is swapped for the cookie, and a
// cookie request that changes something needs the X-SkillForge header (CSRF).
import { test, expect } from '@playwright/test'
import { createHmac, randomUUID } from 'node:crypto'

const session = async (context) => (await context.cookies()).find((c) => c.name === 'skillforge_session')

test('sign up, log out, log in, and an old token is swapped for the cookie', async ({ browser, baseURL, playwright }) => {
  const email = `e2e-ui-${Date.now()}-${randomUUID().slice(0, 6)}@example.com`
  const password = `E2e-${randomUUID()}`
  const api = await playwright.request.newContext({ baseURL })
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  const problems = []
  page.on('pageerror', (e) => problems.push(e.message))
  let token
  try {
    await page.goto('/login')
    await page.getByRole('button', { name: 'Create account' }).first().click()
    await page.getByPlaceholder('Ada Lovelace').fill('E2E Sign-up')
    await page.getByPlaceholder('you@example.com').fill(email)
    await page.getByPlaceholder('At least 8 characters').fill(password)
    await page.getByRole('checkbox', { name: /18 or older/ }).check()
    await page.locator('form').getByRole('button', { name: 'Create account' }).click()
    await expect(page.getByRole('button', { name: 'Your account menu' })).toBeVisible()
    await expect(page).not.toHaveURL(/\/login/)
    // a brand-new account gets the first-visit tour (tests/v166.spec.js walks it); skip it here
    await expect(page.getByRole('dialog', { name: 'Welcome to SkillForge 👋' })).toBeVisible()
    await page.locator('.tour-card').getByRole('button', { name: 'Skip', exact: true }).click()
    await expect(page.locator('.tour')).toHaveCount(0)

    let cookie = await session(context)
    expect(cookie, 'the session cookie is set').toBeTruthy()
    expect(cookie.httpOnly).toBe(true)
    expect(cookie.sameSite).toBe('Strict')
    expect(cookie.path).toBe('/api')
    expect(await page.evaluate(() => Object.values(localStorage).some((v) => v.split('.').length === 3 && v.length > 100)),
      'no token in localStorage').toBe(false)

    // A cookie request that changes something, without the header a page of this site sends: refused.
    expect((await context.request.post('/api/auth/logout')).status()).toBe(403)
    expect((await context.request.get('/api/auth/me')).status()).toBe(200)

    // Log out from the avatar menu: the token stops working on the server too.
    const old = cookie.value
    await page.getByRole('button', { name: 'Your account menu' }).click()
    await page.getByRole('menuitem', { name: 'Log out' }).click()
    await expect(page).toHaveURL(/\/login/)
    await expect.poll(async () => (await api.get('/api/auth/me', { headers: { Authorization: `Bearer ${old}` } })).status()).toBe(401)

    // Log in again.
    await page.getByPlaceholder('you@example.com').fill(email)
    await page.getByPlaceholder('Your password').fill(password)
    await page.locator('form').getByRole('button', { name: 'Log in' }).click()
    await expect(page.getByRole('button', { name: 'Your account menu' })).toBeVisible()
    cookie = await session(context)
    expect(cookie.value).not.toBe(old)
    token = cookie.value

    // A browser that still has a token in localStorage from an older version: it is swapped for the cookie once.
    const legacy = (await (await api.post('/api/auth/login', { data: { email, password } })).json()).access_token
    const other = await browser.newContext({ viewport: { width: 1440, height: 900 } })
    const page2 = await other.newPage()
    page2.on('pageerror', (e) => problems.push(e.message))
    await page2.addInitScript((t) => { if (!sessionStorage.getItem('__e2e')) { sessionStorage.setItem('__e2e', '1'); localStorage.setItem('skillforge_token', t) } }, legacy)
    await page2.goto('/')
    await expect(page2.getByRole('button', { name: 'Your account menu' })).toBeVisible()
    expect(await session(other), 'the old token became a session cookie').toBeTruthy()
    expect(await page2.evaluate(() => localStorage.getItem('skillforge_token'))).toBeNull()
    await other.close()
  } finally {
    const t = token || (await session(context))?.value
    if (t) await api.delete('/api/auth/me', { headers: { Authorization: `Bearer ${t}` }, data: { password, confirm: 'DELETE' } })
    await context.close()
    await api.dispose()
  }
  expect(problems, 'the page logged errors').toEqual([])
})

/** The current 6-digit code for a base32 TOTP secret (RFC 6238), like an authenticator app shows. */
function totp(secret, at = Date.now()) {
  const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ234567'
  let bits = ''
  for (const ch of secret.replace(/\s|=/g, '').toUpperCase()) bits += alphabet.indexOf(ch).toString(2).padStart(5, '0')
  const key = Buffer.from(bits.match(/.{8}/g).map((b) => parseInt(b, 2)))
  const counter = Buffer.alloc(8)
  counter.writeBigUInt64BE(BigInt(Math.floor(at / 1000 / 30)))
  const mac = createHmac('sha1', key).update(counter).digest()
  const at4 = mac[mac.length - 1] & 0x0f
  return String((mac.readUInt32BE(at4) & 0x7fffffff) % 1_000_000).padStart(6, '0')
}

test('two-step sign-in is set up on the Account page and then asked for at login; devices are listed', async ({ browser, baseURL, playwright }) => {
  const email = `e2e-2fa-${Date.now()}-${randomUUID().slice(0, 6)}@example.com`
  const password = `E2e-${randomUUID()}`
  const api = await playwright.request.newContext({ baseURL })
  const token = (await (await api.post('/api/auth/register', { data: { name: 'E2E Two-step', email, password, adult: true } })).json()).access_token
  const context = await browser.newContext({ viewport: { width: 1440, height: 900 } })
  const page = await context.newPage()
  const problems = []
  page.on('pageerror', (e) => problems.push(e.message))
  let secret
  try {
    await page.goto('/login')
    await page.getByPlaceholder('you@example.com').fill(email)
    await page.getByPlaceholder('Your password').fill(password)
    await page.locator('form').getByRole('button', { name: 'Log in' }).click()
    await expect(page.getByRole('button', { name: 'Your account menu' })).toBeVisible()

    await page.goto('/account#security')
    const devices = page.locator('#devices')
    await expect(devices.getByText('this device')).toBeVisible()
    await expect(devices.locator('.device-row')).toHaveCount(2)              // the sign-up's API login too
    await devices.getByRole('button', { name: 'Sign out everywhere else' }).click()
    await expect(devices.locator('.device-row')).toHaveCount(1)
    expect((await api.get('/api/auth/me', { headers: { Authorization: `Bearer ${token}` } })).status()).toBe(401)

    const box = page.locator('#two-step')
    await box.getByLabel('Password').fill(password)
    await box.getByRole('button', { name: 'Set up two-step sign-in' }).click()
    await expect(box.getByRole('img', { name: /QR code/ })).toBeVisible()
    secret = (await box.getByLabel('Setup key').innerText()).replace(/\s/g, '')
    await box.getByLabel(/6-digit code/).fill(totp(secret))
    await box.getByRole('button', { name: 'Turn on' }).click()
    await expect(box.getByText('Two-step sign-in is on.')).toBeVisible()

    await page.getByRole('button', { name: 'Your account menu' }).click()
    await page.getByRole('menuitem', { name: 'Log out' }).click()
    await page.getByPlaceholder('you@example.com').fill(email)
    await page.getByPlaceholder('Your password').fill(password)
    await page.locator('form').getByRole('button', { name: 'Log in' }).click()
    const code = page.getByLabel('Code from your authenticator app')
    await expect(code).toBeVisible()
    await code.fill(totp(secret, Date.now() + 30_000))                         // the next step: the setup used this one
    await page.locator('form').getByRole('button', { name: 'Log in' }).click()
    await expect(page.getByRole('button', { name: 'Your account menu' })).toBeVisible()
  } finally {
    const t = (await session(context))?.value
    if (t) await api.delete('/api/auth/me', { headers: { Authorization: `Bearer ${t}` }, data: { password, confirm: 'DELETE' } })
    await context.close()
    await api.dispose()
  }
  expect(problems, 'the page logged errors').toEqual([])
})
