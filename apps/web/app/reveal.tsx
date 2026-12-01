'use client'

import {useEffect} from 'react'
import {useGsap} from '../lib/gsap'

/** Scroll-triggered editorial reveals for [data-reveal] elements. Content stays visible without JS or under reduced motion. */
export function Reveal() {
  const {gsap} = useGsap()
  useEffect(()=>{
    const media = gsap.matchMedia()
    media.add('(prefers-reduced-motion: no-preference)',()=>{
      const items = gsap.utils.toArray<HTMLElement>('[data-reveal]')
      items.forEach(item=>{
        const delay = Number(item.dataset.delay ?? 0)
        gsap.fromTo(item,{autoAlpha:0,y:28},{autoAlpha:1,y:0,duration:0.7,delay,ease:'power3.out',
          scrollTrigger:{trigger:item,start:'top 88%',once:true}})
      })
    })
    return ()=>media.revert()
  },[gsap])
  return null
}
