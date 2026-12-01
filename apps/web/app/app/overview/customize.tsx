'use client'

import {useState} from 'react'
import {ArrowDown,ArrowUp,RotateCcw,SlidersHorizontal} from 'lucide-react'
import {useI18n} from '../i18n'
import {metrics} from './metrics'

export type Layout = {order:string[],hidden:string[],hidden_kpis:string[]}
export const WIDGET_LABELS:Record<string,string> = {
  kpis:'Sensor readings',status:'Irrigation status',trends:'Parameter trends',alerts:'Device alerts',summary:'Organization summary',activity:'Recent activity',shortcuts:'Shortcuts',
}
export const DEFAULT_LAYOUT:Layout = {order:Object.keys(WIDGET_LABELS),hidden:[],hidden_kpis:[]}

/** Reorder, hide and show the overview widgets. Saved per user and organization on the server. */
export function Customize({layout,available,saving,error,onSave,onReset,onCancel}:{layout:Layout,available:string[],saving:boolean,error:string,onSave:(layout:Layout)=>void,onReset:()=>void,onCancel:()=>void}) {
  const {t} = useI18n()
  const [draft,setDraft] = useState<Layout>({order:[...layout.order],hidden:[...layout.hidden],hidden_kpis:[...layout.hidden_kpis]})
  const order = draft.order.filter(id=>available.includes(id))
  const toggle = (list:'hidden'|'hidden_kpis',id:string)=>setDraft(current=>({...current,[list]:current[list].includes(id) ? current[list].filter(item=>item!==id) : [...current[list],id]}))
  const move = (id:string,delta:number)=>setDraft(current=>{
    const items = current.order.filter(item=>available.includes(item))
    const from = items.indexOf(id), to = from+delta
    if (to<0||to>=items.length) return current
    ;[items[from],items[to]] = [items[to],items[from]]
    return {...current,order:[...items,...current.order.filter(item=>!available.includes(item))]}
  })
  return <section className="panel pad customize" aria-labelledby="customize-title">
    <div className="panel-head"><span className="panel-icon"><SlidersHorizontal size={18}/></span><div><h2 id="customize-title">{t('Customize overview')}</h2><p className="hint">{t('Choose what appears and in which order. This is saved for your account in this organization.')}</p></div></div>
    <ul className="widget-list">{order.map((id,index)=><li key={id}>
      <label className="check"><input name={"show-"+id} autoComplete="off" type="checkbox" checked={!draft.hidden.includes(id)} onChange={()=>toggle('hidden',id)}/><span>{t(WIDGET_LABELS[id])}</span></label>
      <span className="row-actions">
        <button type="button" className="icon-button" disabled={index===0} onClick={()=>move(id,-1)} aria-label={t('Move {name} up',{name:t(WIDGET_LABELS[id])})}><ArrowUp size={16} aria-hidden="true"/></button>
        <button type="button" className="icon-button" disabled={index===order.length-1} onClick={()=>move(id,1)} aria-label={t('Move {name} down',{name:t(WIDGET_LABELS[id])})}><ArrowDown size={16} aria-hidden="true"/></button>
      </span>
    </li>)}</ul>
    {available.includes('kpis') && <fieldset><legend>{t('Sensors shown in the readings widget')}</legend><div className="kpi-choices">{metrics.map(([key,label])=>
      <label key={key} className="check"><input name={"kpi-"+key} autoComplete="off" type="checkbox" checked={!draft.hidden_kpis.includes(key)} onChange={()=>toggle('hidden_kpis',key)}/><span>{t(label)}</span></label>)}</div></fieldset>}
    {error && <p role="alert" className="notice crit">{t(error)}</p>}
    <div className="control-row">
      <button type="button" className="button sm rect" disabled={saving} aria-busy={saving} onClick={()=>onSave(draft)}>{t('Save layout')}</button>
      <button type="button" className="button outline sm rect" disabled={saving} onClick={onCancel}>{t('Cancel')}</button>
      <button type="button" className="button ghost sm" disabled={saving} onClick={onReset}><RotateCcw size={14} aria-hidden="true"/>{t('Reset to default')}</button>
    </div>
  </section>
}
