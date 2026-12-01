'use client'
import gsap from 'gsap'
import {ScrollTrigger} from 'gsap/ScrollTrigger'

let registered = false

/**
 * ScrollTrigger measures positions when a trigger is created. On a static host the page often keeps changing height
 * afterwards (web fonts, images, videos, the story switching to its pinned layout), so positions go stale until the
 * next window resize. Re-measure whenever the document height settles at a new value, and once fonts and media load.
 */
function keepMeasurementsFresh() {
  let timer: ReturnType<typeof setTimeout> | undefined
  let measured = 0
  const refresh = () => {
    clearTimeout(timer)
    timer = setTimeout(() => {
      ScrollTrigger.refresh()
      measured = document.documentElement.scrollHeight
    }, 120)
  }
  new ResizeObserver(() => {
    if (Math.abs(document.documentElement.scrollHeight - measured) > 1) refresh()
  }).observe(document.body)
  document.fonts?.ready.then(refresh).catch(() => {})
  if (document.readyState === 'complete') refresh()
  else window.addEventListener('load', refresh, {once: true})
}

export function useGsap() {
  if (!registered && typeof window !== 'undefined') {
    gsap.registerPlugin(ScrollTrigger)
    registered = true
    keepMeasurementsFresh()
  }
  return {gsap, ScrollTrigger}
}
