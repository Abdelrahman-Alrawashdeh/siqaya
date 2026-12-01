import {expect, test} from '@playwright/test'
import {mkdir} from 'node:fs/promises'

test('corporate pages and responsive sign-in navigation', async ({page}) => {
  const screenshots = process.env.SIQAYA_SCREENSHOTS
  if (screenshots) await mkdir(screenshots, {recursive:true})
  for (const [width,height] of [[1920,1080],[1440,900],[1280,800],[768,1024],[390,844]]) {
    await page.setViewportSize({width,height})
    await page.goto('/')
    await expect(page.getByRole('heading',{level:1})).toContainText('Intelligence in')
    const image = page.getByRole('img', {name:/Commercial greenhouse/})
    await expect.poll(()=>image.evaluate((node:HTMLImageElement)=>node.naturalWidth)).toBeGreaterThan(0)
    await image.evaluate((node:HTMLImageElement)=>node.decode())
    expect(await page.locator('body').evaluate(node=>node.scrollWidth)).toBeLessThanOrEqual(width)
    if (screenshots) await page.screenshot({path:screenshots+'/'+width+'x'+height+'.png'})
  }
  await page.setViewportSize({width:1440,height:900})
  await page.goto('/')
  const theme = page.locator('.site-actions').getByLabel('Color theme')
  await theme.selectOption('dark')
  await expect(page.locator('html')).toHaveAttribute('data-theme','dark')
  await page.reload()
  await expect(theme).toHaveValue('dark')
  await theme.selectOption('system')
  await expect(page.locator('html')).not.toHaveAttribute('data-theme')
  for (const route of ['/platform','/technology','/solutions','/sustainability','/about','/contact']) {
    await page.goto(route)
    await expect(page.getByRole('heading',{level:1})).toBeVisible()
  }
  await page.locator('header').getByRole('link',{name:'Sign in'}).click()
  await expect(page.getByLabel('Email')).toBeVisible()
  await expect(page.getByLabel('Password')).toBeVisible()
})

test('administrator creates inventory and sees its audit history', async ({page}) => {
  const email = process.env.SIQAYA_TEST_ADMIN_EMAIL
  const password = process.env.SIQAYA_TEST_ADMIN_PASSWORD
  test.skip(!email || !password, 'Set credentials for a disposable demo organization')

  await page.goto('/auth/login')
  await page.getByLabel('Email').fill(email!)
  await page.getByLabel('Password').fill(password!)
  await page.getByRole('button',{name:'Sign in'}).click()
  await expect(page.getByRole('heading',{name:'Workspace overview'})).toBeVisible()
  await expect(page.getByText(/^demo mode$/i)).toBeVisible()
  await page.goto('/app/farms')
  const farm = 'Browser QA farm '+Date.now()
  await page.getByLabel('Farm name').fill(farm)
  await page.getByRole('button',{name:'Add farm'}).click()
  await expect(page.getByRole('heading',{name:farm})).toBeVisible()
  await page.getByRole('combobox',{name:'Farm',exact:true}).selectOption({label:farm})
  const zone = 'Browser QA zone '+Date.now()
  await page.getByLabel('Zone name').fill(zone)
  await page.getByRole('button',{name:'Add zone'}).click()
  await page.goto('/app/audit')
  const history = page.getByRole('article').filter({has:page.getByRole('heading',{name:'Audit history'})}).getByRole('table')
  await expect(history.getByRole('row').filter({hasText:farm})).toContainText('Created farm')
  await expect(history.getByRole('row').filter({hasText:zone})).toContainText('Created zone')
  await page.reload()
  await expect(history.getByRole('row').filter({hasText:zone})).toContainText('Created zone')
})

test('public Arabic routes maintain RTL across navigation', async ({page}) => {
  await page.setViewportSize({width:390,height:844})
  await page.goto('/')
  await page.getByRole('link',{name:'العربية',exact:true}).click()
  await expect(page.locator('html')).toHaveAttribute('lang','ar')
  await expect(page.locator('html')).toHaveAttribute('dir','rtl')
  await expect(page.getByRole('heading',{level:1})).toHaveText('ذكاء في كل قطرة.')
  expect(await page.locator('body').evaluate(node=>node.scrollWidth)).toBeLessThanOrEqual(390)
  await page.getByRole('button',{name:'القائمة'}).click()
  await page.getByRole('navigation').getByRole('link',{name:'التقنية',exact:true}).click()
  await expect(page.getByRole('heading',{level:1})).toHaveText('الزراعة الدقيقة تبدأ من التربة')
  await page.getByRole('link',{name:'English',exact:true}).click()
  await expect(page.locator('html')).toHaveAttribute('lang','en')
  await expect(page.locator('html')).not.toHaveAttribute('dir')
  await expect(page.getByRole('heading',{level:1})).toHaveText('Intelligence begins at the soil.')
  await page.getByRole('link',{name:'العربية',exact:true}).click()
  await page.getByRole('button',{name:'القائمة'}).click()
  await page.locator('#site-drawer').getByRole('link',{name:'تسجيل الدخول',exact:true}).click()
  await expect(page.locator('html')).toHaveAttribute('dir','rtl')
  await expect(page.getByLabel('البريد الإلكتروني')).toHaveAttribute('dir','ltr')
  await expect(page.getByLabel('كلمة المرور')).toBeVisible()
  await expect(page.getByRole('button',{name:'تسجيل الدخول'})).toBeVisible()
})

test('administrator can assign a custom organization role', async ({page}) => {
  const email = process.env.SIQAYA_TEST_ADMIN_EMAIL
  const password = process.env.SIQAYA_TEST_ADMIN_PASSWORD
  const viewer = process.env.SIQAYA_TEST_VIEWER_EMAIL
  test.skip(!email || !password || !viewer, 'Set disposable demo administrator and viewer accounts')

  await page.goto('/auth/login')
  await page.getByLabel('Email').fill(email!)
  await page.getByLabel('Password').fill(password!)
  await page.getByRole('button',{name:'Sign in'}).click()
  await expect(page.getByText(/^demo mode$/i)).toBeVisible()
  await page.goto('/app/access')
  const access = page.getByRole('article').filter({has:page.getByRole('heading',{name:'Organization access'})})
  const roleName = 'Browser QA auditor '+Date.now()
  await access.getByLabel('Role name').fill(roleName)
  await access.getByRole('checkbox',{name:'View audit history'}).check()
  await access.getByRole('button',{name:'Create role'}).click()
  const member = access.getByRole('row').filter({hasText:viewer!})
  const selector = member.getByRole('combobox')
  await expect(selector.getByRole('option',{name:roleName})).toHaveCount(1)
  await selector.selectOption({label:roleName})
  await member.getByRole('button',{name:'Save role'}).click()
  await expect(selector.locator('option:checked')).toHaveText(roleName)
  await page.reload()
  await expect(selector.locator('option:checked')).toHaveText(roleName)
  await access.getByRole('button',{name:'Edit '+roleName}).click()
  await expect(access.getByLabel('Role name')).toHaveValue(roleName)
  await access.getByLabel('Role name').fill(roleName+' updated')
  await access.getByRole('button',{name:'Update role'}).click()
  await expect(selector.locator('option:checked')).toHaveText(roleName+' updated')
  await selector.selectOption({label:'Viewer'})
  await member.getByRole('button',{name:'Save role'}).click()
  await page.goto('/app/audit')
  const audit = page.getByRole('article').filter({has:page.getByRole('heading',{name:'Audit history'})})
  await expect(audit.getByText('Restored viewer access',{exact:true}).first()).toBeVisible()
})

test('every operational page works with the selected device', async ({page}) => {
  const email = process.env.SIQAYA_TEST_ADMIN_EMAIL
  const password = process.env.SIQAYA_TEST_ADMIN_PASSWORD
  const device = process.env.SIQAYA_TEST_REPORT_DEVICE
  test.skip(!email || !password || !device, 'Set a disposable demo account and device')
  await page.goto('/auth/login')
  await page.getByLabel('Email').fill(email!)
  await page.getByLabel('Password').fill(password!)
  await page.getByRole('button',{name:'Sign in'}).click()
  await expect(page.getByRole('heading',{name:'Workspace overview'})).toBeVisible()
  await page.getByRole('combobox',{name:'Device',exact:true}).selectOption(device!)

  await page.goto('/app/irrigation')
  await expect(page.getByRole('region',{name:'Reported irrigation status'})).toBeVisible()
  const controls = page.getByRole('region',{name:'Demo irrigation commands'})
  await expect(controls.getByLabel('Duration (seconds)')).toHaveAttribute('max','10')
  await controls.getByRole('combobox',{name:'Simulator command'}).selectOption('emergency_stop')
  await expect(controls.getByLabel('Duration (seconds)')).toHaveCount(0)

  await page.goto('/app/twin')
  const twin = page.getByRole('region',{name:'Irrigation digital twin'})
  const scene = twin.locator('canvas')
  const fallback = twin.getByText('3D view unavailable. Device readings are listed above.',{exact:true})
  await expect(scene.or(fallback)).toBeVisible()
  if (process.env.SIQAYA_TEST_SOFTWARE_WEBGL==='true') await expect(scene).toBeVisible()
  if (await scene.isVisible()) {
    const screenshots = process.env.SIQAYA_SCREENSHOTS
    if (screenshots) await twin.screenshot({path:screenshots+'/irrigation-twin.png'})
    await twin.getByRole('button',{name:'Reset 3D view'}).click()
  }
  await twin.getByRole('button',{name:'Hide 3D view'}).click()
  await expect(scene).toHaveCount(0)

  await page.goto('/app/analytics')
  const analytics = page.getByRole('region',{name:'Historical analytics'})
  await analytics.getByRole('combobox',{name:'Period'}).selectOption('720')
  await analytics.getByText('View data table',{exact:true}).click()
  await expect(analytics.getByRole('row')).toHaveCount(31)

  await page.goto('/app/alerts')
  const alerts = page.getByRole('region',{name:'Device alerts'})
  await expect(alerts.getByRole('heading',{name:'Device alerts'})).toBeVisible()
  const acknowledge = alerts.getByRole('button',{name:'Acknowledge'})
  if (await acknowledge.isVisible()) {
    await acknowledge.click()
    await expect(alerts.getByText('Acknowledged',{exact:true})).toBeVisible()
  }

  await page.goto('/app/reports')
  const reports = page.getByRole('region',{name:'Telemetry reports'})
  await reports.getByLabel('From').fill('2026-11-21')
  await reports.getByLabel('Through').fill('2026-11-21')
  for (const [label,extension] of [['Download CSV','csv'],['Download Excel','xlsx'],['Download PDF summary','pdf']]) {
    const link = reports.getByRole('link',{name:label})
    await expect(link).toHaveAttribute('href',new RegExp('start=2026-11-21.*end=2026-11-22'))
    const downloadEvent = page.waitForEvent('download')
    await link.click()
    const download = await downloadEvent
    expect(download.suggestedFilename()).toBe('siqaya-telemetry.'+extension)
    expect(await download.failure()).toBeNull()
  }
})

test('the sidebar navigates between separate pages', async ({page}) => {
  const email = process.env.SIQAYA_TEST_ADMIN_EMAIL
  const password = process.env.SIQAYA_TEST_ADMIN_PASSWORD
  test.skip(!email || !password, 'Set credentials for a disposable demo organization')
  await page.goto('/auth/login')
  await page.getByLabel('Email').fill(email!)
  await page.getByLabel('Password').fill(password!)
  await page.getByRole('button',{name:'Sign in'}).click()
  await expect(page).toHaveURL(/\/app\/overview$/)
  const pages:[string,string,string][] = [
    ['Live telemetry','/app/telemetry','Live telemetry'],['Devices','/app/devices','Devices'],['Irrigation','/app/irrigation','Irrigation'],
    ['Digital twin','/app/twin','Irrigation digital twin'],['Alerts','/app/alerts','Alerts'],['Analytics','/app/analytics','Analytics'],['Reports','/app/reports','Reports'],
    ['Farms and zones','/app/farms','Farms and zones'],['Access','/app/access','Organization access'],['Audit history','/app/audit','Audit history'],['Settings','/app/settings','Settings'],
    ['Overview','/app/overview','Workspace overview'],
  ]
  for (const [link,path,heading] of pages) {
    await page.locator('.sidebar').getByRole('link',{name:link,exact:true}).click()
    await expect(page).toHaveURL(new RegExp(path+'$'))
    await expect(page.getByRole('heading',{level:1,name:heading})).toBeVisible()
    await expect(page.locator('.sidebar [aria-current=page]')).toHaveText(link)
  }
  await page.goto('/app')
  await expect(page).toHaveURL(/\/app\/overview$/)
  // the browser back button walks the history through real routes
  await page.locator('.sidebar').getByRole('link',{name:'Reports',exact:true}).click()
  await page.goBack()
  await expect(page).toHaveURL(/\/app\/overview$/)
})

test('administrator invites a new member who joins in a separate session', async ({page,browser}) => {
  const email = process.env.SIQAYA_TEST_ADMIN_EMAIL
  const password = process.env.SIQAYA_TEST_ADMIN_PASSWORD
  test.skip(!email || !password, 'Set a disposable demo administrator account')
  await page.goto('/auth/login')
  await page.getByLabel('Email').fill(email!)
  await page.getByLabel('Password').fill(password!)
  await page.getByRole('button',{name:'Sign in'}).click()
  await expect(page.getByText(/^demo mode$/i)).toBeVisible()
  await page.goto('/app/access')
  const inviteeEmail = 'invite-'+Date.now()+'@example.test'
  await page.getByLabel('Email to invite').fill(inviteeEmail)
  await page.getByRole('button',{name:'Create invitation link'}).click()
  const link = await page.getByLabel('Invitation link',{exact:true}).inputValue()
  const invitee = await browser.newPage()
  try {
    await invitee.goto(link)
    const inviteePassword = 'browser-qa-invited-password'
    await invitee.getByLabel('New account password').fill(inviteePassword)
    await invitee.getByRole('button',{name:'Accept invitation'}).click()
    await expect(invitee.getByRole('status')).toContainText('Invitation accepted')
    await invitee.getByRole('link',{name:'Sign in',exact:true}).click()
    await invitee.getByLabel('Email').fill(inviteeEmail)
    await invitee.getByLabel('Password').fill(inviteePassword)
    await invitee.getByRole('button',{name:'Sign in'}).click()
    await expect(invitee.getByRole('heading',{name:'Device telemetry'})).toBeVisible()
    await expect(invitee.getByRole('heading',{name:'Organization access'})).toHaveCount(0)
    await page.reload()
    await expect(page.getByRole('row').filter({hasText:inviteeEmail}).filter({has:page.getByRole('combobox')})).toBeVisible()
  } finally {
    await invitee.close()
  }
})
