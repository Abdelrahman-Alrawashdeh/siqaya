import type { NextConfig } from 'next'

// NEXT_PUBLIC_DEMO=1 builds the public demo: a static export whose workspace talks to an in-browser API (lib/demo).
const demo = process.env.NEXT_PUBLIC_DEMO === '1'

const securityHeaders = [
  {key:'X-Content-Type-Options',value:'nosniff'},
  {key:'X-Frame-Options',value:'DENY'},
  {key:'Referrer-Policy',value:'strict-origin-when-cross-origin'},
  {key:'Permissions-Policy',value:'camera=(), microphone=(), geolocation=(), payment=()'},
  {key:'Cross-Origin-Opener-Policy',value:'same-origin'},
]

const config: NextConfig = demo ? {
  output: 'export',
  poweredByHeader: false,
  images: { unoptimized: true },
} : {
  output: 'standalone',
  poweredByHeader: false,
  async headers() {
    return [{source:'/:path*',headers:securityHeaders},{source:'/app/:path*',headers:[{key:'Cache-Control',value:'no-store'}]}]
  },
  async rewrites() {
    const api = process.env.API_INTERNAL_URL ?? 'http://127.0.0.1:8000'
    return [{ source: '/api/v1/:path*', destination: api + '/api/v1/:path*' }]
  },
}
export default config
