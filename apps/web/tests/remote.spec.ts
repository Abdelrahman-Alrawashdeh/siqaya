import AxeBuilder from '@axe-core/playwright'
import {expect, test} from '@playwright/test'

// Needs scripts/e2e_remote.py --ui, which serves a throwaway real (non-demo) organization with a physical-style device.
const email = process.env.SIQAYA_TEST_REMOTE_EMAIL
const password = process.env.SIQAYA_TEST_REMOTE_PASSWORD
test.skip(!email || !password, 'Needs the throwaway remote-control stack (scripts/e2e_remote.py --ui)')
test.use({viewport:{width:1440,height:900}})

test('remote control: pulse, stop and emergency stop from the browser', async ({page}) => {
  test.setTimeout(120000)
  await page.goto('/auth/login')
  await page.getByLabel('Email').fill(email!)
  await page.getByLabel('Password',{exact:true}).fill(password!)
  await page.getByRole('button',{name:'Sign in'}).click()
  await expect(page.getByRole('heading',{name:'Workspace overview'})).toBeVisible()
  await page.getByRole('combobox',{name:'Device',exact:true}).selectOption('phys-a')

  await page.goto('/app/irrigation')
  const panel = page.getByRole('region',{name:'Remote control'})
  await expect(panel).toBeVisible()
  await expect(panel.getByText('Remote control enabled')).toBeVisible()
  const pulse = panel.getByRole('button',{name:'Start irrigation pulse'})
  await expect(pulse).toBeEnabled({timeout:30000})

  // a pulse asks for confirmation, then the device runs and reports it
  await pulse.click()
  const dialog = page.getByRole('dialog')
  await expect(dialog).toContainText('its own checks')
  await dialog.getByRole('button',{name:'Start pulse'}).click()
  const history = panel.getByRole('table')
  await expect(history.getByRole('row').filter({hasText:'Irrigation pulse'}).first()).toContainText(/completed/i,{timeout:30000})

  const accessibility = await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze()
  expect(accessibility.violations.map(item=>item.id+': '+item.nodes[0]?.target.join(' '))).toEqual([])

  // stop and emergency stop are immediate: no dialog in the way
  await panel.getByRole('button',{name:'Stop pump'}).click()
  await expect(history.getByRole('row').filter({hasText:'Stop'}).first()).toContainText(/completed/i,{timeout:30000})
  await panel.getByRole('button',{name:'Emergency stop'}).click()
  await expect(history.getByRole('row').filter({hasText:'Emergency stop'}).first()).toContainText(/completed/i,{timeout:30000})

  // afterwards the device reports the lockout and pulses are no longer offered
  await expect(panel.getByText(/emergency stop or a fault/)).toBeVisible({timeout:30000})
  await expect(pulse).toBeDisabled()
  await expect(panel.getByRole('button',{name:'Stop pump'})).toBeEnabled()
})

test('remote control is explained and translated in Arabic', async ({page}) => {
  await page.addInitScript(()=>localStorage.setItem('siqaya-locale','ar'))
  await page.goto('/auth/login')
  await page.getByLabel('Email').fill(email!)
  await page.getByLabel('Password',{exact:true}).fill(password!)
  await page.getByRole('button',{name:'Sign in'}).click()
  await expect(page.getByRole('heading',{level:1})).toBeVisible()
  await page.getByRole('combobox',{name:'الجهاز',exact:true}).selectOption('phys-b')
  await page.goto('/app/irrigation')
  const panel = page.getByRole('region',{name:'التحكم عن بُعد'})
  await expect(panel).toBeVisible()
  await expect(panel.getByText('التحكم عن بُعد متوقف',{exact:true}).first()).toBeVisible({timeout:30000})   // phys-b has remote control off
  await expect(panel.getByRole('button',{name:'بدء نبضة ري'})).toBeDisabled()
  await expect(panel.getByRole('button',{name:'إيقاف المضخة'})).toBeEnabled()
  await expect(panel.getByText(/REMOTE ON/)).toBeVisible()
  expect(await page.locator('html').getAttribute('dir')).toBe('rtl')
})
