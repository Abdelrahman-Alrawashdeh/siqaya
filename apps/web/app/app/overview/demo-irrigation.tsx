'use client'

import {useEffect,useState,type FormEvent} from 'react'
import {Octagon,Send,Timer} from 'lucide-react'
import {ConfirmDialog} from '../confirm-dialog'
import {useI18n} from '../i18n'

type Command = {id:string,kind:string,status:string,reason:string|null,created_at:string}
type Kind = 'manual_pulse'|'stop'|'emergency_stop'
const labels:Record<string,string> = {manual_pulse:'Manual pulse',stop:'Stop',emergency_stop:'Emergency stop'}

export function DemoIrrigation({path}:{path:string}) {
  const {t,dateTime,code,locale} = useI18n()
  const [commands,setCommands] = useState<Command[]>([])
  const [kind,setKind] = useState<Kind>('manual_pulse')
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const [unavailable,setUnavailable] = useState(false)
  const [revision,setRevision] = useState(0)
  const [pendingDuration,setPendingDuration] = useState<string|null>(null)
  const [confirming,setConfirming] = useState(false)

  useEffect(()=>{
    const controller = new AbortController()
    async function refresh() {
      try {
        const response = await fetch(path,{cache:'no-store',signal:controller.signal})
        if (!response.ok) throw Error()
        const data = await response.json()
        if (!controller.signal.aborted) {
          setCommands(data)
          setUnavailable(false)
        }
      } catch {
        if (!controller.signal.aborted) setUnavailable(true)
      }
    }
    void refresh()
    const poll = setInterval(refresh,2000)
    return ()=>{controller.abort();clearInterval(poll)}
  },[path,revision])

  function request(event:FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setPendingDuration(String(new FormData(event.currentTarget).get('duration') ?? ''))
    setConfirming(true)
  }
  async function submit() {
    const duration = pendingDuration
    setConfirming(false)
    setBusy(true)
    setError('')
    try {
      const response = await fetch(path,{
        method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({
          id:crypto.randomUUID(),kind,
          duration_seconds:kind==='manual_pulse' ? Number(duration) : null,
        }),
      })
      if (!response.ok) {
        const detail = (await response.json().catch(()=>null))?.detail
        throw Error(typeof detail==='string' ? detail : t('The request was rejected.'))
      }
    } catch (error) {
      setError((error as Error).message+t(' Check command history before sending another command.'))
    } finally {
      setRevision(value=>value+1)
      setBusy(false)
    }
  }

  const statusTone = (status:string)=>/ack|complete|success/.test(status)?'ok':/reject|fail|expired|lock/.test(status)?'crit':'warn'
  return <section className="subpanel" aria-labelledby="demo-irrigation-title">
    <div className="subpanel-head"><div><h3 id="demo-irrigation-title">{t('Demo irrigation commands')}</h3>
      <p className="hint">{t('Commands operate on the selected simulator. Emergency stop stays active until the simulator restarts.')}</p></div></div>
    <form className="control-row" onSubmit={request}>
      <label className="field">{t('Simulator command')}<select name="command" autoComplete="off" value={kind} onChange={event=>setKind(event.target.value as Kind)}>
        {Object.entries(labels).map(([value,label])=><option key={value} value={value}>{t(label)}</option>)}
      </select></label>
      {kind==='manual_pulse' && <label className="field">{t('Duration (seconds)')}<input name="duration" autoComplete="off" type="number" min="1" max="10" defaultValue="3" required/></label>}
      <button className={'button rect '+(kind==='emergency_stop'?'emergency':'')} type="submit" disabled={busy || unavailable} aria-busy={busy}>
        {kind==='emergency_stop'?<Octagon size={15} aria-hidden="true"/>:kind==='manual_pulse'?<Timer size={15} aria-hidden="true"/>:<Send size={15} aria-hidden="true"/>}{t('Send demo command')}</button>
    </form>
    <ConfirmDialog open={confirming} tone={kind==='emergency_stop'?'emergency':'default'} title={t('Send {label}?',{label:t(labels[kind])})}
      body={t('This sends the command to the simulator for the selected device. No physical irrigation hardware is controlled.')}
      confirmLabel={t('Send {label}',{label:locale==='ar'?t(labels[kind]):labels[kind].toLowerCase()})} onConfirm={()=>void submit()} onCancel={()=>setConfirming(false)}/>
    {error && <p role="alert" className="notice crit">{error}</p>}
    {unavailable && <p role="status" className="notice warn">{t('Command history is temporarily unavailable.')}</p>}
    {commands.length===0 ? <div className="empty"><p>{t('No commands recorded.')}</p></div> : <div className="table"><table>
      <thead><tr><th scope="col">{t('Requested')}</th><th scope="col">{t('Command')}</th><th scope="col">{t('Status')}</th><th scope="col">{t('Reason')}</th></tr></thead>
      <tbody>{commands.map(command=><tr key={command.id}><td>{dateTime(command.created_at)}</td>
        <td>{t(labels[command.kind])}</td><td><span className={'chip '+statusTone(command.status)}>{code('command',command.status)}</span></td><td>{command.reason ? code('reason',command.reason) : '—'}</td></tr>)}</tbody>
    </table></div>}
  </section>
}
