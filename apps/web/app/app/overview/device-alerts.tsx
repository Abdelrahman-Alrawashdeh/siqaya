'use client'

import {useEffect,useState} from 'react'
import {AlertTriangle,ShieldCheck} from 'lucide-react'
import {useI18n} from '../i18n'

type Alert = {id:string,kind:string,opened_at:string,resolved_at:string|null,acknowledged_at:string|null}
const labels:Record<string,string> = {emergency_stop:'Emergency stop',persistent_fault:'Persistent fault'}

export function DeviceAlerts({path,canAcknowledge,compact=false}:{path:string,canAcknowledge:boolean,compact?:boolean}) {
  const {t,dateTime} = useI18n()
  const [alerts,setAlerts] = useState<Alert[]>()
  const [failure,setFailure] = useState(false)
  const [actionError,setActionError] = useState(false)
  const [pending,setPending] = useState('')
  const [revision,setRevision] = useState(0)

  useEffect(()=>{
    const controller = new AbortController()
    let timer:ReturnType<typeof setTimeout>
    async function refresh() {
      try {
        const response = await fetch(path+'/alerts',{cache:'no-store',signal:controller.signal})
        if (!response.ok) throw Error()
        const data = await response.json()
        if (!controller.signal.aborted) {
          setAlerts(data)
          setFailure(false)
        }
      } catch {
        if (!controller.signal.aborted) setFailure(true)
      } finally {
        if (!controller.signal.aborted) timer = setTimeout(refresh,8000)
      }
    }
    void refresh()
    return ()=>{controller.abort();clearTimeout(timer)}
  },[path,revision])

  async function acknowledge(alert:Alert) {
    setPending(alert.id)
    setActionError(false)
    try {
      const response = await fetch(path+'/alerts/'+encodeURIComponent(alert.id)+'/acknowledge',{method:'POST'})
      if (!response.ok) throw Error()
      setRevision(value=>value+1)
    } catch {
      setActionError(true)
    } finally {
      setPending('')
    }
  }

  return <section className="subpanel" aria-labelledby="device-alerts-title">
    <div className="subpanel-head"><div><h3 id="device-alerts-title">{t('Device alerts')}</h3>
      <p className="hint">{t('Emergency stop and persistent fault episodes reported by the device.')}</p></div>
      {alerts && <span className={'chip '+(alerts.some(alert=>!alert.resolved_at)?'crit':'ok')}><i className="dot"/>{t('{n} active',{n:alerts.filter(alert=>!alert.resolved_at).length})}</span>}</div>
    {failure && <p role="alert" className="notice warn"><AlertTriangle size={16} aria-hidden="true"/>{t('Could not refresh device alerts.')}</p>}
    {actionError && <p role="alert" className="notice crit"><AlertTriangle size={16} aria-hidden="true"/>{t('The alert could not be acknowledged.')}</p>}
    {!alerts && !failure && <div role="status" aria-label={t('Loading alert history')}><div className="skeleton" style={{height:64}}/><span className="visually-hidden">{t('Loading alert history…')}</span></div>}
    {alerts?.length === 0 && <div className="empty"><ShieldCheck size={28} aria-hidden="true"/><p>{t('No emergency stop or persistent fault episodes have been recorded.')}</p></div>}
    {alerts && alerts.length>0 && compact && <ul className="alert-list">{alerts.slice(0,5).map(alert=><li key={alert.id} data-tone={alert.resolved_at?'ok':alert.kind==='emergency_stop'?'crit':'warn'}>
      <span className="alert-ico" aria-hidden="true">{alert.resolved_at?<ShieldCheck size={16}/>:<AlertTriangle size={16}/>}</span>
      <div><strong>{labels[alert.kind] ? t(labels[alert.kind]) : alert.kind}</strong>
        <span className="hint"><time dateTime={alert.opened_at}>{dateTime(alert.opened_at)}</time> · {alert.resolved_at?t('Cleared by device'):t('Active')}</span></div>
      {alert.acknowledged_at ? <span className="chip">{t('Acknowledged')}</span> : canAcknowledge && <button type="button" className="button outline sm" disabled={!!pending} onClick={()=>void acknowledge(alert)}>{t('Acknowledge')}</button>}
    </li>)}</ul>}
    {alerts && alerts.length>0 && !compact && <div className="table"><table>
      <thead><tr><th scope="col">{t('Alert')}</th><th scope="col">{t('Reported')}</th><th scope="col">{t('Device state')}</th>
        <th scope="col">{t('Acknowledgment')}</th></tr></thead>
      <tbody>{alerts.map(alert=><tr key={alert.id}>
        <th scope="row">{labels[alert.kind] ? t(labels[alert.kind]) : alert.kind}</th>
        <td><time dateTime={alert.opened_at}>{dateTime(alert.opened_at)}</time></td>
        <td>{alert.resolved_at?<span className="chip ok">{t('Cleared by device')}</span>:<span className="chip crit"><i className="dot pulse"/>{t('Active')}</span>}</td>
        <td>{alert.acknowledged_at ? <span className="chip">{t('Acknowledged')}</span> : canAcknowledge ?
          <button type="button" className="button outline sm" disabled={!!pending} onClick={()=>void acknowledge(alert)}>{t('Acknowledge')}</button> :
          t('Awaiting acknowledgment')}</td>
      </tr>)}</tbody>
    </table></div>}
  </section>
}
