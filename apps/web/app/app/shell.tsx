'use client'

import Link from 'next/link'
import {usePathname} from 'next/navigation'
import {useEffect,useRef,useState} from 'react'
import {ChevronsLeft,ChevronsRight,Languages,LogOut,Menu,Settings,UserRound,Wifi,WifiOff,X,type LucideIcon} from 'lucide-react'
import {Brand} from '../brand'
import {ThemePicker} from '../theme-picker'
import {useI18n} from './i18n'

export type NavItem = {href:string,label:string,icon:LucideIcon,group:string}
export type LiveState = 'idle'|'connecting'|'live'|'polling'|'offline'

type Props = {nav:NavItem[],controls?:React.ReactNode,live:LiveState,email?:string,onSignOut:()=>void,children:React.ReactNode}

export function AppShell({nav,controls,live,email,onSignOut,children}:Props) {
  const {t,locale,setLocale} = useI18n()
  const pathname = usePathname()
  const rtl = locale==='ar'
  const [collapsed,setCollapsed] = useState(false)
  const [mobile,setMobile] = useState(false)
  const [menu,setMenu] = useState(false)
  const menuRef = useRef<HTMLDivElement>(null)
  const active = nav.find(item=>pathname===item.href || pathname.startsWith(item.href+'/'))
  useEffect(()=>{try{setCollapsed(localStorage.getItem('siqaya-sidebar')==='collapsed')}catch{}},[])
  useEffect(()=>{setMobile(false);setMenu(false)},[pathname])
  useEffect(()=>{
    const onKey = (event:KeyboardEvent)=>{if(event.key==='Escape'){setMobile(false);setMenu(false)}}
    const onClick = (event:MouseEvent)=>{if(menu && !menuRef.current?.contains(event.target as Node))setMenu(false)}
    window.addEventListener('keydown',onKey);window.addEventListener('mousedown',onClick)
    return ()=>{window.removeEventListener('keydown',onKey);window.removeEventListener('mousedown',onClick)}
  },[menu])
  function toggle() {
    setCollapsed(value=>{try{localStorage.setItem('siqaya-sidebar',value?'expanded':'collapsed')}catch{};return !value})
  }
  const groups = [...new Set(nav.map(item=>item.group))]
  const liveLabel = t(live==='live'?'Live':live==='connecting'?'Connecting':live==='polling'?'Polling':live==='offline'?'Offline':'No device')
  const Expand = rtl ? ChevronsLeft : ChevronsRight
  const Collapse = rtl ? ChevronsRight : ChevronsLeft
  return <div className="app" data-collapsed={collapsed} data-mobile-open={mobile}>
    <aside className="sidebar" aria-label={t('Workspace sidebar')}>
      <div className="sidebar-top"><Brand href="/app/overview" arabic={rtl}/><button type="button" className="icon-button sidebar-close" onClick={()=>setMobile(false)} aria-label={t('Close navigation')}><X size={18} aria-hidden="true"/></button></div>
      <nav className="sidebar-nav" aria-label={t('Workspace')}>
        {groups.map(group=><div key={group} className="nav-group"><p className="nav-heading">{t(group)}</p>
          {nav.filter(item=>item.group===group).map(item=>{const Icon=item.icon;return <Link key={item.href} href={item.href} className="nav-item" data-tip={t(item.label)}
            aria-current={active?.href===item.href?'page':undefined}><Icon size={18} aria-hidden="true"/><span>{t(item.label)}</span></Link>})}
        </div>)}
      </nav>
      <button type="button" className="nav-item collapse-toggle" onClick={toggle} data-tip={t(collapsed?'Expand':'Collapse')} aria-label={t(collapsed?'Expand sidebar':'Collapse sidebar')}>
        {collapsed?<Expand size={18} aria-hidden="true"/>:<Collapse size={18} aria-hidden="true"/>}<span>{t('Collapse')}</span></button>
    </aside>
    <div className="scrim" onClick={()=>setMobile(false)} aria-hidden="true"/>
    <div className="app-main">
      <header className="topbar">
        <button type="button" className="icon-button mobile-menu" onClick={()=>setMobile(true)} aria-label={t('Open navigation')}><Menu size={20} aria-hidden="true"/></button>
        <nav className="crumbs" aria-label={t('Breadcrumb')}><span>{rtl?'سقاية':'SIQAYA'}</span><i aria-hidden="true">/</i><span>{t(active?.group ?? 'Workspace')}</span><i aria-hidden="true">/</i><span aria-current="page">{t(active?.label ?? 'Overview')}</span></nav>
        <div className="topbar-right">
          {controls}
          <button type="button" className="lang-switch" lang={rtl?'en':'ar'} aria-label={rtl?'English':'العربية'} onClick={()=>setLocale(rtl?'en':'ar')}><Languages size={15} aria-hidden="true"/><span className="lang-label">{rtl?'English':'العربية'}</span></button>
          <span className={'live-pill '+live} role="status" aria-label={t('Live connection: {state}',{state:liveLabel})}>{live==='offline'?<WifiOff size={14} aria-hidden="true"/>:<Wifi size={14} aria-hidden="true"/>}<span>{liveLabel}</span><i className="dot"/></span>
          <div className="profile" ref={menuRef}>
            <button type="button" className="icon-button bordered" aria-haspopup="menu" aria-expanded={menu} onClick={()=>setMenu(value=>!value)} aria-label={t('Account menu')}><UserRound size={18} aria-hidden="true"/></button>
            {menu && <div className="menu fade-in" role="menu">
              {email && <p className="menu-email" dir="ltr">{email}</p>}
              <div className="menu-row"><ThemePicker arabic={rtl}/></div>
              <Link href="/app/settings" role="menuitem" className="menu-item"><Settings size={16} aria-hidden="true"/>{t('Settings')}</Link>
              <button type="button" role="menuitem" className="menu-item" onClick={onSignOut}><LogOut size={16} aria-hidden="true"/>{t('Sign out')}</button></div>}
          </div>
        </div>
      </header>
      <main id="main" className="content" key={pathname}>{children}</main>
    </div>
  </div>
}
