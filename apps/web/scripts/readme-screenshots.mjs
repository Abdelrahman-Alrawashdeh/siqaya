// Captures the README screenshots from the demo build in ./out (run `npm run build:demo` first).
// Usage: npm run screenshots   → writes docs/screenshots/*.png at the repository root.
import {createServer} from 'node:http'
import {existsSync, mkdirSync, readFileSync, statSync} from 'node:fs'
import {extname, join, resolve} from 'node:path'
import {chromium} from '@playwright/test'

const root = resolve('out')
const target = resolve('..', '..', 'docs', 'screenshots')
if (!existsSync(root)) {console.error('Run `npm run build:demo` first.'); process.exit(1)}
mkdirSync(target, {recursive: true})

const types = {'.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.png': 'image/png',
  '.jpg': 'image/jpeg', '.svg': 'image/svg+xml', '.woff2': 'font/woff2', '.woff': 'font/woff', '.mp4': 'video/mp4', '.webm': 'video/webm',
  '.webmanifest': 'application/manifest+json', '.txt': 'text/plain'}
const server = createServer((request, response) => {
  const path = decodeURIComponent(new URL(request.url, 'http://x').pathname)
  const candidates = [join(root, path), join(root, path + '.html'), join(root, path, 'index.html')]
  const file = candidates.find(item => item.startsWith(root) && existsSync(item) && statSync(item).isFile())
  if (!file) {response.writeHead(404); response.end(readFileSync(join(root, '404.html'))); return}
  response.writeHead(200, {'Content-Type': types[extname(file)] ?? 'application/octet-stream'})
  response.end(readFileSync(file))
})
await new Promise(done => server.listen(4319, '127.0.0.1', done))
const base = 'http://127.0.0.1:4319'

const browser = await chromium.launch({args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader']})
async function shot(name, path, {width = 1440, height = 900, locale = 'en', signedIn = true, wait = 2500} = {}) {
  const context = await browser.newContext({viewport: {width, height}, deviceScaleFactor: 1, reducedMotion: 'reduce'})
  await context.addInitScript(([session, language]) => {
    if (session) localStorage.setItem('siqaya-demo-session', '1')
    localStorage.setItem('siqaya-locale', language)
  }, [signedIn, locale])
  const page = await context.newPage()
  await page.goto(base + path, {waitUntil: 'networkidle'})
  await page.waitForTimeout(wait)
  await page.screenshot({path: join(target, name + '.png')})
  await context.close()
  console.log('  ✓', name)
}

try {
  await shot('sign-in', '/auth/login', {signedIn: false})
  await shot('overview', '/app/overview')
  await shot('telemetry', '/app/telemetry')
  await shot('digital-twin', '/app/twin', {wait: 5000})
  await shot('analytics', '/app/analytics')
  await shot('irrigation', '/app/irrigation')
  await shot('access', '/app/access')
  await shot('workspace-ar', '/app/overview', {locale: 'ar'})
  await shot('mobile', '/app/overview', {width: 390, height: 844})
} finally {
  await browser.close()
  server.close()
}
console.log('Screenshots saved in docs/screenshots')
