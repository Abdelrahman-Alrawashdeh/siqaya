'use client'

import {Activity} from 'lucide-react'
import {useI18n} from '../i18n'
import {Freshness,Gate,PageHeader} from '../kit'
import {PanelHead} from '../sections'
import {useWorkspace} from '../workspace'
import {KpiGrid} from '../overview/kpi'
import {metrics} from '../overview/metrics'

export default function Telemetry() {
  const {t,num,dateTime,code} = useI18n()
  const w = useWorkspace()
  return <>
    <PageHeader title="Live telemetry" hint="Every valid reading the selected device reported recently."/>
    <Gate need="telemetry" device>
      <article className="panel pad">
        <PanelHead icon={<Activity size={18}/>} title="Device telemetry" hint="Latest valid readings from the selected device."/>
        <Freshness/>
        {w.latest ? <KpiGrid readings={w.readings} stale={w.stale}/> : <div className="kpi-grid">{Array.from({length:7}).map((_,index)=><div key={index} className="skeleton" style={{height:112}}/>)}</div>}
      </article>
      <article className="panel pad">
        <PanelHead icon={<Activity size={18}/>} title="Recent readings" hint="Values marked unavailable were reported as invalid by the device."/>
        <div className="table scroll-y tall" tabIndex={0} role="region" aria-label={t('Recent readings')}><table>
          <thead><tr><th scope="col">{t('Received')}</th>{metrics.map(([key,label])=><th key={key} scope="col">{t(label)}</th>)}<th scope="col">{t('Irrigation state')}</th></tr></thead>
          <tbody>{w.readings.map((reading,index)=>{
            const state = reading.payload.irrigation?.state
            return <tr key={reading.received_at+index}><td>{dateTime(reading.received_at)}</td>
              {metrics.map(([key,,unit,valid])=>{const value=reading.payload.sensors[key];return <td key={key}>{reading.payload.sensors[valid]===true && typeof value==='number' ? num(value)+(unit===' lx' ? '' : '') : <span className="muted">{t('Unavailable')}</span>}</td>})}
              <td>{typeof state==='string' ? code('state',state) : '—'}</td></tr>})}</tbody>
        </table></div>
      </article>
    </Gate>
  </>
}
