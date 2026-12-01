'use client'

import {useCallback,useEffect,useState} from 'react'
import {Cpu,KeyRound,Power,RotateCcw} from 'lucide-react'
import {api,STALE_MS} from '../api'
import {ConfirmDialog} from '../confirm-dialog'
import {useI18n} from '../i18n'
import {Gate,PageHeader} from '../kit'
import {PanelHead} from '../sections'
import {useWorkspace} from '../workspace'
import type {Reading} from '../overview/types'
import {ConnectGuide,issueCredentials,RegisterDevice,type Guide} from './register-device'

type Listed = {id:string,zone_id:string,active:boolean}

export default function Devices() {
  const {t,dateTime} = useI18n()
  const w = useWorkspace()
  const [seen,setSeen] = useState<Record<string,string|null>>({})
  const [all,setAll] = useState<Listed[]>([])
  const [target,setTarget] = useState<string>()
  const [error,setError] = useState('')
  const [guide,setGuide] = useState<Guide>()
  const [rotating,setRotating] = useState('')
  const [revision,setRevision] = useState(0)
  const devices = w.inventory?.devices ?? []
  const ids = devices.map(item=>item.id).join(',')
  const inactive = all.filter(item=>!item.active)

  useEffect(()=>{
    if (!w.canReadTelemetry || !ids) return
    const controller = new AbortController()
    for (const id of ids.split(',').slice(0,25)) {
      api<Reading[]>(w.path+'/devices/'+encodeURIComponent(id)+'/telemetry',{signal:controller.signal})
        .then(data=>{if(!controller.signal.aborted)setSeen(previous=>({...previous,[id]:data[0]?.received_at ?? null}))})
        .catch(()=>{if(!controller.signal.aborted)setSeen(previous=>({...previous,[id]:null}))})
    }
    return ()=>controller.abort()
  },[ids,w.path,w.canReadTelemetry])
  useEffect(()=>{
    if (!w.isAdmin || !w.orgId) return
    const controller = new AbortController()
    api<Listed[]>(w.path+'/devices',{signal:controller.signal}).then(setAll).catch(()=>{})
    return ()=>controller.abort()
  },[w.isAdmin,w.orgId,w.path,revision])

  const refresh = useCallback(async ()=>{await w.refreshInventory();setRevision(value=>value+1)},[w])
  async function deactivate() {
    const id = target
    setTarget(undefined)
    if (!id) return
    setError('')
    try {
      await api(w.path+'/devices/'+encodeURIComponent(id),{method:'DELETE'})
      w.bumpAudit()
      if (w.device===id) w.selectDevice('')
      await refresh()
    } catch (failure) {setError((failure as Error).message)}
  }
  async function rotate(id:string) {
    setRotating(id);setError('')
    try {
      const issued = await issueCredentials(w.path,id)
      if (issued) {setGuide(issued);w.bumpAudit()}
      else setError(t('Automatic broker setup is not configured. Register the device again to get manual steps.'))
    } catch (failure) {setError((failure as Error).message)}
    finally {setRotating('')}
  }
  const zone = (id?:string)=>w.inventory?.zones.find(item=>item.id===id)
  const farm = (id?:string)=>w.inventory?.farms.find(item=>item.id===id)
  const where = (id?:string)=>{const z=zone(id);return {farm:farm(z?.farm_id)?.name ?? '—',zone:z?.name ?? '—'}}
  return <>
    <PageHeader title="Devices" hint="Devices registered in {name} and when each last reported."/>
    <Gate need="telemetry">
      {error && <p role="alert" className="notice crit">{t(error)}</p>}
      {guide && <article className="panel pad"><ConnectGuide guide={guide} onClose={()=>setGuide(undefined)}/></article>}
      <article className="panel pad">
        <PanelHead icon={<Cpu size={18}/>} title="Registered devices" hint="Select a device to make it the one shown across the workspace."/>
        {devices.length===0 ? <div className="empty"><Cpu size={28} aria-hidden="true"/><p>{t('No active devices are registered.')}</p></div> :
          <div className="table"><table>
            <thead><tr><th scope="col">{t('Device')}</th><th scope="col">{t('Farm')}</th><th scope="col">{t('Zone')}</th><th scope="col">{t('Last reading')}</th><th scope="col">{t('Status')}</th><th scope="col"><span className="visually-hidden">{t('Actions')}</span></th></tr></thead>
            <tbody>{devices.map(item=>{
              const last = seen[item.id]
              const age = last ? Date.now()-new Date(last).getTime() : null
              const place = where(item.zone_id)
              return <tr key={item.id}>
                <th scope="row" dir="ltr" className="ltr-cell">{item.id}</th>
                <td data-server>{place.farm}</td><td data-server>{place.zone}</td>
                <td>{last===undefined ? <span className="skeleton inline-skeleton"/> : last ? dateTime(last) : <span className="muted">{t('No readings available.')}</span>}</td>
                <td>{last===undefined ? '' : age===null ? <span className="chip">{t('No data')}</span> : age>STALE_MS ? <span className="chip warn">{t('Stale')}</span> : <span className="chip ok"><i className="dot pulse"/>{t('Reporting')}</span>}</td>
                <td><div className="row-actions">
                  {w.device===item.id ? <span className="chip info">{t('Selected')}</span> : <button type="button" className="button outline sm" onClick={()=>w.selectDevice(item.id)}>{t('Select')}</button>}
                  {w.isAdmin && <button type="button" className="button ghost sm" disabled={rotating===item.id} aria-busy={rotating===item.id} onClick={()=>void rotate(item.id)} aria-label={t('New password for {id}',{id:item.id})}><KeyRound size={14} aria-hidden="true"/>{t('New password')}</button>}
                  {w.isAdmin && <button type="button" className="button ghost sm danger-text" onClick={()=>setTarget(item.id)} aria-label={t('Deactivate {id}',{id:item.id})}><Power size={14} aria-hidden="true"/>{t('Deactivate')}</button>}
                </div></td>
              </tr>})}</tbody>
          </table></div>}
      </article>
      {w.isAdmin && <>
        <article className="panel pad">
          <PanelHead icon={<Cpu size={18}/>} title="Add a device" hint="Register a device in a growing zone, then connect it to the broker."/>
          <RegisterDevice onRegistered={()=>void refresh()} onGuide={setGuide}/>
        </article>
        {inactive.length>0 && <article className="panel pad">
          <PanelHead icon={<Power size={18}/>} title="Deactivated devices" hint="Their readings are rejected. History is kept, and registering the same identifier again reactivates them."/>
          <ul className="role-list">{inactive.map(item=><li key={item.id}><div><strong dir="ltr" className="ltr-cell">{item.id}</strong><span className="hint" data-server>{where(item.zone_id).farm} · {where(item.zone_id).zone}</span></div>
            <span className="chip">{t('Deactivated')}</span></li>)}</ul>
          <p className="hint"><RotateCcw size={13} aria-hidden="true"/> {t('To reactivate one, register the same identifier again.')}</p>
        </article>}
      </>}
      {!w.isAdmin && <p className="notice info">{t('Devices are registered by an administrator of this organization.')}</p>}
    </Gate>
    <ConfirmDialog open={!!target} tone="emergency" title={t('Deactivate {id}?',{id:target ?? ''})}
      body={t('The device stops appearing here and its new readings are rejected. Existing history is kept.')}
      confirmLabel={t('Deactivate device')} onConfirm={()=>void deactivate()} onCancel={()=>setTarget(undefined)}/>
  </>
}
