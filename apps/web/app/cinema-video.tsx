'use client'

import {useEffect,useRef} from 'react'

type Props = {mp4:string,webm?:string|null,mobile?:string|null,poster:string,label:string,play?:boolean}

/** Muted looping film. Plays only while on screen, never under reduced motion, and lazy-loads its sources. */
export function CinemaVideo({mp4,webm,mobile,poster,label,play=true}:Props) {
  const ref = useRef<HTMLVideoElement>(null)
  useEffect(()=>{
    const video = ref.current
    if (!video) return
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const observer = new IntersectionObserver(entries=>{
      const visible = entries[0].isIntersecting && play
      if (visible) {
        if (video.preload === 'none') video.preload = 'auto'
        void video.play().catch(()=>{})
      } else video.pause()
    },{threshold:0.2})
    observer.observe(video)
    return ()=>observer.disconnect()
  },[play])
  return <video ref={ref} className="cinema-video" muted loop playsInline preload="none" poster={poster} aria-label={label}>
    {mobile && <source src={mobile} type="video/mp4" media="(max-width: 700px)"/>}
    {webm && <source src={webm} type="video/webm"/>}
    <source src={mp4} type="video/mp4"/>
  </video>
}
