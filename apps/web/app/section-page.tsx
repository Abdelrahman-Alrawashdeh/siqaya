import Image from 'next/image'
import Link from 'next/link'
import {Footer,Header} from './site'
import {Reveal} from './reveal'
import {CinemaVideo} from './cinema-video'
import {filmWithPoster} from '../lib/media'

type Page = {title:string,label:string,description:string,points:readonly string[]}
const focus:Record<string,string> = {platform:'70% 40%',technology:'60% 80%',solutions:'20% 50%',sustainability:'85% 30%',about:'45% 55%',contact:'30% 70%'}
const films:Record<string,string> = {platform:'siqaya-platform-showcase',technology:'siqaya-connected-intelligence',solutions:'siqaya-irrigation-system',sustainability:'siqaya-root-system',about:'siqaya-hero-cinematic'}
const arrow = <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg>

export function SectionPage({page,section,arabic=false}:{page:Page,section:string,arabic?:boolean}) {
  const film = films[section] ? filmWithPoster(films[section]) : null
  return <><Header arabic={arabic} section={section}/><main id="main" className="inner">
    <section className="inner-hero">
      <div className="inner-copy">
        <p className="eyebrow hero-in">{page.label}</p>
        <h1 className="hero-in" style={{'--i':1} as React.CSSProperties}>{page.title}</h1>
        <p className="hero-lead hero-in" style={{'--i':2} as React.CSSProperties}>{page.description}</p>
        <div className="actions hero-in" style={{'--i':3} as React.CSSProperties}>
          <Link className="button cta" href={arabic?'/ar/auth/login':'/auth/login'}>{arabic?'افتح مساحة العمل':'Open workspace'}<span className="arrow">{arrow}</span></Link>
        </div>
      </div>
      <div className="inner-media"><Image src="/images/greenhouse.jpg" alt="" fill sizes="(max-width:960px) 100vw, 45vw" priority style={{objectPosition:focus[section]??'center'}}/>{film && <CinemaVideo mp4={film.mp4} webm={film.webm} mobile={film.mobile} poster={film.poster ?? '/images/greenhouse.jpg'} label=""/>}</div>
    </section>
    <section className="inner-points" aria-label={page.label}>
      <ul>{page.points.map((point,index)=><li key={point} data-reveal data-delay={index*0.07}><span className="num">{String(index+1).padStart(2,'0')}</span><p>{point}</p></li>)}</ul>
    </section>
    <Reveal/>
  </main><Footer arabic={arabic}/></>
}
