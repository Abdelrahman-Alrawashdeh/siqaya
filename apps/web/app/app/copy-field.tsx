'use client'

import {useId,useState} from 'react'
import {Check,Copy} from 'lucide-react'
import {useI18n} from './i18n'

/** Read-only value with a copy button. Selecting the text also works, for browsers that block the clipboard API. */
export function CopyField({label,value,multiline=false,secret=false}:{label:string,value:string,multiline?:boolean,secret?:boolean}) {
  const {t} = useI18n()
  const [done,setDone] = useState(false)
  const id = useId()
  async function copy() {
    try {
      await navigator.clipboard.writeText(value)
      setDone(true)
      setTimeout(()=>setDone(false),1800)
    } catch {}
  }
  // the label is a sibling, not a wrapper: otherwise the field's value becomes part of its accessible name
  return <div className="copy-field">
    <div className="field"><label htmlFor={id}>{label}</label>
      {multiline ? <textarea id={id} name={id} readOnly dir="ltr" value={value} rows={Math.min(8,value.split('\n').length)} onFocus={event=>event.target.select()}/> :
        <input id={id} name={id} readOnly dir="ltr" value={value} onFocus={event=>event.target.select()} autoComplete="off" spellCheck={false} data-secret={secret||undefined}/>}
    </div>
    <button type="button" className="button outline sm" onClick={()=>void copy()} aria-label={t('Copy {label}',{label})}>
      {done ? <Check size={15} aria-hidden="true"/> : <Copy size={15} aria-hidden="true"/>}<span>{t(done?'Copied':'Copy')}</span></button>
  </div>
}
