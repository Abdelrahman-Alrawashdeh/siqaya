import Link from 'next/link'
import {arabicPages,pages} from './content'
import {SiteHeader} from './site-header'
import {Brand} from './brand'

export {Brand}

export function Header({arabic=false,section='',tone='plain'}:{arabic?:boolean,section?:string,tone?:'hero'|'plain'} = {}) {
  const prefix = arabic?'/ar':''
  const source = arabic?arabicPages:pages
  const links = [...Object.entries(source).map(([path,page])=>({href:prefix+'/'+path,label:page.label})),
    {href:(prefix||'/')+'#how-it-works',label:arabic?'كيف تعمل':'How it works'}]
  return <SiteHeader arabic={arabic} tone={tone} links={links}
    languageHref={arabic?section?'/'+section:'/':'/ar'+(section?'/'+section:'')}
    loginHref={arabic?'/ar/auth/login':'/auth/login'} platformHref={prefix+'/platform'}/>
}

export function Footer({arabic=false}:{arabic?:boolean} = {}) {
  const prefix = arabic?'/ar':''
  const source = arabic?arabicPages:pages
  return <footer className="site-footer">
    <div className="footer-grid">
      <div className="footer-brand">
        <Brand arabic={arabic}/>
        <p className="footer-tag">{arabic?'ذكاء في كل قطرة.':'Intelligence in Every Drop.'}</p>
        <p className="footer-note">{arabic?'استشعار بيئي وري دقيق وبيانات زراعية في مساحة عمل واحدة.':'Environmental sensing, precision irrigation and agricultural data in one workspace.'}</p>
      </div>
      <div className="footer-links" role="group" aria-label={arabic?'روابط':'Links'}>
        {Object.entries(source).map(([path,page])=><Link key={path} href={prefix+'/'+path}>{page.label}</Link>)}
      </div>
      <div className="footer-cta">
        <Link className="button outline" href={arabic?'/ar/auth/login':'/auth/login'}>{arabic?'تسجيل الدخول':'Sign in'}</Link>
        <Link className="link-arrow" href={prefix+'/contact'}>{arabic?'تواصل معنا':'Contact'}<svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M5 12h14M13 6l6 6-6 6"/></svg></Link>
      </div>
    </div>
    <div className="footer-base"><span>© {new Date().getFullYear()} SIQAYA — سِقاية</span><span>{arabic?'الزراعة الدقيقة بذكاء متصل.':'Precision agriculture, powered by connected intelligence.'}</span></div>
  </footer>
}
