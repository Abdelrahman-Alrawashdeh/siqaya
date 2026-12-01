'use client'

import Link from 'next/link'
import {useEffect,useRef,useState} from 'react'
import {ArrowRight,Languages,Menu,X} from 'lucide-react'
import {Brand} from './brand'
import {ThemePicker} from './theme-picker'

type Props = {arabic:boolean,tone:'hero'|'plain',links:{href:string,label:string}[],languageHref:string,loginHref:string,platformHref:string}

export function SiteHeader({arabic,tone,links,languageHref,loginHref,platformHref}:Props) {
  const [scrolled,setScrolled] = useState(false)
  const [open,setOpen] = useState(false)
  const drawer = useRef<HTMLDivElement>(null)
  useEffect(()=>{
    const onScroll = ()=>setScrolled(window.scrollY>24)
    onScroll()
    window.addEventListener('scroll',onScroll,{passive:true})
    return ()=>window.removeEventListener('scroll',onScroll)
  },[])
  useEffect(()=>{
    if (!open) return
    const previous = document.body.style.overflow
    document.body.style.overflow = 'hidden'
    const onKey = (event:KeyboardEvent)=>{if(event.key==='Escape')setOpen(false)}
    window.addEventListener('keydown',onKey)
    drawer.current?.querySelector<HTMLElement>('a,button,select')?.focus()
    return ()=>{document.body.style.overflow = previous;window.removeEventListener('keydown',onKey)}
  },[open])
  const label = arabic?{menu:'القائمة',close:'إغلاق',nav:'التنقّل الرئيسي',login:'تسجيل الدخول',cta:'استكشف المنصة',lang:'English'}
    :{menu:'Menu',close:'Close menu',nav:'Main navigation',login:'Sign in',cta:'Explore the platform',lang:'العربية'}
  return <header className="site-header" data-tone={tone} data-scrolled={scrolled||open} data-open={open}>
    <div className="site-header-inner">
      <Brand arabic={arabic}/>
      <nav className="site-nav" aria-label={label.nav}>
        {links.map(link=><Link key={link.href} href={link.href}>{link.label}</Link>)}
      </nav>
      <div className="site-actions">
        <Link className="lang-link" href={languageHref} lang={arabic?'en':'ar'} hrefLang={arabic?'en':'ar'}><Languages size={15} aria-hidden="true"/>{label.lang}</Link>
        <ThemePicker arabic={arabic} className="desktop-only"/>
        <Link className="button outline sm desktop-only" href={loginHref}>{label.login}</Link>
        <Link className="button sm desktop-only wide-only" href={platformHref}>{label.cta}</Link>
        <button type="button" className="icon-button bordered menu-button" aria-expanded={open} aria-controls="site-drawer" onClick={()=>setOpen(value=>!value)}>
          {open?<X size={20} aria-hidden="true"/>:<Menu size={20} aria-hidden="true"/>}<span className="visually-hidden">{open?label.close:label.menu}</span>
        </button>
      </div>
    </div>
    <div id="site-drawer" className="site-drawer" data-open={open} ref={drawer}>
      <nav aria-label={label.nav} className="drawer-nav">
        {links.map((link,index)=><Link key={link.href} href={link.href} onClick={()=>setOpen(false)} style={{'--i':index} as React.CSSProperties}>{link.label}<ArrowRight size={18} className="flip-rtl" aria-hidden="true"/></Link>)}
      </nav>
      <div className="drawer-foot">
        <ThemePicker arabic={arabic}/>
        <Link className="button outline" href={loginHref} onClick={()=>setOpen(false)}>{label.login}</Link>
        <Link className="button" href={platformHref} onClick={()=>setOpen(false)}>{label.cta}</Link>
      </div>
    </div>
  </header>
}
