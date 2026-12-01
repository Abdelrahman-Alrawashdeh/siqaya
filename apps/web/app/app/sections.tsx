'use client'

import {useEffect, useState} from 'react'
import {ScrollText} from 'lucide-react'
import {api,type AuditPage} from './api'
import {useI18n} from './i18n'

export const auditLabels:Record<string,string> = {
  'farm.created':'Created farm', 'zone.created':'Created zone', 'role.created':'Created role',
  'role.updated':'Updated role', 'role.assigned':'Assigned role', 'role.cleared':'Restored viewer access',
  'invitation.created':'Created invitation', 'invitation.accepted':'Accepted invitation',
  'demo.command.queued':'Queued demo command','device.command_queued':'Sent a device command',
  'alert.acknowledged':'Acknowledged device alert',
  'member.role_changed':'Changed member access','member.removed':'Removed member','member.password_reset_issued':'Issued password reset link',
  'invitation.revoked':'Revoked invitation','role.deleted':'Deleted role',
  'device.registered':'Registered device','device.credentials_issued':'Issued device credentials','device.deactivated':'Deactivated device','device.reactivated':'Reactivated device',
  'account.password_changed':'Changed password','account.password_reset':'Reset password',
}
export const permissionLabels:Record<string,string> = {
  'inventory.read':'View farms and zones', 'inventory.write':'Create farms and zones',
  'telemetry.read':'View and export device telemetry', 'audit.read':'View audit history',
}
export function PanelHead({icon,title,hint,children,quiet=false}:{icon:React.ReactNode,title:string,hint?:string,children?:React.ReactNode,quiet?:boolean}) {
  const {t} = useI18n()
  return <div className={'panel-head'+(quiet?' quiet':'')}><span className="panel-icon">{icon}</span><div><h2>{t(title)}</h2>{hint && <p className="hint">{t(hint)}</p>}</div>{children && <div className="panel-tools">{children}</div>}</div>
}

export function AuditHistory({path}:{path:string}) {
  const {t,dateTime} = useI18n()
  const [page,setPage] = useState<AuditPage>()
  const [cursor,setCursor] = useState<number|null>(null)
  const [error,setError] = useState('')
  useEffect(()=>{
    const controller = new AbortController()
    const query = cursor === null ? '' : '?before='+cursor
    api<AuditPage>(path+'/audit-events'+query,{signal:controller.signal})
      .then(result=>{if(!controller.signal.aborted)setPage(result)})
      .catch(error=>{if(!controller.signal.aborted)setError(error.message)})
    return ()=>controller.abort()
  },[path,cursor])
  function navigate(next:number|null) {
    setPage(undefined)
    setError('')
    setCursor(next)
  }
  return <article className="panel pad">
    <PanelHead icon={<ScrollText size={18}/>} title="Audit history" hint="Tenant-scoped record of changes made in this organization." quiet/>
    {error ? <p role="alert" className="notice crit">{t(error)}</p> : !page ? <div role="status" aria-label={t('Loading audit history')} className="stack"><div className="skeleton" style={{height:38}}/><div className="skeleton" style={{height:38}}/><span className="visually-hidden">{t('Loading audit history…')}</span></div> :
      page.events.length === 0 ? <div className="empty"><ScrollText size={28} aria-hidden="true"/><p>{t('No audit events recorded.')}</p></div> :
      <div className="table"><table>
        <thead><tr><th scope="col">{t('Time')}</th><th scope="col">{t('Actor')}</th><th scope="col">{t('Action')}</th><th scope="col">{t('Resource')}</th></tr></thead>
        <tbody>{page.events.map(event=><tr key={event.id}>
          <td><time dateTime={event.occurred_at}>{dateTime(event.occurred_at)}</time></td>
          <td>{event.actor_email ?? event.actor_id}</td>
          <td>{auditLabels[event.action] ? t(auditLabels[event.action]) : event.action}</td>
          <td data-server>{event.resource_name}</td>
        </tr>)}</tbody>
      </table></div>}
    <div className="pager">
      {cursor !== null && <button className="button outline sm" onClick={()=>navigate(null)}>{t('Latest events')}</button>}
      {page?.next_before != null && <button className="button outline sm" onClick={()=>navigate(page.next_before)}>{t('Older events')}</button>}
    </div>
  </article>
}
