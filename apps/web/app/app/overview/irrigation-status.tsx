'use client'

import {AlertOctagon,Power,ShieldAlert,Wifi,Workflow} from 'lucide-react'
import {Gauge} from '../charts'
import {useI18n} from '../i18n'

type TelemetryValue = string | number | boolean | null

function reportedBoolean(value:TelemetryValue|undefined) {
  if (value === true || value === 1) return true
  if (value === false || value === 0) return false
  return undefined
}

export function IrrigationStatus({data,tank,remote}:{data:Record<string,TelemetryValue>|undefined,tank:number|null,remote?:boolean|null}) {
  const {t,code} = useI18n()
  const stop = reportedBoolean(data?.emergency_stop)
  const fault = reportedBoolean(data?.persistent_fault)
  const relay = reportedBoolean(data?.pump_relay_command_active)
  const rawState = typeof data?.state==='string' ? data.state : undefined
  const state = rawState===undefined ? t('Unavailable') : code('state',rawState)
  const row = (icon:React.ReactNode,label:string,text:string,tone:'ok'|'crit'|'warn'|'idle')=>
    <div className="status-row"><dt><span className="status-icon">{icon}</span>{label}</dt><dd><span className={'chip '+(tone==='idle'?'':tone)}><i className="dot"/>{text}</span></dd></div>
  return <section className="subpanel" aria-labelledby="irrigation-status-title">
    <div className="subpanel-head"><div><h3 id="irrigation-status-title">{t('Reported irrigation status')}</h3>
      <p className="hint">{t('States below come from the last device reading. The relay command does not measure water flow.')}</p></div></div>
    {(stop===true || fault===true) && <p className="notice crit" role="alert"><AlertOctagon size={16} aria-hidden="true"/><span>
      {stop===true && t('Device reported an active emergency stop. ')}
      {fault===true && t('Device reported a persistent fault.')}</span></p>}
    <div className="irrigation-body">
      <Gauge value={tank} color="var(--c-water)" label={t('Tank level')}/>
      <dl className="status-list">
        {row(<Workflow size={16}/>,t('Irrigation state'),state,rawState===undefined?'idle':'ok')}
        {row(<Power size={16}/>,t('Pump relay command'),t(relay===undefined?'Unavailable':relay?'Active':'Inactive'),relay===undefined?'idle':relay?'ok':'idle')}
        {row(<ShieldAlert size={16}/>,t('Emergency stop'),t(stop===undefined?'Unavailable':stop?'Active':'Inactive'),stop===undefined?'idle':stop?'crit':'ok')}
        {remote!==undefined && row(<Wifi size={16}/>,t('Remote control'),t(remote===null?'Unavailable':remote?'Enabled':'Disabled'),remote===null?'idle':remote?'ok':'warn')}
        {row(<AlertOctagon size={16}/>,t('Persistent fault'),t(fault===undefined?'Unavailable':fault?'Present':'Clear'),fault===undefined?'idle':fault?'crit':'ok')}
      </dl>
    </div>
  </section>
}
