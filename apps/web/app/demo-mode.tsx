'use client'

import {installDemo} from '../lib/demo/install'

export const DEMO = process.env.NEXT_PUBLIC_DEMO === '1'

// installed while this module loads, before any component effect asks the API for data
if (DEMO && typeof window !== 'undefined') installDemo()

/** A small, persistent marker so nobody mistakes the public demo for a live farm. */
export function DemoMode() {
  if (!DEMO) return null
  return <a className="demo-ribbon" href="https://github.com/Abdelrahman-Alrawashdeh/siqaya" target="_blank" rel="noreferrer"
    title="Public demo: the workspace runs in your browser with synthetic data">
    <span className="demo-ribbon-dot" aria-hidden="true"/>Live demo · synthetic data
  </a>
}
