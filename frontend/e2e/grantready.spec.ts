import { expect, test } from '@playwright/test'

test('full applicant grant compliance flow: register -> org -> wizard -> upload -> readiness report', async ({
  page,
}) => {
  const unique = Date.now()
  const email = `e2e_${unique}@nonprofit.org`

  await page.goto('/')
  await expect(page.getByText('Never miss a grant requirement again.')).toBeVisible()

  // Register
  await page.getByRole('link', { name: 'Get Started' }).click()
  await page.getByLabel('Full Name').fill('E2E Coordinator')
  await page.getByLabel('Work Email').fill(email)
  await page.getByLabel('Password').fill('StrongPass123!')
  await page.getByRole('button', { name: 'Create Account' }).click()

  await expect(page).toHaveURL(/\/onboarding/)

  // Organization setup
  await page.getByRole('link', { name: /Set Up Organization/i }).click()
  await page.getByLabel('Organization Name').fill(`Civic Arts ${unique}`)
  await page.getByLabel('Registration Number').fill(`REG-${unique}`)
  await page.getByLabel('Phone').fill('+1-555-0177')
  await page.getByLabel('Mailing Address').fill('500 Main Street, Portland, OR')
  await page.getByRole('button', { name: /Save Organization/i }).click()

  // 7-Step Wizard
  await expect(page).toHaveURL(/\/applications\/new/)
  await page.getByLabel('Application Workspace Name').fill('Youth Community Space')
  await page.getByRole('button', { name: /Save & Continue/i }).click()

  // Step 2: Project
  await page.getByLabel('Project Title').fill('Youth Digital Learning Space')
  await page
    .getByLabel('Project Description')
    .fill('Upgrading our neighborhood community hub for youth technology mentorship.')
  await page.getByRole('button', { name: /Save & Continue/i }).click()

  // Step 3: Venue (rented -> should trigger Venue Permission Letter)
  await page.getByLabel('Venue Type').selectOption('rented')
  await page.getByLabel('Venue Name').fill('Oakridge Annex')
  await page.getByLabel('Venue Address').fill('700 Oakridge Ave')
  await page.getByRole('button', { name: /Save & Continue/i }).click()

  // Step 4: Grant selection -> Run AI & Rule Analysis
  await page.getByRole('button', { name: /Run AI & Rule Analysis/i }).click()
  await expect(page.getByText('Venue Permission Letter')).toBeVisible()
  await page.getByRole('button', { name: /Continue to Document Upload/i }).click()

  // Step 6 -> Step 7 -> Readiness Report
  await page.getByRole('button', { name: /Continue to Final Review/i }).click()
  await page.getByRole('link', { name: /Open Readiness Report/i }).click()
  await expect(page.getByText('Application Readiness Report')).toBeVisible()
})
