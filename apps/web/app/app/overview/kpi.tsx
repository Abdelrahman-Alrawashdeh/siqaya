'use client'

import {Sparkline} from '../charts'
import {useI18n} from '../i18n'
import {metricMeta,metrics} from './metrics'
import type {Reading} from './types'

const short:Record<string,string> = {air_temperature:'Air temp.',water_temperature:'Water temp.'}

/** Compact KPI row: only real, valid readings; invalid or missing values are shown as unavailable, never estimated. */
export function KpiGrid({readings,stale,hidden=[]}:{readings:Reading[],stale:boolean,hidden?:string[]}) {
  const {t,num} = useI18n()
  const latest = readings[0]
  const chronological = [...readings].reverse()
  return <div className="kpi-grid" data-stale={stale||undefined}>
    {metrics.filter(([key])=>!hidden.includes(key)).map(([key,label,unit,valid])=>{
      const meta = metricMeta[key]
      const Icon = meta.icon
      const raw = latest.payload.sensors[key]
      const ok = latest.payload.sensors[valid]===true && typeof raw==='number'
      const series = chronological.map(reading=>{const value=reading.payload.sensors[key];return reading.payload.sensors[valid]===true&&typeof value==='number'?value:null})
      return <div key={key} className="kpi" data-ok={ok} style={{'--c':meta.color} as React.CSSProperties}>
        <div className="kpi-head"><span className="kpi-icon"><Icon size={18} aria-hidden="true"/></span><p className="kpi-label" title={t(label)}>{t(short[key] ?? label)}</p></div>
        <p className="kpi-value num">{ok?<>{num(raw)}<small>{t(unit.trim())}</small></>:<span className="kpi-na">{t('Unavailable')}</span>}</p>
        <p className="kpi-state" data-tone={!ok?'off':stale?'warn':'ok'}>{!ok?t('Invalid reading'):stale?t('Stale'):t('Live')}</p>
        <Sparkline values={series} color={meta.color}/>
      </div>
    })}
  </div>
}
