import type {Metadata, Viewport} from 'next'
import '@fontsource-variable/manrope'
import '@fontsource/ibm-plex-sans-arabic/400.css'
import '@fontsource/ibm-plex-sans-arabic/500.css'
import '@fontsource/ibm-plex-sans-arabic/600.css'
import '@fontsource/ibm-plex-sans-arabic/700.css'
import './styles/tokens.css'
import './styles/base.css'
import './styles/public.css'
import './styles/app.css'
import {RegisterServiceWorker} from './install'
import {SkipLink} from './skip-link'
import {DemoMode} from './demo-mode'

export const metadata: Metadata = {
  title: {default:'SIQAYA | Intelligence in Every Drop', template:'%s | SIQAYA'},
  description:'Precision agriculture, powered by connected intelligence.',
  icons: {icon:'/brand/siqaya-mark.png'},
}
export const viewport: Viewport = {
  themeColor:[{media:'(prefers-color-scheme: light)',color:'#F8FAF6'},{media:'(prefers-color-scheme: dark)',color:'#0B1419'}],
}

/* Runs before paint. Saved choice wins; 'system' follows the OS; otherwise the public site is light and the workspace is dark. */
const themeScript = "try{var t=localStorage.getItem('siqaya-theme'),e=document.documentElement;if(t==='light'||t==='dark')e.dataset.theme=t;else if(t!=='system')e.dataset.theme=/^\\/app(\\/|$)/.test(location.pathname)?'dark':'light';if(/^\\/app(\\/|$)/.test(location.pathname)&&localStorage.getItem('siqaya-locale')==='ar'){e.lang='ar';e.dir='rtl';e.classList.add('locale-ar')}}catch(_){}"

export default function Layout({children}: Readonly<{children: React.ReactNode}>) {
  return <html lang="en" suppressHydrationWarning><head><script dangerouslySetInnerHTML={{__html:themeScript}}/></head>
    <body><SkipLink/>{children}<RegisterServiceWorker/><DemoMode/></body></html>
}
