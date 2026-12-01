'use client'

import {useState} from 'react'
import {FileSpreadsheet,FileText,FileDown} from 'lucide-react'
import {useI18n} from '../i18n'

export function TelemetryReports({devicePath}:{devicePath:string}) {
  const {t} = useI18n()
  const [start,setStart] = useState('')
  const [through,setThrough] = useState('')
  const valid = !start || !through || start <= through
  const query = new URLSearchParams()
  if (start) query.set('start',start+'T00:00:00Z')
  if (through) {
    const next = new Date(through+'T00:00:00Z')
    next.setUTCDate(next.getUTCDate()+1)
    if (Number.isFinite(next.getTime())) query.set('end',next.toISOString())
  }
  const suffix = query.size ? '?'+query.toString() : ''
  return <section className="subpanel" aria-labelledby="telemetry-reports-title">
    <div className="subpanel-head"><div><h3 id="telemetry-reports-title">{t('Telemetry reports')}</h3>
      <p className="hint">{t('Exports include up to the 2,000 most recent matching readings. Dates are in UTC.')}</p></div></div>
    <div className="control-row">
      <label className="field">{t('From')}<input name="from" autoComplete="off" type="date" value={start} max={through || undefined} onChange={event=>setStart(event.target.value)}/></label>
      <label className="field">{t('Through')}<input name="through" autoComplete="off" type="date" value={through} min={start || undefined} onChange={event=>setThrough(event.target.value)}/></label>
    </div>
    {valid ? <div className="control-row downloads">
      <a className="button outline sm" href={devicePath+'/telemetry.csv'+suffix}><FileDown size={15} aria-hidden="true"/>{t('Download CSV')}</a>
      <a className="button outline sm" href={devicePath+'/telemetry.xlsx'+suffix}><FileSpreadsheet size={15} aria-hidden="true"/>{t('Download Excel')}</a>
      <a className="button outline sm" href={devicePath+'/telemetry.pdf'+suffix}><FileText size={15} aria-hidden="true"/>{t('Download PDF summary')}</a>
    </div> : <p className="notice crit" role="alert">{t('The start date must be on or before the end date.')}</p>}
  </section>
}
