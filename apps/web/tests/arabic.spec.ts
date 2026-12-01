import AxeBuilder from '@axe-core/playwright'
import {expect, test, type Page} from '@playwright/test'

const email = process.env.SIQAYA_TEST_ADMIN_EMAIL
const password = process.env.SIQAYA_TEST_ADMIN_PASSWORD
/* Product names, units, protocol terms and file formats that are correctly written in Latin script. */
const allowed = /^(ESP32-S3|SIQAYA|DEMO|ESP|MQTT|TLS|CSV|Excel|PDF|UTC|API|pH|IoT|lx|Full|Stack|English|ui|qa|admin|example|test|sim|greenhouse)$/i

async function signIn(page:Page) {
  await page.goto('/ar/auth/login')
  await page.getByLabel('البريد الإلكتروني').fill(email!)
  await page.getByLabel('كلمة المرور').fill(password!)
  await page.getByRole('button',{name:'تسجيل الدخول'}).click()
  await expect(page.getByRole('heading',{name:'نظرة عامة على مساحة العمل'})).toBeVisible()
  await page.locator('.kpi').first().waitFor()
}

/** Visible words in Latin script that are not data from the server and not on the allow-list. */
async function latinLeaks(page:Page) {
  return page.evaluate((allowSource)=>{
    const allow = new RegExp(allowSource,'i')
    const walker = document.createTreeWalker(document.querySelector('.app')!,NodeFilter.SHOW_TEXT)
    const leaks = new Set<string>()
    const data = new Set([...document.querySelectorAll('[data-server],option,.ltr-cell,time,.farm h3,.zone-chips li,input')].flatMap(el=>(el.textContent ?? '').split(/\s+/)))
    for (let node = walker.nextNode(); node; node = walker.nextNode()) {
      const el = node.parentElement!
      if (el.closest('script,style,[hidden]') || !(el as HTMLElement).offsetParent && getComputedStyle(el).position!=='fixed') continue
      for (const word of (node.textContent ?? '').match(/[A-Za-z][A-Za-z0-9-]{2,}/g) ?? []) if (!allow.test(word) && !data.has(word) && !(node.textContent ?? '').includes('@')) leaks.add(word+' ← '+(node.textContent ?? '').trim().slice(0,50))
    }
    const labels = [...document.querySelectorAll('[aria-label],[title]')].flatMap(el=>[el.getAttribute('aria-label') ?? '',el.getAttribute('title') ?? ''])
    for (const label of labels) for (const word of label.match(/[A-Za-z][A-Za-z0-9-]{2,}/g) ?? []) if (!allow.test(word) && !data.has(word) && !label.includes('@')) leaks.add(word+' ← aria: '+label.slice(0,50))
    return [...leaks]
  },allowed.source)
}

test.describe('Arabic workspace',()=>{
  test.skip(!email || !password,'Set credentials for a disposable demo organization')
  test.use({viewport:{width:1440,height:900}})

  test('every page is right-to-left, fully translated and persists',async ({page})=>{
    await signIn(page)
    await expect(page.locator('html')).toHaveAttribute('lang','ar')
    await expect(page.locator('html')).toHaveAttribute('dir','rtl')
    const sidebar = await page.locator('.sidebar').boundingBox()
    expect(sidebar!.x).toBeGreaterThan(700)
    const routes:[string,string][] = [
      ['/app/overview','نظرة عامة على مساحة العمل'],['/app/telemetry','القياسات المباشرة'],['/app/devices','الأجهزة'],['/app/irrigation','الري'],
      ['/app/twin','التوأم الرقمي للري'],['/app/alerts','التنبيهات'],['/app/analytics','التحليلات'],['/app/reports','التقارير'],
      ['/app/farms','المزارع والمناطق'],['/app/access','صلاحيات المؤسسة'],['/app/audit','سجل التدقيق'],['/app/settings','الإعدادات'],
    ]
    const leaks:Record<string,string[]> = {}
    for (const [route,heading] of routes) {
      await page.goto(route)
      await expect(page.getByRole('heading',{level:1,name:heading})).toBeVisible()
      await expect(page.locator('html')).toHaveAttribute('dir','rtl')
      if (route==='/app/twin') {await page.locator('.twin-scene canvas').waitFor();await page.getByRole('button',{name:'فحص خزان الماء'}).click()}
      if (route==='/app/analytics') {await page.locator('.chart-svg').waitFor();await page.getByText('عرض جدول البيانات',{exact:true}).click()}
      await page.waitForTimeout(700)
      const found = await latinLeaks(page)
      if (found.length) leaks[route] = found
    }
    expect(leaks).toEqual({})
    await page.reload()
    await expect(page.locator('html')).toHaveAttribute('dir','rtl')
  })

  test('switching back to English restores left-to-right',async ({page})=>{
    await signIn(page)
    await page.getByRole('button',{name:'English'}).click()
    await expect(page.locator('html')).toHaveAttribute('lang','en')
    await expect(page.locator('html')).not.toHaveAttribute('dir','rtl')
    await expect(page.getByRole('heading',{name:'Workspace overview'})).toBeVisible()
    const sidebar = await page.locator('.sidebar').boundingBox()
    expect(sidebar!.x).toBeLessThan(10)
    await page.getByRole('button',{name:'العربية'}).click()
  })

  test('Arabic workspace has no WCAG A/AA violations',async ({page})=>{
    await signIn(page)
    const result = await new AxeBuilder({page}).withTags(['wcag2a','wcag2aa','wcag21a','wcag21aa','wcag22aa']).analyze()
    expect(result.violations.map(v=>v.id+': '+v.nodes.slice(0,2).map(n=>n.target.join(' ')).join(' | '))).toEqual([])
  })

  test('mobile layout opens the drawer from the right',async ({page})=>{
    await page.setViewportSize({width:390,height:844})
    await signIn(page)
    expect(await page.evaluate(()=>document.body.scrollWidth)).toBeLessThanOrEqual(390)
    await page.getByRole('button',{name:'فتح القائمة'}).click()
    await page.waitForTimeout(500)
    const box = await page.locator('.sidebar').boundingBox()
    expect(box!.x+box!.width).toBeGreaterThan(380)
  })
})
