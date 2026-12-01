import Image from 'next/image'
import Link from 'next/link'
import {Languages} from 'lucide-react'
import type {Film} from '../lib/media'
import {Brand} from './brand'
import {CinemaVideo} from './cinema-video'
import {ThemePicker} from './theme-picker'

/** Split-screen frame shared by every authentication screen. */
export function AuthShell({arabic=false,languageHref,video=null,children}:{arabic?:boolean,languageHref?:string,video?:Film|null,children:React.ReactNode}) {
  return <div className="auth">
    <aside className="auth-media" aria-hidden="false">
      <Image src="/images/greenhouse.jpg" alt="" fill sizes="(max-width:960px) 0px, 50vw" priority className="auth-photo"/>
      {video && <CinemaVideo mp4={video.mp4} webm={video.webm} mobile={video.mobile} poster={video.poster ?? '/images/greenhouse.jpg'} label=""/>}
      <div className="auth-scrim" aria-hidden="true"/>
      <div className="auth-media-top"><Brand arabic={arabic} className="on-media"/></div>
      <div className="auth-media-bottom">
        <p className="eyebrow">{arabic?'الزراعة الدقيقة':'Precision agriculture'}</p>
        <p className="auth-tag">{arabic?'ذكاء في كل قطرة.':'Intelligence in Every Drop.'}</p>
        <p className="auth-sub">{arabic?'قياسات التربة والمناخ والخزان، وقرارات ري مبنية على دليل.':'Soil, climate and tank readings, and irrigation decisions grounded in evidence.'}</p>
      </div>
    </aside>
    <main id="main" className="auth-panel">
      <div className="auth-tools">
        <Brand arabic={arabic} className="auth-brand-mobile"/>
        <div className="auth-tools-right">
          {languageHref && <Link className="lang-link" href={languageHref} lang={arabic?'en':'ar'} hrefLang={arabic?'en':'ar'}><Languages size={15} aria-hidden="true"/>{arabic?'English':'العربية'}</Link>}
          <ThemePicker arabic={arabic}/>
        </div>
      </div>
      <div className="auth-card fade-in">{children}</div>
      <p className="auth-foot">© {new Date().getFullYear()} SIQAYA — سِقاية</p>
    </main>
  </div>
}
