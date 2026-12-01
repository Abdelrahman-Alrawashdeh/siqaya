'use client'

import {useEffect,useState,type FormEvent} from 'react'
import Link from 'next/link'
import {AlertCircle,Clock} from 'lucide-react'
import type {Film} from '../../../lib/media'
import {AuthShell} from '../../auth-shell'
import {DEMO} from '../../demo-mode'
import {DEMO_EMAIL,DEMO_PASSWORD} from '../../../lib/demo/account'

export function SignIn({arabic=false,video=null}:{arabic?:boolean,video?:Film|null}) {
  const [status,setStatus] = useState('')
  const [pending,setPending] = useState(false)
  const [reveal,setReveal] = useState(false)
  const [expired,setExpired] = useState(false)
  const [mail,setMail] = useState(false)
  useEffect(()=>{
    setExpired(new URLSearchParams(location.search).get('reason')==='expired')
    try {localStorage.setItem('siqaya-locale',arabic?'ar':'en')} catch {}
    fetch('/api/v1/auth/features').then(response=>response.ok?response.json():null).then(data=>setMail(!!data?.email)).catch(()=>{})
  },[arabic])
  const copy = arabic ? {
    title:'تسجيل الدخول',welcome:'مرحبًا بك في سقاية',intro:'مساحة عملك للذكاء الزراعي.',email:'البريد الإلكتروني',password:'كلمة المرور',
    pending:'جارٍ تسجيل الدخول…',invalid:'البريد الإلكتروني أو كلمة المرور غير صحيحة.',show:'إظهار',hide:'إخفاء',
    expired:'انتهت جلستك. سجّل الدخول مرة أخرى للمتابعة.',
    unavailable:'تسجيل الدخول غير متاح الآن.',forgot:'نسيت كلمة المرور؟',locked:'محاولات كثيرة. حاول مجددًا بعد بضع دقائق.',network:'تعذّر الاتصال بخادم سقاية.',help:'للمساعدة في الوصول إلى حسابك، تواصل مع مسؤول سقاية في مؤسستك.',
  } : {
    title:'Sign in',welcome:'Welcome to SIQAYA',intro:'Your agricultural intelligence workspace.',email:'Email',password:'Password',
    pending:'Signing in…',invalid:'The email or password is incorrect.',show:'Show',hide:'Hide',
    expired:'Your session ended. Sign in again to continue.',
    unavailable:'Sign-in is unavailable.',forgot:'Forgot your password?',locked:'Too many attempts. Try again in a few minutes.',network:'Could not connect to SIQAYA Core.',help:'Need access? Contact your SIQAYA organization administrator.',
  }
  async function signIn(event:FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = new FormData(event.currentTarget)
    setPending(true)
    setStatus('')
    try {
      const response = await fetch('/api/v1/auth/login',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({email:form.get('email'),password:form.get('password')}),
      })
      if (response.ok) {
        try {localStorage.setItem('siqaya-locale',arabic?'ar':'en')} catch {}
        location.assign('/app/overview')
        return
      }
      setStatus(response.status===401 ? copy.invalid : response.status===429 ? copy.locked : copy.unavailable)
    } catch {
      setStatus(copy.network)
    } finally {
      setPending(false)
    }
  }
  return <AuthShell arabic={arabic} video={video} languageHref={arabic?'/auth/login':'/ar/auth/login'}>
    <form className="auth-form" onSubmit={signIn} noValidate={false}>
      <header><h1>{copy.welcome}</h1><p className="auth-lead">{copy.intro}</p></header>
      {DEMO && <div className="demo-credentials" dir="ltr"><strong>{arabic?'حساب تجريبي جاهز':'Demo account (pre-filled)'}</strong>
        <span><code>{DEMO_EMAIL}</code> · <code>{DEMO_PASSWORD}</code></span></div>}
      {expired && <p className="notice warn" role="status"><Clock size={16} aria-hidden="true"/>{copy.expired}</p>}
      <div className="field"><label htmlFor="email">{copy.email}</label>
        <input id="email" name="email" type="email" dir="ltr" required autoComplete="username" maxLength={254} defaultValue={DEMO?DEMO_EMAIL:undefined} aria-invalid={!!status||undefined}/></div>
      <div className="field"><label htmlFor="password">{copy.password}</label>
        <div className="input-wrap"><input id="password" name="password" type={reveal?'text':'password'} dir="ltr" required autoComplete="current-password" maxLength={256} defaultValue={DEMO?DEMO_PASSWORD:undefined} aria-invalid={!!status||undefined}/>
          <span className="suffix"><button type="button" className="button ghost sm" aria-pressed={reveal} onClick={()=>setReveal(value=>!value)}>{reveal?copy.hide:copy.show}</button></span></div></div>
      <button className="button rect submit" disabled={pending} aria-busy={pending}>{pending && <span className="spinner" aria-hidden="true"/>}{pending?copy.pending:copy.title}</button>
      <div aria-live="polite">{status && <p role="alert" className="notice crit"><AlertCircle size={16} aria-hidden="true"/>{status}</p>}</div>
      {mail && <Link className="link-arrow" href="/auth/forgot-password">{copy.forgot}</Link>}
      <p className="hint">{copy.help}</p>
    </form>
  </AuthShell>
}
