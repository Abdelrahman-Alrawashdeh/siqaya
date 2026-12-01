'use client'

import {useEffect,useState,type FormEvent} from 'react'
import {CheckCircle2,Plus,TriangleAlert} from 'lucide-react'
import {api,ApiError} from '../api'
import {CopyField} from '../copy-field'
import {useI18n} from '../i18n'
import {useWorkspace} from '../workspace'

export type Provisioning = {host:string,port:number,telemetry_topic:string,ca_certificate:string,automatic:boolean}
/** What the person needs to connect one device. `password` exists only here, in memory, until the panel is closed. */
export type Guide = {id:string,password:string,automatic:boolean,info?:Provisioning}
type Issued = {password:string,host:string,port:number,telemetry_topic:string,ca_certificate:string}

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZabcdefghijkmnopqrstuvwxyz23456789'
/** Fallback when the broker cannot be managed automatically: 24 symbols, about 140 bits, never sent to SIQAYA. */
function generatePassword() {
  const bytes = new Uint8Array(24)
  crypto.getRandomValues(bytes)
  return Array.from(bytes,byte=>ALPHABET[byte % ALPHABET.length]).join('')
}

/** Create (or rotate) the device's broker account through the API. Returns null when automatic provisioning is not configured. */
export async function issueCredentials(path:string,id:string):Promise<Guide|null> {
  try {
    const result = await api<Issued>(path+'/devices/'+encodeURIComponent(id)+'/credentials',{method:'POST'})
    return {id,password:result.password,automatic:true,info:{host:result.host,port:result.port,telemetry_topic:result.telemetry_topic,ca_certificate:result.ca_certificate,automatic:true}}
  } catch (failure) {
    if (failure instanceof ApiError && failure.status===503) return null
    throw failure
  }
}

export function RegisterDevice({onRegistered,onGuide}:{onRegistered:()=>void,onGuide:(guide:Guide)=>void}) {
  const {t} = useI18n()
  const w = useWorkspace()
  const [busy,setBusy] = useState(false)
  const [error,setError] = useState('')
  const [info,setInfo] = useState<Provisioning>()
  const zones = w.inventory?.zones ?? []
  const farmName = (id:string)=>w.inventory?.farms.find(farm=>farm.id===id)?.name ?? ''

  useEffect(()=>{
    const controller = new AbortController()
    api<Provisioning>(w.path+'/provisioning',{signal:controller.signal}).then(setInfo).catch(()=>{})
    return ()=>controller.abort()
  },[w.path])

  async function submit(event:FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    const id = String(fields.get('device')).trim()
    setBusy(true);setError('')
    try {
      await api(w.path+'/zones/'+encodeURIComponent(String(fields.get('zone')))+'/devices',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({device_id:id})})
      form.reset()
      w.bumpAudit()
      onRegistered()
      try {
        const automatic = await issueCredentials(w.path,id)
        onGuide(automatic ?? {id,password:generatePassword(),automatic:false,info})
      } catch {
        // registered, but the broker could not be reached: fall back to the manual guide and say so
        setError(t('The device was registered, but the broker could not be reached. Use the manual steps below, or press New password once the broker is running.'))
        onGuide({id,password:generatePassword(),automatic:false,info})
      }
    } catch (failure) {
      const message = (failure as Error).message
      setError(message==='SIQAYA Core could not complete that request.' ? t('The device could not be registered. Use letters, numbers, hyphens or underscores, and a name not already in use.') : message)
    } finally {setBusy(false)}
  }

  if (zones.length===0) return <div className="subpanel"><p className="notice info">{t('Create a farm and a growing zone first. Every device belongs to a zone.')}</p></div>
  return <form className="subpanel stack" onSubmit={event=>void submit(event)}>
    <h3 className="visually-hidden">{t('Register a device')}</h3>
    <div className="control-row">
      <label className="field">{t('Device identifier')}<input name="device" required maxLength={64} pattern="[A-Za-z0-9_\-]{1,64}" dir="ltr" placeholder="esp32-greenhouse-01" autoComplete="off" spellCheck={false}/></label>
      <label className="field">{t('Growing zone')}<select name="zone" autoComplete="off">{zones.map(zone=><option key={zone.id} value={zone.id}>{farmName(zone.farm_id)} — {zone.name}</option>)}</select></label>
      <button className="button sm rect" disabled={busy} aria-busy={busy}><Plus size={15} aria-hidden="true"/>{t('Register device')}</button>
    </div>
    <p className="hint">{t('Letters, numbers, hyphens and underscores. This is also the broker username.')}</p>
    {info && <p className="hint">{t(info.automatic ? 'The broker account is created automatically when you register.' : 'Automatic broker setup is not configured: you will get commands to run on the broker.')}</p>}
    {error && <p role="alert" className="notice crit"><TriangleAlert size={16} aria-hidden="true"/>{error}</p>}
  </form>
}

/** Everything needed to connect a device, shown once. */
export function ConnectGuide({guide,onClose}:{guide:Guide,onClose:()=>void}) {
  const {t} = useI18n()
  const info = guide.info
  const host = info?.host || 'mqtt.example.com'
  const ca = info?.ca_certificate || '-----BEGIN CERTIFICATE-----\nREPLACE_WITH_TRUSTED_CA\n-----END CERTIFICATE-----'
  const firmware = `#define SIQAYA_MQTT_HOST "${host}"\n#define SIQAYA_DEVICE_ID "${guide.id}"\n#define SIQAYA_DEVICE_PASSWORD "${guide.password}"\nstatic constexpr char SIQAYA_MQTT_CA[] = R"PEM(\n${ca}\n)PEM";`
  const topic = (info?.telemetry_topic ?? 'siqaya/v1/devices/{device_id}/telemetry').replace('{device_id}',guide.id)
  return <div className="subpanel stack" role="status" aria-label={t('Connect the new device')}>
    <h3>{t('Connect {id}',{id:guide.id})}</h3>
    <p className="notice warn"><TriangleAlert size={16} aria-hidden="true"/><span>{t('This password is shown once and is not stored by SIQAYA. Copy it now.')}</span></p>
    <ol className="steps-list">
      {guide.automatic ? <li><strong>{t('Broker account')}</strong>
        <span className="notice ok"><CheckCircle2 size={16} aria-hidden="true"/><span>{t('Created automatically on the broker. It works immediately; no commands or restart are needed.')}</span></span></li> :
        <li><strong>{t('Create the broker account')}</strong><span className="hint">{t('Run on the machine that hosts the MQTT broker, then restart the broker.')}</span>
          <CopyField label={t('Broker account command')} multiline value={`mosquitto_passwd -b infrastructure/mosquitto/runtime/passwords ${guide.id} '${guide.password}'\ndocker compose restart mqtt`}/></li>}
      <li><strong>{t('Configure the device')}</strong><span className="hint">{t('Put these values in the device firmware secrets header (secrets.h), next to your Wi-Fi name and password.')}</span>
        <CopyField label={t('Firmware secrets')} multiline value={firmware}/></li>
      <li><strong>{t('Check it connects')}</strong><span className="hint">{t('Power the device. It appears as Reporting within a minute once it publishes telemetry to {topic} on port {port}.',{topic,port:info?.port ?? 8883})}</span></li>
    </ol>
    <button type="button" className="button outline sm" onClick={onClose}>{t('Done')}</button>
  </div>
}
