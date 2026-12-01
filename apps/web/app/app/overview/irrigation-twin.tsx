'use client'

import {useMemo,useState} from 'react'
import dynamic from 'next/dynamic'
import {Box,Info,X} from 'lucide-react'
import {useI18n} from '../i18n'
import type {TwinValues} from './twin-scene'

function TwinLoading() {
  const {t} = useI18n()
  return <div role="status" aria-label={t('Loading the 3D view')}><div className="skeleton" style={{height:320}}/><span className="visually-hidden">{t('Loading the 3D view…')}</span></div>
}
const TwinScene = dynamic(()=>import('./twin-scene'),{ssr:false,loading:()=> <TwinLoading/>})

type Detail = {title:string,note:string,rows:[string,string][]}

type Tr = (text:string,params?:Record<string,string|number>)=>string
function details(id:string,v:TwinValues,t:Tr,num:(value:number)=>string):Detail {
  const n = (value:number|null|undefined,unit:string)=>value===null||value===undefined?t('Unavailable'):num(value)+unit
  switch (id) {
    case 'tank': return {title:t('Water tank'),note:t('Fill height follows the latest valid tank level. The vessel itself is a representative model.'),rows:[[t('Tank level'),n(v.tank,' %')],[t('Source'),t('Device reading')]]}
    case 'pump': return {title:t('Pump'),note:t('Colour follows the pump relay command. The command does not measure flow or confirm that water moved.'),rows:[[t('Pump relay command'),t(v.relay===null?'Unavailable':v.relay?'Active':'Inactive')],[t('Source'),t('Device reading')]]}
    case 'controller': return {title:t('Controller (ESP32-S3)'),note:t('SIQAYA Edge publishes telemetry over TLS MQTT. Local irrigation interlocks run on the device. Model only.'),rows:[[t('Link'),'TLS MQTT'],[t('Source'),t('Illustrative model')]]}
    case 'probe': return {title:t('Soil moisture probe'),note:t('Use the root-zone section to see the illustrative root layout. Roots are not measured.'),rows:[[t('Soil moisture'),n(v.soil,' %')],[t('Source'),t('Device reading')]]}
    default: return {title:t('Climate and light sensors'),note:t('Latest valid readings from the device. Mast position is illustrative.'),rows:[[t('Air temperature'),n(v.airTemperature,' °C')],[t('Air humidity'),n(v.airHumidity,' %')],[t('Light'),n(v.light,' '+t('lx'))],[t('Water temperature'),n(v.waterTemperature,' °C')],[t('pH'),n(v.ph,'')]]}
  }
}

export function IrrigationTwin({values,defaultOpen=false}:{values:TwinValues,defaultOpen?:boolean}) {
  const {t,num} = useI18n()
  const [open,setOpen] = useState(defaultOpen)
  const [selected,setSelected] = useState<string|null>(null)
  const detail = useMemo(()=>selected?details(selected,values,t,num):null,[selected,values,t,num])
  return <section className="subpanel" aria-labelledby="irrigation-twin-title">
    <div className="subpanel-head"><div><h3 id="irrigation-twin-title">{t('Irrigation digital twin')}</h3>
      <p className="hint">{t('The schematic links the latest tank level and pump relay command to a representative layout.')}</p></div>
      <button className="button outline sm" type="button" aria-expanded={open} onClick={()=>{setSelected(null);setOpen(value=>!value)}}>
        <Box size={15} aria-hidden="true"/>{t(open?'Hide 3D view':'Show 3D view')}</button></div>
    {open && <div className="twin-view fade-in">
      <TwinScene values={values} selected={selected} onSelect={setSelected}/>
      <div className="inspector" aria-live="polite">
        {detail ? <div><div className="inspector-head"><h4>{detail.title}</h4><button type="button" className="icon-button" aria-label={t('Close inspector')} onClick={()=>setSelected(null)}><X size={16} aria-hidden="true"/></button></div>
          <p className="hint">{detail.note}</p>
          <dl className="inspector-rows">{detail.rows.map(([label,value])=><div key={label}><dt>{label}</dt><dd className="num">{value}</dd></div>)}</dl></div>
          : <p className="hint"><Info size={14} aria-hidden="true"/> {t('Select a marker to inspect a component. Only tank fill and pump colour are bound to telemetry; geometry is representative, not a site survey.')}</p>}
      </div>
    </div>}
  </section>
}
