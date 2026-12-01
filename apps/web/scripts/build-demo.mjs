// Builds the public demo as a static site in ./out, then adds the Cloudflare Pages headers and redirects.
// Usage: npm run build:demo   (works the same on Windows, macOS and Linux)
import {spawnSync} from 'node:child_process'
import {copyFileSync, readdirSync, writeFileSync} from 'node:fs'
import {join, relative, sep} from 'node:path'
import {createRequire} from 'node:module'

const require = createRequire(import.meta.url)
const next = require.resolve('next/dist/bin/next')
const result = spawnSync(process.execPath, [next, 'build'], {stdio: 'inherit', env: {...process.env, NEXT_PUBLIC_DEMO: '1'}})
if (result.status !== 0) process.exit(result.status ?? 1)

// Next writes route segment data as out/<route>/__next.<a>/<b>/__PAGE__.txt but the client requests
// out/<route>/__next.<a>.<b>.__PAGE__.txt. Add the flat names so prefetching works on a static host.
function flattenSegments(dir) {
  for (const entry of readdirSync(dir, {withFileTypes: true})) {
    const path = join(dir, entry.name)
    if (entry.isDirectory() && entry.name.startsWith('__next.')) {
      const walk = (folder) => {
        for (const item of readdirSync(folder, {withFileTypes: true})) {
          const file = join(folder, item.name)
          if (item.isDirectory()) walk(file)
          else copyFileSync(file, join(dir, relative(dir, file).split(sep).join('.')))
        }
      }
      walk(path)
    } else if (entry.isDirectory() && entry.name !== '_next') flattenSegments(path)
  }
}
flattenSegments('out')

writeFileSync('out/_headers', `/*
  X-Content-Type-Options: nosniff
  X-Frame-Options: DENY
  Referrer-Policy: strict-origin-when-cross-origin
  Permissions-Policy: camera=(), microphone=(), geolocation=(), payment=()
  Cross-Origin-Opener-Policy: same-origin

/_next/static/*
  Cache-Control: public, max-age=31536000, immutable

/videos/*
  Cache-Control: public, max-age=604800
`)
writeFileSync('out/_redirects', `/app /app/overview 302
/app/ /app/overview 302
`)
console.log('\nDemo build ready in ./out')
