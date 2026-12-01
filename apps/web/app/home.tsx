import Image from 'next/image'
import Link from 'next/link'
import {ArrowRight} from 'lucide-react'
import {film,filmWithPoster,publicAsset} from '../lib/media'
import {CinemaVideo} from './cinema-video'
import {Reveal} from './reveal'
import {Footer,Header} from './site'
import {Story} from './story'
import {Team} from './team'
import {ar,en} from './story-content'

const arrow = <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>

export function Home({arabic=false}:{arabic?:boolean}) {
  const copy = arabic?ar:en
  const prefix = arabic?'/ar':''
  const hero = film('siqaya-hero-cinematic')
  const heroPoster = publicAsset('posters','siqaya-hero-cinematic.jpg')
  const screenshot = publicAsset('posters','platform-dashboard.jpg')
  const films = Object.fromEntries(Object.entries({roots:'siqaya-root-system',irrigation:'siqaya-irrigation-system',connected:'siqaya-connected-intelligence',digital:'siqaya-platform-showcase'})
    .map(([key,base])=>[key,filmWithPoster(base)]).filter(([,value])=>value))
  return <><Header arabic={arabic} tone="hero"/><main id="main">
    <section className="hero">
      <div className="hero-copy">
        <p className="eyebrow hero-in" style={{'--i':0} as React.CSSProperties}>{copy.eyebrow}</p>
        <h1 className="hero-in" style={{'--i':1} as React.CSSProperties}><span>{copy.headline[0]}</span> <span className="accent">{copy.headline[1]}</span></h1>
        <p className="hero-lead hero-in" style={{'--i':2} as React.CSSProperties}>{copy.lead}</p>
        <p className="hero-body hero-in" style={{'--i':3} as React.CSSProperties}>{copy.body}</p>
        <div className="actions hero-in" style={{'--i':4} as React.CSSProperties}>
          <Link className="button cta" href={prefix+'/platform'}>{copy.primary}<span className="arrow">{arrow}</span></Link>
          <Link className="button outline" href={copy.secondaryHref}>{copy.secondary}</Link>
        </div>
        <a className="scroll-cue hero-in" style={{'--i':5} as React.CSSProperties} href="#story-title"><span className="cue-line"/>{copy.scroll}</a>
      </div>
      <div className="hero-media">
        <Image className="hero-poster" src="/images/greenhouse.jpg" alt={copy.poster} fill sizes="(max-width: 960px) 100vw, 56vw" priority/>
        {hero.mp4 && <CinemaVideo mp4={hero.mp4} webm={hero.webm} mobile={hero.mobile} poster={heroPoster ?? '/images/greenhouse.jpg'} label={copy.poster}/>}
        <div className="hero-vignette" aria-hidden="true"/>
      </div>
    </section>
    <Story copy={copy} arabic={arabic} screenshot={screenshot} films={films}/>
    <section className="how" id="how-it-works">
      <div className="how-head" data-reveal><p className="eyebrow">{copy.howEyebrow}</p><h2>{copy.howTitle}</h2></div>
      <ol className="how-list">
        {copy.steps.map((step,index)=><li key={step.title} data-reveal data-delay={index*0.08}>
          <span className="how-no num">{String(index+1).padStart(2,'0')}</span>
          <h3>{step.title}</h3><p>{step.body}</p>
          <Link className="link-arrow" href={step.href}>{step.link}<ArrowRight size={16} aria-hidden="true"/></Link>
        </li>)}
      </ol>
    </section>
    <Team arabic={arabic}/>
    <Reveal/>
  </main><Footer arabic={arabic}/></>
}
