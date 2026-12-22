// v1.0.170: the admin's Paid courses switch. Off (the default) enrolling is free; on, it asks for the price first.
import { test, expect, fakePaidCourses } from './fixtures'

test('courses are free by default: enrolling asks for nothing', async ({ page, account }) => {
  const access = await (await account.api.get('/api/topics/html-css/access')).json()
  test.skip(!access.free, 'this copy has paid courses turned on')
  await page.goto('/learn/html-css')
  await page.getByRole('button', { name: 'Enroll in this course', exact: true }).click()
  await expect(page.getByText(/Enrolled since/)).toBeVisible()
  await expect(page.locator('.topic-hero')).not.toContainText('₹')
  await page.goto('/pass')
  await expect(page.getByRole('heading', { name: 'Every course is free right now' })).toBeVisible()
  await account.api.delete('/api/topics/html-css/enroll')
})

test('with prices on, enrolling asks for the amount, and module 1 can be tried free', async ({ page, account }) => {
  await fakePaidCourses(page, 'networking-security')
  await page.goto('/learn/networking-security')
  const enroll = page.getByRole('button', { name: 'Enroll in this course · ₹449' })
  await enroll.click()
  const dialog = page.getByRole('dialog', { name: /^Enroll in / })
  await expect(dialog).toContainText('₹449')
  await expect(dialog.getByRole('button', { name: /Pay/ })).toBeVisible()
  await page.keyboard.press('Escape')                                  // closing it enrolls nobody
  await expect(enroll).toBeVisible()
  await enroll.click()
  await dialog.getByRole('button', { name: 'Try module 1 free' }).click()
  await expect(page.getByText(/Enrolled since/)).toBeVisible()
  await expect(page.getByRole('button', { name: /Unlock full course · ₹449/ })).toBeVisible()
  await account.api.delete('/api/topics/networking-security/enroll')
})
