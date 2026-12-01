'use client'

import Image from 'next/image'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import {useCallback,useEffect,useRef,useState} from 'react'
import type {ScrollTrigger as ScrollTriggerType} from 'gsap/ScrollTrigger'
import {useGsap} from '../lib/gsap'
import type {Film} from '../lib/media'
import {CinemaVideo} from './cinema-video'
import type {Copy} from './story-content'
import {ConnectedVisual,DashboardVisual,IrrigationVisual,RootsVisual,SensingVisual} from './story-visuals'

const DropScene = dynamic(()=>import('./drop-scene'),{ssr:false})

type Props = {copy:Copy,arabic:boolean,screenshot:string|null,films:Partial<Record<'roots'|'irrigation'|'connected'|'digital',Film>>}

export function Story({copy,arabic,screenshot,films}:Props) {
  const root = useRef<HTMLElement>(null)
  const stage = useRef<HTMLDivElement>(null)
  const trigger = useRef<ScrollTriggerType|null>(null)
  const progress = useRef(0)
  const run = useRef(true)
  const [active,setActive] = useState(0)
  const [pinned,setPinned] = useState(false)
  const [dropReady,setDropReady] = useState(false)
  const [dropFailed,setDropFailed] = useState(false)
  const [dropWanted,setDropWanted] = useState(false)
  const {gsap,ScrollTrigger} = useGsap()
  const count = copy.chapters.length
  run.current = !pinned || active===0
  const ready = useCallback(()=>setDropReady(true),[])
  const failed = useCallback(()=>setDropFailed(true),[])

  useEffect(()=>{
    const element = root.current
    if (!element) return
    const observer = new IntersectionObserver(entries=>{if(entries[0].isIntersecting){setDropWanted(true);observer.disconnect()}},{rootMargin:'400px'})
    observer.observe(element)
    const media = gsap.matchMedia()
    media.add('(min-width: 960px) and (min-height: 600px) and (prefers-reduced-motion: no-preference)',()=>{
      setPinned(true)
      const st = ScrollTrigger.create({
        trigger:element, start:'top top', end:()=>'+=' + Math.round(window.innerHeight*0.85*count), pin:stage.current, anticipatePin:1,
        onUpdate:self=>{
          const p = self.progress
          progress.current = Math.min(1,p*count)
          setActive(Math.min(count-1,Math.floor(p*count)))
          stage.current?.style.setProperty('--p',String(p))
        },
      })
      trigger.current = st
      return ()=>{st.kill();trigger.current = null;setPinned(false);setActive(0)}
    })
    return ()=>{observer.disconnect();media.revert()}
  },[gsap,ScrollTrigger,count])

  // the pinned layout changes the section's size: measure again once React has applied it
  useEffect(()=>{
    if (!pinned) return
    const frame = requestAnimationFrame(()=>ScrollTrigger.refresh())
    return ()=>cancelAnimationFrame(frame)
  },[pinned,ScrollTrigger])

  function go(index:number) {
    const st = trigger.current
    if (st) {
      const y = st.start + ((index+0.5)/count)*(st.end-st.start)
      window.scrollTo({top:y,behavior:window.matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth'})
    } else document.getElementById('chapter-'+index)?.scrollIntoView({behavior:'smooth',block:'start'})
  }

  /** A rendered film when it exists, otherwise the labelled schematic. Only the active chapter's film plays. */
  const clip = (key:keyof Props['films'],index:number,fallback:React.ReactElement)=>{
    const film = films[key]
    return film ? <div key={key} className="vis vis-film"><CinemaVideo mp4={film.mp4} webm={film.webm} mobile={film.mobile} poster={film.poster ?? ''} label={copy.chapters[index].title} play={!pinned || active===index}/></div> : fallback
  }
  const visuals = [
    <div key="drop" className="vis vis-drop">
      <Image className="vis-fallback" src="/images/greenhouse.jpg" alt="" width={1672} height={941} sizes="(max-width:960px) 92vw, 52vw" style={{opacity:dropReady&&!dropFailed?0:1}}/>
      {dropWanted && !dropFailed && <DropScene progress={progress} run={run} onReady={ready} onFail={failed}/>}
    </div>,
    <div key="plant" className="vis vis-plant"><Image src="/images/greenhouse.jpg" alt={arabic?'نباتات خس بجانب خط ري بالتنقيط':'Lettuce plants beside a drip irrigation line'} width={1672} height={941} sizes="(max-width:960px) 92vw, 52vw"/></div>,
    clip('roots',2,<div key="roots" className="vis vis-panel"><RootsVisual arabic={arabic}/></div>),
    <div key="sensing" className="vis vis-panel"><SensingVisual arabic={arabic}/></div>,
    clip('irrigation',4,<div key="irrigation" className="vis vis-panel"><IrrigationVisual arabic={arabic}/></div>),
    clip('connected',5,<div key="connected" className="vis vis-panel"><ConnectedVisual arabic={arabic}/></div>),
    clip('digital',6,<div key="digital" className="vis vis-panel vis-dash"><DashboardVisual screenshot={screenshot} arabic={arabic}/></div>),
    <div key="brand" className="vis vis-panel vis-brand"><span className="ring r1"/><span className="ring r2"/><span className="ring r3"/><Image src="/brand/siqaya-mark.png" alt="" width={260} height={260}/></div>,
  ]

  return <section ref={root} className="story" data-mode={pinned?'pinned':'static'} aria-labelledby="story-title" data-active={active}>
    <div className="story-stage" ref={stage}>
      <h2 id="story-title" className="story-title">{copy.storyTitle}</h2>
      <div className="story-grid">
        {copy.chapters.map((chapter,index)=><article key={chapter.key} id={'chapter-'+index} className="chapter" data-state={index===active||!pinned?'active':index<active?'past':'next'} inert={pinned&&index!==active}>
          <div className="chapter-copy">
            <p className="chapter-no num">{chapter.no}</p>
            <h3>{chapter.title}</h3>
            <p>{chapter.body}</p>
            {chapter.tag && <span className="chip info">{chapter.tag}</span>}
            {chapter.key==='brand' && <div className="actions"><Link className="button lime cta" href={arabic?'/ar/auth/login':'/auth/login'}>{copy.finalCta}<span className="arrow"><svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></span></Link></div>}
          </div>
          <div className="chapter-vis">{visuals[index]}</div>
        </article>)}
      </div>
      <div className="story-rail" role="group" aria-label={copy.chapterNav}>
        {copy.chapters.map((chapter,index)=><button key={chapter.key} type="button" aria-current={index===active?'step':undefined} onClick={()=>go(index)}>
          <span className="rail-bar"><i/></span><span className="rail-label">{chapter.title}</span></button>)}
      </div>
    </div>
  </section>
}
