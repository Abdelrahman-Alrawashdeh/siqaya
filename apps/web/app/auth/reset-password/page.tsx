'use client'

import {useEffect,useState,type FormEvent} from 'react'
import {AlertCircle,CheckCircle2,MailWarning} from 'lucide-react'
import {AuthShell} from '../../auth-shell'
import {strength} from '../../app/settings/change-password'

const copy = {
  en:{title:'Choose a new password',lead:'Your administrator sent you this link. It works once.',password:'New password',confirm:'Confirm new password',submit:'Set password',
    hint:'At least 12 characters.',mismatch:'The two passwords do not match.',invalid:'Open the reset link your administrator shared with you.',expired:'This reset link is unavailable or has expired. Ask your administrator for a new one.',
    done:'Your password was changed. Sign in with the new password.',signin:'Sign in',network:'Could not connect to SIQAYA Core.',levels:['Too weak','Weak','Fair','Good','Strong']},
  ar:{title:'اختر كلمة مرور جديدة',lead:'أرسل لك المسؤول هذا الرابط. يعمل مرة واحدة فقط.',password:'كلمة المرور الجديدة',confirm:'تأكيد كلمة المرور الجديدة',submit:'تعيين كلمة المرور',
    hint:'12 حرفًا على الأقل.',mismatch:'كلمتا المرور غير متطابقتين.',invalid:'افتح رابط إعادة التعيين الذي شاركه معك المسؤول.',expired:'رابط إعادة التعيين غير متاح أو انتهت صلاحيته. اطلب رابطًا جديدًا من المسؤول.',
    done:'تم تغيير كلمة المرور. سجّل الدخول بكلمة المرور الجديدة.',signin:'تسجيل الدخول',network:'تعذّر الاتصال بخادم سقاية.',levels:['ضعيفة جدًا','ضعيفة','مقبولة','جيدة','قوية']},
}

export default function ResetPassword() {
  const [token,setToken] = useState<string>()
  const [arabic,setArabic] = useState(false)
  const [password,setPassword] = useState('')
  const [busy,setBusy] = useState(false)
  const [complete,setComplete] = useState(false)
  const [error,setError] = useState('')
  useEffect(()=>{
    const read = ()=>{setToken(location.hash.slice(1));setComplete(false);setError('')}
    read()
    try {setArabic(localStorage.getItem('siqaya-locale')==='ar')} catch {}
    window.addEventListener('hashchange',read)
    return ()=>window.removeEventListener('hashchange',read)
  },[])
  const c = arabic ? copy.ar : copy.en
  const level = strength(password)
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const fields = new FormData(event.currentTarget)
    if (fields.get('password')!==fields.get('confirm')) {setError(c.mismatch);return}
    setBusy(true);setError('')
    try {
      const response = await fetch('/api/v1/auth/reset-password',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({token,password:fields.get('password')})})
      if (response.ok) {history.replaceState(null,'',location.pathname);setComplete(true)}
      else setError(response.status===422 ? c.hint : c.expired)
    } catch {setError(c.network)}
    finally {setBusy(false)}
  }
  return <AuthShell arabic={arabic} languageHref={undefined}>
    <form className="auth-form" onSubmit={submit}>
      <header><h1>{c.title}</h1><p className="auth-lead">{c.lead}</p></header>
      {complete ? <>
        <p role="status" className="notice ok"><CheckCircle2 size={16} aria-hidden="true"/>{c.done}</p>
        <a className="button rect" href={arabic?'/ar/auth/login':'/auth/login'}>{c.signin}</a>
      </> : token===undefined ? <div role="status" className="stack"><div className="skeleton" style={{height:44}}/></div> :
        !/^[A-Za-z0-9_-]{43}$/.test(token) ? <p role="alert" className="notice warn"><MailWarning size={16} aria-hidden="true"/>{c.invalid}</p> : <>
        <div className="field"><label htmlFor="reset-password">{c.password}</label>
          <input id="reset-password" name="password" type="password" dir="ltr" autoComplete="new-password" required minLength={12} maxLength={256} value={password} onChange={event=>setPassword(event.target.value)}/></div>
        <div className="strength" aria-live="polite"><span className="strength-bars" data-level={level} aria-hidden="true"><i/><i/><i/><i/></span><span className="hint">{password ? c.levels[level] : c.hint}</span></div>
        <div className="field"><label htmlFor="reset-confirm">{c.confirm}</label><input id="reset-confirm" name="confirm" type="password" dir="ltr" autoComplete="new-password" required minLength={12} maxLength={256}/></div>
        <button className="button rect submit" disabled={busy} aria-busy={busy}>{busy && <span className="spinner" aria-hidden="true"/>}{c.submit}</button>
      </>}
      {error && <p role="alert" className="notice crit"><AlertCircle size={16} aria-hidden="true"/>{error}</p>}
    </form>
  </AuthShell>
}
