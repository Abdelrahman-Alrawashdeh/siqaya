import Link from 'next/link'
import {Brand} from './brand'

export default function NotFound() {
  return <main id="main" className="system"><div className="system-card fade-in">
    <Brand/><p className="system-code">404</p><h1>This page could not be found.</h1>
    <p>The address may have changed, or the page may no longer exist.</p>
    <div className="actions"><Link className="button" href="/">Back to SIQAYA</Link><Link className="button outline" href="/auth/login">Sign in</Link></div>
  </div></main>
}
