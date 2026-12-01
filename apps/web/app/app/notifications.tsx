'use client'

import Link from 'next/link'
import {useCallback,useEffect,useRef,useState} from 'react'
import {AlertOctagon,BellRing,Bell,CheckCheck,WifiOff} from 'lucide-react'
import {api} from './api'
import {useI18n} from './i18n'
import {useWorkspace} from './workspace'

type Item = {id:string,type:'alert'|'offline',kind:string,device_id:string,at:string,resolved:boolean,acknowledged:boolean}
type Feed = {items:Item[],attention:number}
const titles:Record<string,string> = {emergency_stop:'Emergency stop',persistent_fault:'Persistent fault',device_offline:'Device stopped reporting'}

/** Bell with the alerts that need attention across the organization. Polls gently and refreshes when opened. */
export function Notifications() {
  const {t,num,dateTime} = useI18n()
  const w = useWorkspace()
  const [feed,setFeed] = useState<Feed>()
  const [open,setOpen] = useState(false)
  const [error,setError] = useState(false)
  const box = useRef<HTMLDivElement>(null)
  const enabled = w.canReadTelemetry && !!w.orgId

  const load = useCallback(async (signal?:AbortSignal)=>{
    try {
      const data = await api<Feed>(w.path+'/notifications',{signal})
      if (!signal?.aborted) {setFeed(data);setError(false)}
    } catch {if(!signal?.aborted)setError(true)}
  },[w.path])
  useEffect(()=>{
    if (!enabled) return
    const controller = new AbortController()
    void load(controller.signal)
    const timer = setInterval(()=>void load(controller.signal),30000)
    return ()=>{controller.abort();clearInterval(timer)}
  },[enabled,load])
  useEffect(()=>{if(open&&enabled)void load()},[open,enabled,load])
  useEffect(()=>{
    if (!open) return
    const onClick = (event:MouseEvent)=>{if(!box.current?.contains(event.target as Node))setOpen(false)}
    const onKey = (event:KeyboardEvent)=>{if(event.key==='Escape')setOpen(false)}
    window.addEventListener('mousedown',onClick);window.addEventListener('keydown',onKey)
    return ()=>{window.removeEventListener('mousedown',onClick);window.removeEventListener('keydown',onKey)}
  },[open])
  if (!enabled) return null

  async function acknowledge(item:Item) {
    try {
      await api(w.path+'/devices/'+encodeURIComponent(item.device_id)+'/alerts/'+encodeURIComponent(item.id)+'/acknowledge',{method:'POST'})
      w.bumpAudit()
      await load()
    } catch {setError(true)}
  }
  const count = feed?.attention ?? 0
  return <div className="notifications" ref={box}>
    <button type="button" className="icon-button bordered bell" aria-haspopup="dialog" aria-expanded={open} onClick={()=>setOpen(value=>!value)}
      aria-label={count>0 ? t('Notifications, {n} need attention',{n:num(count,0)}) : t('Notifications')}>
      {count>0 ? <BellRing size={18} aria-hidden="true"/> : <Bell size={18} aria-hidden="true"/>}
      {count>0 && <span className="badge" aria-hidden="true">{count>9 ? '9+' : num(count,0)}</span>}
    </button>
    {open && <div className="menu notif-panel fade-in" role="dialog" aria-label={t('Notifications')}>
      <div className="notif-head"><strong>{t('Notifications')}</strong>{count===0 && <span className="chip ok"><CheckCheck size={12} aria-hidden="true"/>{t('All clear')}</span>}</div>
      {error && <p className="notice warn" role="status">{t('Could not refresh notifications.')}</p>}
      {!feed && !error && <div className="skeleton" style={{height:48}}/>}
      {feed && feed.items.length===0 && <p className="hint notif-empty">{t('No alerts need attention. Devices are reporting normally.')}</p>}
      <ul className="notif-list">{feed?.items.map(item=>{
        const needs = !item.resolved || !item.acknowledged
        return <li key={item.id} data-needs={needs}>
          <span className="notif-icon" data-kind={item.type}>{item.type==='offline' ? <WifiOff size={15} aria-hidden="true"/> : <AlertOctagon size={15} aria-hidden="true"/>}</span>
          <div className="notif-body">
            <strong>{t(titles[item.kind] ?? item.kind)}</strong>
            <span className="hint"><bdi dir="ltr">{item.device_id}</bdi> · <time dateTime={item.at}>{dateTime(item.at)}</time></span>
            <span className="notif-state">
              {item.type==='offline' ? <span className="chip warn">{t('No reading for over 15 minutes')}</span> :
                <>{item.resolved ? <span className="chip ok">{t('Cleared by device')}</span> : <span className="chip crit"><i className="dot pulse"/>{t('Active')}</span>}
                {!item.acknowledged && <span className="chip">{t('Awaiting acknowledgment')}</span>}</>}
            </span>
          </div>
          <div className="notif-actions">
            {item.type==='alert' && !item.acknowledged && w.isAdmin && <button type="button" className="button outline sm" onClick={()=>void acknowledge(item)}>{t('Acknowledge')}</button>}
            <Link className="link-arrow" href={item.type==='offline' ? '/app/devices' : '/app/alerts'} onClick={()=>{if(item.device_id!==w.device)w.selectDevice(item.device_id);setOpen(false)}}>{t('Open')}</Link>
          </div>
        </li>})}</ul>
    </div>}
  </div>
}
