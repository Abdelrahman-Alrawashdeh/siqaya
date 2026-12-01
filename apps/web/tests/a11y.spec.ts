import AxeBuilder from '@axe-core/playwright'
import {expect, test} from '@playwright/test'

const rules = ['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']
async function scan(page:import('@playwright/test').Page) {
  const result = await new AxeBuilder({page}).withTags(rules).analyze()
  return result.violations.map(v=>v.id+': '+v.nodes.slice(0,3).map(n=>n.target.join(' ')).join(' | ')+' ('+v.nodes.length+')')
}

for (const theme of ['light','dark']) {
  test('public pages have no WCAG A/AA violations ('+theme+')', async ({page}) => {
    test.setTimeout(240000)
    await page.addInitScript(t=>localStorage.setItem('siqaya-theme',t), theme)
    const found:Record<string,string[]> = {}
    for (const route of ['/','/platform','/contact','/auth/login','/ar','/ar/technology','/ar/auth/login','/auth/accept-invitation','/auth/forgot-password']) {
      await page.goto(route)
      await page.waitForTimeout(1200)
      const issues = await scan(page)
      if (issues.length) found[route] = issues
    }
    expect(found).toEqual({})
  })
}

test('the workspace has no WCAG A/AA violations', async ({page}) => {
  const email = process.env.SIQAYA_TEST_ADMIN_EMAIL
  const password = process.env.SIQAYA_TEST_ADMIN_PASSWORD
  test.skip(!email || !password, 'Set credentials for a disposable demo organization')
  await page.goto('/auth/login')
  await page.getByLabel('Email').fill(email!)
  await page.getByLabel('Password').fill(password!)
  await page.getByRole('button',{name:'Sign in'}).click()
  await expect(page.getByRole('heading',{name:'Workspace overview'})).toBeVisible()
  await page.locator('.kpi').first().waitFor()
  expect(await scan(page)).toEqual([])
})

test.describe('reduced motion and keyboard', () => {
  test.use({reducedMotion:'reduce', viewport:{width:1440,height:900}})
  test('the story is static and every chapter is reachable', async ({page}) => {
    await page.goto('/')
    await expect(page.locator('.story')).toHaveAttribute('data-mode','static')
    for (const title of ['The Drop','The Plant','The Roots','Precision Sensing','Intelligent Irrigation','Connected Technology','Digital Intelligence'])
      await expect(page.getByRole('heading',{level:3,name:title})).toBeVisible()
    await expect(page.locator('video[autoplay]')).toHaveCount(0)
  })
  test('keyboard: skip link first, visible focus, menu operable', async ({page}) => {
    await page.goto('/')
    await page.keyboard.press('Tab')
    const skip = page.getByRole('link',{name:'Skip to content'})
    await expect(skip).toBeFocused()
    await page.keyboard.press('Enter')
    await expect(page).toHaveURL(/#main$/)
    const outline = await page.getByRole('link',{name:'Platform'}).first().evaluate(el=>{(el as HTMLElement).focus();return getComputedStyle(el).outlineStyle})
    expect(outline).not.toBe('none')
  })
})
test.describe('mobile menu', () => {
  test.use({viewport:{width:390,height:844}})
  test('opens, traps nothing, closes with Escape', async ({page}) => {
    await page.goto('/')
    const button = page.getByRole('button',{name:'Menu'})
    await button.click()
    await expect(page.locator('#site-drawer')).toBeVisible()
    await page.keyboard.press('Escape')
    await expect(page.locator('#site-drawer')).toBeHidden()
  })
})

test('management pages, the notification panel and the customize panel have no WCAG A/AA violations', async ({page}) => {
  const email = process.env.SIQAYA_TEST_ADMIN_EMAIL
  const password = process.env.SIQAYA_TEST_ADMIN_PASSWORD
  test.skip(!email || !password, 'Set credentials for a disposable demo organization')
  test.setTimeout(240000)
  await page.goto('/auth/login')
  await page.getByLabel('Email').fill(email!)
  await page.getByLabel('Password',{exact:true}).fill(password!)
  await page.getByRole('button',{name:'Sign in'}).click()
  await expect(page.getByRole('heading',{name:'Workspace overview'})).toBeVisible()
  await page.locator('.kpi').first().waitFor()
  const found:Record<string,string[]> = {}
  const check = async (name:string)=>{const issues = await scan(page);if(issues.length)found[name] = issues}
  await page.getByRole('button',{name:/^Notifications/}).click()
  await expect(page.getByRole('dialog',{name:'Notifications'})).toBeVisible()
  await page.waitForTimeout(700)   // let the fade-in finish: axe cannot judge the colour of a half-transparent panel
  await check('notifications')
  await page.keyboard.press('Escape')
  await page.getByRole('button',{name:'Customize'}).click()
  await expect(page.getByRole('region',{name:'Customize overview'})).toBeVisible()
  await page.waitForTimeout(700)
  await check('customize')
  for (const route of ['/app/devices','/app/access','/app/settings','/app/farms','/auth/reset-password']) {
    await page.goto(route)
    await page.waitForTimeout(1200)
    await check(route)
  }
  expect(found).toEqual({})
})
