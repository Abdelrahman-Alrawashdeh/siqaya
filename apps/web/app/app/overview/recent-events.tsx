'use client'

import Link from 'next/link'
import {useEffect,useState} from 'react'
import {ScrollText} from 'lucide-react'
import {api,type AuditPage} from '../api'
import {useI18n} from '../i18n'
import {auditLabels} from '../sections'

/** The latest few audit events. Shown only to users who may read the audit history. */
export function RecentEvents({path,revision}:{path:string,revision:number}) {
  const {t,dateTime} = useI18n()
  const [page,setPage] = useState<AuditPage>()
  const [failed,setFailed] = useState(false)
  useEffect(()=>{
    const controller = new AbortController()
    api<AuditPage>(path+'/audit-events',{signal:controller.signal}).then(result=>{if(!controller.signal.aborted)setPage(result)}).catch(()=>{if(!controller.signal.aborted)setFailed(true)})
    return ()=>controller.abort()
  },[path,revision])
  if (failed) return <p className="notice warn" role="status">{t('Could not load recent activity.')}</p>
  if (!page) return <div role="status" aria-label={t('Loading audit history')} className="stack"><div className="skeleton" style={{height:36}}/><div className="skeleton" style={{height:36}}/><span className="visually-hidden">{t('Loading audit history…')}</span></div>
  if (page.events.length===0) return <div className="empty"><ScrollText size={28} aria-hidden="true"/><p>{t('No audit events recorded.')}</p></div>
  return <>
    <ul className="activity">{page.events.slice(0,6).map(event=><li key={event.id}>
      <span className="activity-dot" aria-hidden="true"/>
      <div><strong>{auditLabels[event.action] ? t(auditLabels[event.action]) : event.action}</strong><span className="hint"><span data-server>{event.resource_name}</span> · <time dateTime={event.occurred_at}>{dateTime(event.occurred_at)}</time></span></div>
    </li>)}</ul>
    <Link className="link-arrow" href="/app/audit">{t('View all activity')}</Link>
  </>
}
