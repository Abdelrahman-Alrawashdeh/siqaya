'use client'

import {useCallback,useEffect,useState} from 'react'
import {Droplets,Octagon,Power,ShieldAlert,Wifi} from 'lucide-react'
import {ConfirmDialog} from '../confirm-dialog'
import {useI18n} from '../i18n'

type Command = {id:string,kind:string,status:string,reason:string|null,created_at:string}
type Control = {mode:'device'|'simulator',fresh:boolean,remote_enabled:boolean,blocked:boolean,busy:boolean,can_pulse:boolean}
const labels:Record<string,string> = {manual_pulse:'Irrigation pulse',stop:'Stop',emergency_stop:'Emergency stop'}

/** Remote control of a physical device. The device has the last word: its own safety rules can still refuse a pulse. */
export function RemoteControl({path}:{path:string}) {
  const {t,dateTime,code} = useI18n()
  const [commands,setCommands] = useState<Command[]>([])
  const [control,setControl] = useState<Control>()
  const [busy,setBusy] = useState('')
  const [error,setError] = useState('')
  const [unavailable,setUnavailable] = useState(false)
  const [confirming,setConfirming] = useState(false)
  const [revision,setRevision] = useState(0)

  useEffect(()=>{
    const controller = new AbortController()
    async function refresh() {
      try {
        const [status,history] = await Promise.all([
          fetch(path+'/control',{cache:'no-store',signal:controller.signal}),
          fetch(path+'/commands',{cache:'no-store',signal:controller.signal}),
        ])
        if (!status.ok || !history.ok) throw Error()
        const [statusData,historyData] = await Promise.all([status.json(),history.json()])
        if (!controller.signal.aborted) {setControl(statusData);setCommands(historyData);setUnavailable(false)}
      } catch {
        if (!controller.signal.aborted) setUnavailable(true)
      }
    }
    void refresh()
    const poll = setInterval(refresh,2000)
    return ()=>{controller.abort();clearInterval(poll)}
  },[path,revision])

  const send = useCallback(async (kind:'manual_pulse'|'stop'|'emergency_stop')=>{
    setBusy(kind);setError('')
    try {
      const response = await fetch(path+'/commands',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({id:crypto.randomUUID(),kind})})
      if (!response.ok) {
        const detail = (await response.json().catch(()=>null))?.detail
        throw Error(typeof detail==='string' ? detail : 'The request was rejected.')
      }
    } catch (failure) {
      setError(t((failure as Error).message)+' '+t('Check command history before sending another command.'))
    } finally {
      setRevision(value=>value+1);setBusy('')
    }
  },[path,t])

  const reason = !control ? '' : !control.fresh ? 'No current reading from the device. It may be offline.' :
    !control.remote_enabled ? 'Remote control is switched off on this device. To allow it, enter REMOTE ON at the device (serial monitor). This needs physical access by design.' :
    control.blocked ? 'The device reports an emergency stop or a fault. It must be reset at the device.' :
    control.busy ? 'A command is already in progress.' : ''
  const statusTone = (status:string)=>/COMPLETED/.test(status)?'ok':/REJECTED|TIMED_OUT|UNCONFIRMED/.test(status)?'crit':'warn'

  return <section className="subpanel" aria-labelledby="remote-control-title">
    <div className="subpanel-head"><div><h3 id="remote-control-title">{t('Remote control')}</h3>
      <p className="hint">{t('Commands go to the device, which applies its own safety rules. A pulse can still be refused.')}</p></div>
      {control && <span className={'chip '+(control.remote_enabled?'ok':'warn')}><Wifi size={12} aria-hidden="true"/>{t(control.remote_enabled?'Remote control enabled':'Remote control off')}</span>}</div>
    {unavailable && <p role="status" className="notice warn">{t('Remote control status is temporarily unavailable.')}</p>}
    {reason && <p role="status" className="notice info" id="remote-reason"><ShieldAlert size={16} aria-hidden="true"/><span>{t(reason)}</span></p>}
    <div className="remote-actions">
      <button type="button" className="button rect" disabled={!control?.can_pulse || !!busy} aria-busy={busy==='manual_pulse'} aria-describedby={reason ? 'remote-reason' : undefined} onClick={()=>setConfirming(true)}>
        <Droplets size={16} aria-hidden="true"/>{t('Start irrigation pulse')}</button>
      <button type="button" className="button outline rect" disabled={!!busy || unavailable} aria-busy={busy==='stop'} onClick={()=>void send('stop')}>
        <Power size={16} aria-hidden="true"/>{t('Stop pump')}</button>
      <button type="button" className="button emergency rect" disabled={!!busy || unavailable} aria-busy={busy==='emergency_stop'} onClick={()=>void send('emergency_stop')}>
        <Octagon size={16} aria-hidden="true"/>{t('Emergency stop')}</button>
    </div>
    <ul className="hint remote-notes">
      <li>{t('A pulse is short and its length is set by the device, never by this page. The device also enforces its rest time and daily limit.')}</li>
      <li>{t('Stop pauses automatic irrigation until it is turned back on at the device.')}</li>
      <li>{t('Emergency stop locks the system. It can only be cleared at the device.')}</li>
    </ul>
    {error && <p role="alert" className="notice crit">{error}</p>}
    <ConfirmDialog open={confirming} title={t('Start an irrigation pulse?')}
      body={t('The device will run one short pulse if its own checks allow it: tank level, soil moisture, rest time and daily limit. Nothing runs if any check fails.')}
      confirmLabel={t('Start pulse')} onConfirm={()=>{setConfirming(false);void send('manual_pulse')}} onCancel={()=>setConfirming(false)}/>
    {commands.length===0 ? <div className="empty"><p>{t('No commands recorded.')}</p></div> : <div className="table"><table>
      <thead><tr><th scope="col">{t('Requested')}</th><th scope="col">{t('Command')}</th><th scope="col">{t('Status')}</th><th scope="col">{t('Reason')}</th></tr></thead>
      <tbody>{commands.map(command=><tr key={command.id}><td>{dateTime(command.created_at)}</td><td>{t(labels[command.kind] ?? command.kind)}</td>
        <td><span className={'chip '+statusTone(command.status)}>{code('command',command.status)}</span></td><td>{command.reason ? code('reason',command.reason) : '—'}</td></tr>)}</tbody>
    </table></div>}
  </section>
}
