'use client'

import Link from 'next/link'
import {useEffect,useState,type FormEvent} from 'react'
import {AlertCircle,MailCheck} from 'lucide-react'
import {AuthShell} from '../../auth-shell'

const copy = {
  en:{title:'Forgot your password?',lead:'Enter your email. If it belongs to an account, we will send a link to choose a new password.',email:'Email',submit:'Send reset link',
    sent:'If that address belongs to an account, a reset link is on its way. It works once and expires in one hour. Check your spam folder too.',
    unavailable:'Password reset by email is not available. Ask your SIQAYA administrator for a reset link.',network:'Could not connect to SIQAYA Core.',back:'Back to sign in'},
  ar:{title:'نسيت كلمة المرور؟',lead:'أدخل بريدك الإلكتروني. إن كان يعود إلى حساب فسنرسل رابطًا لاختيار كلمة مرور جديدة.',email:'البريد الإلكتروني',submit:'إرسال رابط إعادة التعيين',
    sent:'إن كان هذا العنوان يعود إلى حساب فرابط إعادة التعيين في الطريق إليك. يعمل مرة واحدة وتنتهي صلاحيته بعد ساعة. تحقق من البريد غير الهام أيضًا.',
    unavailable:'إعادة التعيين بالبريد غير متاحة. اطلب رابطًا من مسؤول سقاية.',network:'تعذّر الاتصال بخادم سقاية.',back:'العودة إلى تسجيل الدخول'},
}

export default function ForgotPassword() {
  const [arabic,setArabic] = useState(false)
  const [busy,setBusy] = useState(false)
  const [done,setDone] = useState(false)
  const [error,setError] = useState('')
  useEffect(()=>{try {setArabic(localStorage.getItem('siqaya-locale')==='ar')} catch {}},[])
  const c = arabic ? copy.ar : copy.en
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const address = new FormData(event.currentTarget).get('email')
    setBusy(true);setError('')
    try {
      const response = await fetch('/api/v1/auth/forgot-password',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:address})})
      if (response.ok) setDone(true)
      else setError(response.status===503 ? c.unavailable : c.network)
    } catch {setError(c.network)}
    finally {setBusy(false)}
  }
  return <AuthShell arabic={arabic}>
    <form className="auth-form" onSubmit={submit}>
      <header><h1>{c.title}</h1><p className="auth-lead">{c.lead}</p></header>
      {done ? <p role="status" className="notice ok"><MailCheck size={16} aria-hidden="true"/>{c.sent}</p> : <>
        <div className="field"><label htmlFor="forgot-email">{c.email}</label>
          <input id="forgot-email" name="email" type="email" dir="ltr" required autoComplete="username" maxLength={254}/></div>
        <button className="button rect submit" disabled={busy} aria-busy={busy}>{busy && <span className="spinner" aria-hidden="true"/>}{c.submit}</button>
      </>}
      {error && <p role="alert" className="notice crit"><AlertCircle size={16} aria-hidden="true"/>{error}</p>}
      <Link className="link-arrow" href={arabic?'/ar/auth/login':'/auth/login'}>{c.back}</Link>
    </form>
  </AuthShell>
}
