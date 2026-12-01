'use client'

import {useState,type FormEvent} from 'react'
import {AlertCircle,CheckCircle2} from 'lucide-react'
import {api} from '../api'
import {useI18n} from '../i18n'

export function strength(password:string) {
  let score = 0
  if (password.length>=12) score++
  if (password.length>=16) score++
  if (/[a-z]/.test(password) && /[A-Z]/.test(password)) score++
  if (/\d/.test(password)) score++
  if (/[^A-Za-z0-9]/.test(password)) score++
  return Math.min(4,score)
}

export function ChangePassword() {
  const {t} = useI18n()
  const [next,setNext] = useState('')
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const [done,setDone] = useState(false)
  const level = strength(next)
  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    setDone(false);setError('')
    if (fields.get('next')!==fields.get('confirm')) {setError(t('The new passwords do not match.'));return}
    setBusy(true)
    try {
      await api('/auth/change-password',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({current_password:fields.get('current'),new_password:fields.get('next')})})
      form.reset();setNext('');setDone(true)
    } catch (failure) {setError((failure as Error).message)}
    finally {setBusy(false)}
  }
  return <form className="stack" onSubmit={event=>void submit(event)} aria-label={t('Change password')}>
    <label className="field">{t('Current password')}<input name="current" type="password" autoComplete="current-password" required maxLength={256}/></label>
    <label className="field">{t('New password')}<input name="next" type="password" autoComplete="new-password" required minLength={12} maxLength={256} value={next} onChange={event=>setNext(event.target.value)} aria-describedby="pw-hint"/></label>
    <div id="pw-hint" className="strength" aria-live="polite">
      <span className="strength-bars" data-level={level} aria-hidden="true"><i/><i/><i/><i/></span>
      <span className="hint">{next ? t(['Too weak','Weak','Fair','Good','Strong'][level]) : t('At least 12 characters. A longer phrase is stronger than a short complex one.')}</span>
    </div>
    <label className="field">{t('Confirm new password')}<input name="confirm" type="password" autoComplete="new-password" required minLength={12} maxLength={256}/></label>
    <button className="button sm rect" disabled={busy} aria-busy={busy}>{busy && <span className="spinner" aria-hidden="true"/>}{t('Change password')}</button>
    {error && <p role="alert" className="notice crit"><AlertCircle size={16} aria-hidden="true"/>{t(error)}</p>}
    {done && <p role="status" className="notice ok"><CheckCircle2 size={16} aria-hidden="true"/>{t('Password changed. Every other browser and device was signed out.')}</p>}
  </form>
}
