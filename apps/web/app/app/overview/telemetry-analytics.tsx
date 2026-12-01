'use client'

import {useEffect,useMemo,useState} from 'react'
import {LineChart,RefreshCw} from 'lucide-react'
import {AreaChart} from '../charts'
import {useI18n} from '../i18n'
import {metricMeta} from './metrics'

type Bucket = {start:string,count:number,minimum:number|null,mean:number|null,maximum:number|null}
type Analytics = {start:string,end:string,truncated:boolean,buckets:Bucket[]}
type Metric = readonly [string,string,string,string]
const dateOptions:Intl.DateTimeFormatOptions = {month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'UTC'}

export function TelemetryAnalytics({path,metrics,defaultOpen=false}:{path:string,metrics:readonly Metric[],defaultOpen?:boolean}) {
  const {t,num,dateTime} = useI18n()
  const formatNumber = {format:(value:number)=>num(value)}
  const formatDate = {format:(date:Date)=>dateTime(date,dateOptions)}
  const [open,setOpen] = useState(defaultOpen)
  const [field,setField] = useState(metrics[0][0])
  const [hours,setHours] = useState('24')
  const [result,setResult] = useState<Analytics>()
  const [error,setError] = useState(false)
  const [revision,setRevision] = useState(0)
  const metric = metrics.find(item=>item[0]===field) ?? metrics[0]

  useEffect(()=>{
    if (!open) return
    const controller = new AbortController()
    const query = new URLSearchParams({field,hours})
    async function load() {
      try {
        const response = await fetch(path+'/analytics?'+query,{cache:'no-store',signal:controller.signal})
        if (!response.ok) throw Error()
        const data:Analytics = await response.json()
        if (!controller.signal.aborted) setResult(data)
      } catch {
        if (!controller.signal.aborted) setError(true)
      }
    }
    void load()
    return ()=>controller.abort()
  },[open,path,field,hours,revision])

  function clear() {
    setResult(undefined)
    setError(false)
  }
  function number(value:number|null) {
    return value===null ? '—' : formatNumber.format(value)+(metric[2]===' lx' ? ' '+t('lx') : metric[2])
  }
  const recorded = result?.buckets.filter(bucket=>bucket.mean!==null) ?? []
  const range = recorded.map(bucket=>bucket.mean!)
  const floor = Math.min(...range)
  const ceiling = Math.max(...range)
  const points = useMemo(()=>(result?.buckets ?? []).map(bucket=>({t:bucket.start,mean:bucket.mean,min:bucket.minimum,max:bucket.maximum})),[result])

  return <section className="subpanel" aria-labelledby="analytics-title">
    <div className="subpanel-head">
      <div><h3 id="analytics-title">{t('Historical analytics')}</h3><p className="hint">{t('Hourly or daily averages with the minimum–maximum range, in UTC.')}</p></div>
      <button className="button outline sm" type="button" aria-expanded={open}
        onClick={()=>{clear();setOpen(value=>!value)}}><LineChart size={15} aria-hidden="true"/>{t(open?'Hide trends':'Explore trends')}</button>
    </div>
    {open && <div className="fade-in">
      <div className="control-row">
        <label className="field">{t('Sensor')}<select name="sensor" autoComplete="off" value={field} onChange={event=>{clear();setField(event.target.value)}}>
          {metrics.map(([value,label])=><option key={value} value={value}>{t(label)}</option>)}
        </select></label>
        <label className="field">{t('Period')}<select name="period" autoComplete="off" value={hours} onChange={event=>{clear();setHours(event.target.value)}}>
          <option value="24">{t('24 hours')}</option><option value="168">{t('7 days')}</option><option value="720">{t('30 days')}</option>
        </select></label>
        <button className="button outline sm" type="button" onClick={()=>{clear();setRevision(value=>value+1)}}><RefreshCw size={14} aria-hidden="true"/>{t('Refresh')}</button>
      </div>
      {error ? <p role="alert" className="notice crit">{t('Historical readings could not be loaded.')}</p> : !result ? <div role="status" aria-label={t('Loading trends')}><div className="skeleton" style={{height:240}}/><span className="visually-hidden">{t('Loading trends…')}</span></div> : <>
        <p className="hint">{t(hours==='24'?'Hourly periods in UTC. The latest period may be in progress.':'Daily periods in UTC. The latest period may be in progress.')}</p>
        {result.truncated && <p role="status" className="notice info">{t('Showing results from the 10,000 most recent readings in this period.')}</p>}
        {recorded.length===0 ? <div className="empty"><LineChart size={28} aria-hidden="true"/><p>{t('No valid readings for this sensor in the selected period.')}</p></div> : <>
          <p className="chart-range">{t('Average range')} <b className="num">{number(floor)}</b> {t('to')} <b className="num">{number(ceiling)}</b></p>
          <AreaChart points={points} color={metricMeta[field]?.color ?? 'var(--accent)'} format={value=>formatNumber.format(value)+(metric[2]===' lx' ? ' '+t('lx') : metric[2])}
            formatTime={iso=>formatDate.format(new Date(iso))} label={t('{label} trend, {period}',{label:t(metric[1]),period:t(hours==='24'?'24 hours':hours==='168'?'7 days':'30 days')})}/>
          <details className="analytics-details"><summary>{t('View data table')}</summary><div className="table"><table>
            <thead><tr><th scope="col">{t('Period start (UTC)')}</th><th scope="col">{t('Valid samples')}</th>
              <th scope="col">{t('Minimum')}</th><th scope="col">{t('Average')}</th><th scope="col">{t('Maximum')}</th></tr></thead>
            <tbody>{result.buckets.map(bucket=><tr key={bucket.start}>
              <th scope="row"><time dateTime={bucket.start}>{formatDate.format(new Date(bucket.start))}</time></th>
              <td>{num(bucket.count,0)}</td><td>{number(bucket.minimum)}</td><td>{number(bucket.mean)}</td><td>{number(bucket.maximum)}</td>
            </tr>)}</tbody>
          </table></div></details>
        </>}
      </>}
    </div>}
  </section>
}
