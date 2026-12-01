'use client'

import {useEffect,useState,type FormEvent} from 'react'
import {AlertCircle,CheckCircle2,MailWarning} from 'lucide-react'
import {AuthShell} from '../../auth-shell'

export default function AcceptInvitation() {
  const [token,setToken] = useState<string>()
  const [busy,setBusy] = useState(false)
  const [complete,setComplete] = useState(false)
  const [error,setError] = useState('')
  useEffect(()=>{
    const value = location.hash.slice(1)
    setToken(value)
  },[])
  async function accept(event:FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const password = new FormData(event.currentTarget).get('password')
    setBusy(true)
    setError('')
    try {
      const response = await fetch('/api/v1/auth/accept-invitation',{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({token,password:password || undefined}),
      })
      if (response.ok) {
        history.replaceState(null,'',location.pathname)
        setComplete(true)
      } else {
        const detail = (await response.json().catch(()=>null))?.detail
        setError(typeof detail==='string' ? detail : 'The invitation could not be accepted.')
      }
    } catch {
      setError('Could not connect to SIQAYA Core.')
    } finally {
      setBusy(false)
    }
  }
  return <AuthShell>
    <form className="auth-form" onSubmit={accept}>
      <header><h1>Join SIQAYA</h1><p className="auth-lead">You have been invited to an agricultural intelligence workspace.</p></header>
      {complete ? <>
        <p role="status" className="notice ok"><CheckCircle2 size={16} aria-hidden="true"/>Invitation accepted. Sign in to access your organization.</p>
        <a className="button rect" href="/auth/login">Sign in</a>
      </> : token === undefined ? <div role="status" aria-label="Loading invitation" className="stack"><div className="skeleton" style={{height:44}}/><div className="skeleton" style={{height:44}}/><span className="visually-hidden">Loading invitation…</span></div> :
        !/^[A-Za-z0-9_-]{43}$/.test(token) ? <p role="alert" className="notice warn"><MailWarning size={16} aria-hidden="true"/>Open the invitation link shared by your administrator.</p> :
        <>
          <p className="hint">For a new account, set a password. If you already have an account, sign in first, reopen this invitation, and leave the password blank.</p>
          <div className="field"><label htmlFor="invite-password">New account password</label>
            <input id="invite-password" name="password" type="password" autoComplete="new-password" minLength={12} maxLength={256}/>
            <span className="hint">At least 12 characters.</span></div>
          <button className="button rect submit" disabled={busy} aria-busy={busy}>{busy && <span className="spinner" aria-hidden="true"/>}Accept invitation</button>
          <a className="link-arrow" href="/auth/login" target="_blank" rel="noopener noreferrer">Sign in in a new tab</a>
        </>}
      {error && <p role="alert" className="notice crit"><AlertCircle size={16} aria-hidden="true"/>{error}</p>}
    </form>
  </AuthShell>
}
