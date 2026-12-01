'use client'

import {useEffect,useRef} from 'react'
import {useI18n} from './i18n'

type Props = {open:boolean,title:string,body:string,confirmLabel:string,tone?:'default'|'emergency',onConfirm:()=>void,onCancel:()=>void}

/** Accessible modal confirmation (native <dialog>: focus trap, Escape, inert background). */
export function ConfirmDialog({open,title,body,confirmLabel,tone='default',onConfirm,onCancel}:Props) {
  const {t} = useI18n()
  const ref = useRef<HTMLDialogElement>(null)
  useEffect(()=>{
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) dialog.showModal()
    if (!open && dialog.open) dialog.close()
  },[open])
  return <dialog ref={ref} className="dialog" aria-labelledby="confirm-title" aria-describedby="confirm-body" onCancel={event=>{event.preventDefault();onCancel()}}>
    <h2 id="confirm-title">{title}</h2>
    <p id="confirm-body">{body}</p>
    <div className="dialog-actions">
      <button type="button" className="button outline rect" onClick={onCancel} autoFocus>{t('Cancel')}</button>
      <button type="button" className={'button rect '+(tone==='emergency'?'emergency':'')} onClick={onConfirm}>{confirmLabel}</button>
    </div>
  </dialog>
}
