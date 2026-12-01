'use client'

import Link from 'next/link'
import {Clock,Cpu,Lock,TriangleAlert} from 'lucide-react'
import {useI18n} from './i18n'
import {useWorkspace} from './workspace'

export function PageHeader({title,hint,actions}:{title:string,hint?:string,actions?:React.ReactNode}) {
  const {t} = useI18n()
  const {org} = useWorkspace()
  return <div className="page-head">
    <div><h1>{t(title)}</h1>{hint && <p className="hint">{t(hint,{name:org?.name ?? t('your organization')})}</p>}</div>
    <div className="page-actions">{org?.demo && <span className="chip warn demo-chip">{t('DEMO MODE')}</span>}{actions}</div>
  </div>
}

/** Shared load / error / permission states. Children render only when the page can show real data. */
export function Gate({need,device=false,children}:{need?:'telemetry'|'inventory'|'admin'|'audit',device?:boolean,children:React.ReactNode}) {
  const {t} = useI18n()
  const w = useWorkspace()
  if (w.failure) return <p role="alert" className="notice crit"><TriangleAlert size={16} aria-hidden="true"/>{t(w.failure)}</p>
  if (!w.loaded) return <div role="status" aria-label={t('Loading workspace')}><div className="kpi-grid">{Array.from({length:7}).map((_,index)=><div key={index} className="skeleton" style={{height:112}}/>)}</div><span className="visually-hidden">{t('Loading workspace…')}</span></div>
  if (!w.org) return <div className="panel empty"><Lock size={28} aria-hidden="true"/><p>{t('No organizations are assigned to your account.')}</p></div>
  const allowed = !need || (need==='telemetry'&&w.canReadTelemetry) || (need==='inventory'&&w.canReadInventory) || (need==='admin'&&w.isAdmin) || (need==='audit'&&w.canReadAudit)
  if (!allowed) return <div className="panel empty"><Lock size={28} aria-hidden="true"/><p>{t('You do not have permission to view this page.')}</p><Link className="button outline sm" href="/app/overview">{t('Back to overview')}</Link></div>
  if (device && !w.inventory) return <div role="status" aria-label={t('Loading workspace')} className="stack"><div className="skeleton" style={{height:120}}/><span className="visually-hidden">{t('Loading workspace…')}</span></div>
  if (device && !w.device) return <div className="panel empty"><Cpu size={28} aria-hidden="true"/><p>{t('No active devices are registered.')}</p><Link className="button outline sm" href="/app/devices">{t('Go to devices')}</Link></div>
  return <>{children}</>
}

/** Freshness of the latest reading, with an explicit stale warning. */
export function Freshness() {
  const {t,num,dateTime} = useI18n()
  const {latest,stale,minutes,readingsLoaded} = useWorkspace()
  if (!latest) return <div role="status" aria-label={t('Waiting for readings')} className="stack"><p className="hint">{readingsLoaded ? t('This device has not sent any readings yet. Check that it is powered, on Wi-Fi and configured with its SIQAYA credentials (Devices page → Connect).') : t('Loading readings…')}</p></div>
  return <>
    <p className="freshness">
      <span>{t('Last received')} <time dateTime={latest.received_at}>{dateTime(latest.received_at)}</time></span>
      {stale ? <span className="chip warn"><Clock size={12} aria-hidden="true"/>{t('Stale · {n} min ago',{n:num(minutes,0)})}</span> : <span className="chip ok"><i className="dot pulse"/>{t('Current')}</span>}
    </p>
    {stale && <p className="notice warn" role="status"><TriangleAlert size={16} aria-hidden="true"/>{t('No new reading for {n} minutes. Values shown are the last reported by the device, not live conditions.',{n:num(minutes,0)})}</p>}
  </>
}
