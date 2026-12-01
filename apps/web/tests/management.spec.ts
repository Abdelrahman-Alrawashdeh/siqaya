import {expect, test, type Browser, type Page} from '@playwright/test'

const email = process.env.SIQAYA_TEST_ADMIN_EMAIL
const password = process.env.SIQAYA_TEST_ADMIN_PASSWORD
test.skip(!email || !password, 'Set credentials for a disposable demo organization')
test.use({viewport:{width:1440,height:900}})

async function signIn(page:Page, user:string, secret:string) {
  await page.goto('/auth/login')
  await page.getByLabel('Email').fill(user)
  await page.getByLabel('Password',{exact:true}).fill(secret)
  await page.getByRole('button',{name:'Sign in'}).click()
  await expect(page.getByRole('heading',{name:'Workspace overview'})).toBeVisible()
}

/** Admin invites a disposable viewer who accepts and signs in. Returns the member's page and credentials. */
async function newMember(admin:Page, browser:Browser) {
  const address = 'member-'+Date.now()+Math.floor(Math.random()*1000)+'@example.test'
  const secret = 'browser-qa-member-password'
  await admin.goto('/app/access')
  await admin.getByLabel('Email to invite').fill(address)
  await admin.getByRole('button',{name:'Create invitation link'}).click()
  const link = await admin.getByLabel('Invitation link',{exact:true}).inputValue()
  const context = await browser.newContext()
  const member = await context.newPage()
  await member.goto(link)
  await member.getByLabel('New account password').fill(secret)
  await member.getByRole('button',{name:'Accept invitation'}).click()
  await expect(member.getByRole('status')).toContainText('Invitation accepted')
  return {address,secret,member,context}
}

test('a member changes their own password and other sessions end', async ({page,browser}) => {
  await signIn(page,email!,password!)
  const {address,secret,member,context} = await newMember(page,browser)
  try {
    await signIn(member,address,secret)
    const elsewhere = await browser.newContext()
    const other = await elsewhere.newPage()
    await signIn(other,address,secret)

    await member.goto('/app/settings')
    const form = member.getByRole('form',{name:'Change password'})
    await form.getByLabel('Current password').fill('definitely-not-it')
    await form.getByLabel('New password',{exact:true}).fill('a-much-better-password-1')
    await form.getByLabel('Confirm new password').fill('a-much-better-password-1')
    await form.getByRole('button',{name:'Change password'}).click()
    await expect(form.getByRole('alert')).toContainText('current password is incorrect')

    await form.getByLabel('Current password').fill(secret)
    await form.getByLabel('Confirm new password').fill('does-not-match-at-all')
    await form.getByRole('button',{name:'Change password'}).click()
    await expect(form.getByRole('alert')).toContainText('do not match')

    await form.getByLabel('Confirm new password').fill('a-much-better-password-1')
    await form.getByRole('button',{name:'Change password'}).click()
    await expect(form.getByRole('status')).toContainText('Password changed')
    await member.reload()
    await expect(member.getByRole('heading',{name:'Settings',level:1})).toBeVisible()   // this browser stays signed in
    await other.reload()
    await expect(other).toHaveURL(/\/auth\/login/)                                       // the other one was signed out
    await elsewhere.close()

    const fresh = await browser.newContext()
    const page2 = await fresh.newPage()
    await signIn(page2,address,'a-much-better-password-1')
    await fresh.close()
  } finally {await context.close()}
})

test('an administrator manages members: role, reset link and removal', async ({page,browser}) => {
  await signIn(page,email!,password!)
  const {address,secret,member,context} = await newMember(page,browser)
  try {
    await page.goto('/app/access')
    const row = page.getByRole('row').filter({hasText:address})
    await expect(row.getByRole('combobox')).toBeVisible()                                  // a viewer

    await row.getByRole('button',{name:'Make administrator'}).click()
    await page.getByRole('dialog').getByRole('button',{name:'Make administrator'}).click()
    await expect(row.getByText('Administrator',{exact:true})).toBeVisible()
    await expect(row.getByRole('combobox')).toHaveCount(0)
    await row.getByRole('button',{name:'Make viewer'}).click()
    await page.getByRole('dialog').getByRole('button',{name:'Make viewer'}).click()
    await expect(row.getByRole('combobox')).toBeVisible()

    // you cannot act on your own row
    const own = page.getByRole('row').filter({hasText:email!})
    await expect(own.getByRole('button',{name:'Reset password'})).toBeDisabled()
    await expect(own.getByRole('button',{name:'Remove '+email!})).toBeDisabled()

    // admin-issued reset link: single use, and the member's old password stops working
    await row.getByRole('button',{name:'Reset password'}).click()
    await page.getByRole('dialog').getByRole('button',{name:'Create reset link'}).click()
    const resetLink = await page.getByLabel('Reset link',{exact:true}).inputValue()
    expect(resetLink).toContain('/auth/reset-password#')
    const reset = await browser.newContext()
    const resetPage = await reset.newPage()
    await resetPage.goto(resetLink)
    await resetPage.getByLabel('New password',{exact:true}).fill('chosen-by-the-member-1')
    await resetPage.getByLabel('Confirm new password').fill('chosen-by-the-member-1')
    await resetPage.getByRole('button',{name:'Set password'}).click()
    await expect(resetPage.getByRole('status')).toContainText('password was changed')
    await resetPage.goto('about:blank')
    await resetPage.goto(resetLink)
    await resetPage.getByLabel('New password',{exact:true}).fill('second-attempt-password-1')
    await resetPage.getByLabel('Confirm new password').fill('second-attempt-password-1')
    await resetPage.getByRole('button',{name:'Set password'}).click()
    await expect(resetPage.locator('.notice.crit')).toContainText('unavailable or has expired')
    await reset.close()
    const old = await browser.newContext()
    const oldPage = await old.newPage()
    await oldPage.goto('/auth/login')
    await oldPage.getByLabel('Email').fill(address)
    await oldPage.getByLabel('Password',{exact:true}).fill(secret)
    await oldPage.getByRole('button',{name:'Sign in'}).click()
    await expect(oldPage.locator('.notice.crit')).toBeVisible()
    await old.close()

    // removal ends access immediately and is audited
    await row.getByRole('button',{name:'Remove '+address}).click()
    await page.getByRole('dialog').getByRole('button',{name:'Remove member'}).click()
    await expect(page.getByRole('row').filter({hasText:address})).toHaveCount(0)
    await page.goto('/app/audit')
    await expect(page.getByText('Removed member',{exact:true}).first()).toBeVisible()
    await expect(page.getByText('Issued password reset link',{exact:true}).first()).toBeVisible()
  } finally {await context.close()}
})

test('pending invitations can be revoked', async ({page}) => {
  await signIn(page,email!,password!)
  await page.goto('/app/access')
  const address = 'revoke-'+Date.now()+'@example.test'
  await page.getByLabel('Email to invite').fill(address)
  await page.getByRole('button',{name:'Create invitation link'}).click()
  const item = page.getByRole('listitem').filter({hasText:address})
  await expect(item).toBeVisible()
  await item.getByRole('button',{name:/Revoke/}).click()
  await page.getByRole('dialog').getByRole('button',{name:'Revoke invitation'}).click()
  await expect(page.getByRole('listitem').filter({hasText:address})).toHaveCount(0)
})

test('custom roles can be created, assigned and deleted', async ({page,browser}) => {
  await signIn(page,email!,password!)
  const {address,member,context} = await newMember(page,browser)
  try {
    const roleName = 'QA auditor '+Date.now()
    const roles = page.getByRole('article')
    await roles.getByLabel('Role name').fill(roleName)
    await roles.getByRole('checkbox',{name:'View audit history'}).check()
    await roles.getByRole('button',{name:'Create role'}).click()
    const row = page.getByRole('row').filter({hasText:address})
    await row.getByRole('combobox').selectOption({label:roleName})
    await row.getByRole('button',{name:'Save role'}).click()
    await page.reload()
    await expect(page.getByRole('row').filter({hasText:address}).locator('option:checked')).toHaveText(roleName)
    await page.getByRole('button',{name:'Delete '+roleName}).click()
    await page.getByRole('dialog').getByRole('button',{name:'Delete role'}).click()
    await expect(page.getByRole('button',{name:'Edit '+roleName})).toHaveCount(0)
    await expect(page.getByRole('row').filter({hasText:address}).locator('option:checked')).toHaveText('Viewer')
  } finally {await context.close()}
})

test('a device is registered, connected with a generated password, then deactivated', async ({page}) => {
  await signIn(page,email!,password!)
  await page.goto('/app/devices')
  const id = 'qa-device-'+Date.now()
  try {
    await page.getByLabel('Device identifier').fill('bad id!')
    await page.getByRole('button',{name:'Register device'}).click()
    expect(await page.getByLabel('Device identifier').evaluate(el=>(el as HTMLInputElement).validity.valid)).toBe(false)   // the browser blocks invalid names
    await page.getByLabel('Device identifier').fill(id)
    await page.getByRole('button',{name:'Register device'}).click()

    const guide = page.getByRole('status',{name:'Connect the new device'})
    await expect(guide).toContainText('shown once')
    const firmware = await guide.getByLabel('Firmware secrets',{exact:true}).inputValue()
    const secret = firmware.match(/SIQAYA_DEVICE_PASSWORD "([^"]+)"/)![1]
    expect(secret).toHaveLength(24)
    expect(firmware).toContain('SIQAYA_DEVICE_ID "'+id+'"')
    if (await guide.getByText(/Created automatically on the broker/).isVisible()) {
      // the broker is managed automatically: no commands, and the firmware block already carries the CA certificate
      await expect(guide.getByLabel('Broker account command',{exact:true})).toHaveCount(0)
      expect(firmware).toContain('BEGIN CERTIFICATE')
    } else {
      const command = await guide.getByLabel('Broker account command',{exact:true}).inputValue()
      expect(command).toContain('mosquitto_passwd -b')
      expect(command).toContain(secret)
    }
    await expect(page.getByRole('row').filter({hasText:id})).toBeVisible()

    await page.getByLabel('Device identifier').fill(id)
    await page.getByRole('button',{name:'Register device'}).click()
    await expect(page.getByRole('alert').filter({hasText:'already registered'})).toBeVisible()   // duplicates are refused

    await page.getByRole('button',{name:'Deactivate '+id}).click()
    await page.getByRole('dialog').getByRole('button',{name:'Deactivate device'}).click()
    await expect(page.getByRole('row').filter({hasText:id})).toHaveCount(0)
    await expect(page.getByRole('heading',{name:'Deactivated devices'})).toBeVisible()
    const inactive = page.getByRole('article').filter({has:page.getByRole('heading',{name:'Deactivated devices'})})
    await expect(inactive.getByRole('listitem').filter({hasText:id})).toBeVisible()
    // registering the identifier again reactivates it
    await page.getByLabel('Device identifier').fill(id)
    await page.getByRole('button',{name:'Register device'}).click()
    await expect(page.getByRole('row').filter({hasText:id})).toBeVisible()
    await page.getByRole('button',{name:'Deactivate '+id}).click()
    await page.getByRole('dialog').getByRole('button',{name:'Deactivate device'}).click()
  } finally {
    // never leave a test device behind: it would become the default selection for later runs
    const org = (await (await page.request.get('/api/v1/me')).json()).organizations[0].id
    await page.request.delete('/api/v1/organizations/'+org+'/devices/'+id)
  }
})

test('the overview layout can be customized and is remembered', async ({page}) => {
  await signIn(page,email!,password!)
  await page.getByRole('combobox',{name:'Device',exact:true}).selectOption(process.env.SIQAYA_TEST_REPORT_DEVICE ?? 'sim-greenhouse-01')
  await expect(page.locator('.kpi-label').first()).toBeVisible()
  await expect(page.getByRole('heading',{name:'Recent activity'})).toBeVisible()
  await page.getByRole('button',{name:'Customize'}).click()
  const panel = page.getByRole('region',{name:'Customize overview'})
  await panel.getByRole('checkbox',{name:'Recent activity'}).uncheck()
  await panel.getByRole('checkbox',{name:'Soil moisture'}).uncheck()
  await panel.getByRole('button',{name:'Move Shortcuts up'}).click()
  await panel.getByRole('button',{name:'Save layout'}).click()
  await expect(page.getByRole('heading',{name:'Recent activity'})).toHaveCount(0)
  await expect(page.locator('.kpi-label',{hasText:'Soil moisture'})).toHaveCount(0)
  await page.reload()
  await expect(page.getByRole('heading',{name:'Workspace overview'})).toBeVisible()
  await expect(page.getByRole('heading',{name:'Recent activity'})).toHaveCount(0)        // saved on the server, not just in this tab
  await page.getByRole('button',{name:'Customize'}).click()
  await page.getByRole('button',{name:'Reset to default'}).click()
  await expect(page.getByRole('heading',{name:'Recent activity'})).toBeVisible()
  await expect(page.locator('.kpi-label',{hasText:'Soil moisture'})).toBeVisible()
})

test('notifications list devices that stopped reporting', async ({page}) => {
  await signIn(page,email!,password!)
  const bell = page.getByRole('button',{name:/^Notifications/})
  await expect(bell).toBeVisible()
  await bell.click()
  const panel = page.getByRole('dialog',{name:'Notifications'})
  await expect(panel).toBeVisible()
  await expect(panel.getByText('Device stopped reporting').first()).toBeVisible()       // demo data stopped hours ago
  await expect(panel.getByRole('link',{name:'Open'}).first()).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(panel).toBeHidden()
})

test('too many wrong passwords lock the sign-in page', async ({page}) => {
  const ghost = 'nobody-'+Date.now()+'@example.test'
  await page.goto('/auth/login')
  for (let attempt = 0; attempt < 5; attempt++) {
    await page.getByLabel('Email').fill(ghost)
    await page.getByLabel('Password',{exact:true}).fill('wrong-password-'+attempt)
    await page.getByRole('button',{name:'Sign in'}).click()
    await expect(page.locator('.notice.crit')).toContainText('incorrect')
  }
  await page.getByLabel('Email').fill(ghost)
  await page.getByLabel('Password',{exact:true}).fill('wrong-password-again')
  await page.getByRole('button',{name:'Sign in'}).click()
  await expect(page.locator('.notice.crit')).toContainText('Too many attempts')
})
