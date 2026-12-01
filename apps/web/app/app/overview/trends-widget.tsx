'use client'

import Link from 'next/link'
import {useEffect,useMemo,useState} from 'react'
import {ArrowRight} from 'lucide-react'
import {AreaChart} from '../charts'
import {useI18n} from '../i18n'
import {metricMeta,metrics} from './metrics'

type Bucket = {start:string,count:number,minimum:number|null,mean:number|null,maximum:number|null}
type Analytics = {buckets:Bucket[]}
const dateOptions:Intl.DateTimeFormatOptions = {month:'short',day:'numeric',hour:'2-digit',minute:'2-digit',timeZone:'UTC'}
const periods = [['24','24 hours'],['168','7 days']] as const

/** Overview chart: real stored averages for one sensor at a time. Nothing is interpolated or estimated. */
export function TrendsWidget({path}:{path:string}) {
  const {t,num,dateTime} = useI18n()
  const [field,setField] = useState<string>(metrics[0][0])
  const [hours,setHours] = useState('24')
  const [result,setResult] = useState<Analytics>()
  const [error,setError] = useState(false)
  const metric:readonly [string,string,string,string] = metrics.find(item=>item[0]===field) ?? metrics[0]

  useEffect(()=>{
    const controller = new AbortController()
    setResult(undefined);setError(false)
    fetch(path+'/analytics?'+new URLSearchParams({field,hours}),{cache:'no-store',signal:controller.signal})
      .then(response=>{if(!response.ok)throw Error();return response.json()})
      .then((data:Analytics)=>{if(!controller.signal.aborted)setResult(data)})
      .catch(()=>{if(!controller.signal.aborted)setError(true)})
    return ()=>controller.abort()
  },[path,field,hours])

  const points = useMemo(()=>(result?.buckets ?? []).map(bucket=>({t:bucket.start,mean:bucket.mean,min:bucket.minimum,max:bucket.maximum})),[result])
  const recorded = points.filter(point=>point.mean!==null)
  const unit = metric[2]===' lx' ? ' '+t('lx') : metric[2]
  const latest = recorded.at(-1)?.mean ?? null

  return <div className="trends">
    <div className="trends-bar">
      <div className="chip-tabs" role="group" aria-label={t('Sensor')}>
        {metrics.map(([key,label])=><button key={key} type="button" className="chip-tab" aria-pressed={key===field} style={{'--c':metricMeta[key].color} as React.CSSProperties} onClick={()=>setField(key)}>{t(label)}</button>)}
      </div>
      <div className="seg" role="group" aria-label={t('Period')}>
        {periods.map(([value,label])=><button key={value} type="button" aria-pressed={hours===value} onClick={()=>setHours(value)}>{t(label)}</button>)}
      </div>
    </div>
    {error ? <p role="alert" className="notice crit">{t('Historical readings could not be loaded.')}</p>
      : !result ? <div role="status" aria-label={t('Loading trends')}><div className="skeleton" style={{height:220}}/><span className="visually-hidden">{t('Loading trends…')}</span></div>
      : recorded.length===0 ? <div className="empty"><p>{t('No valid readings for this sensor in the selected period.')}</p></div>
      : <>
        <p className="trend-now"><span className="num">{latest===null?'—':num(latest)}</span><small>{unit.trim()}</small><span className="hint">{t('Latest hourly average')}</span></p>
        <AreaChart points={points} color={metricMeta[field]?.color ?? 'var(--accent)'} format={value=>num(value)+(metric[2]===' lx' ? ' '+t('lx') : metric[2])}
          formatTime={iso=>dateTime(new Date(iso),dateOptions)} label={t('{label} trend, {period}',{label:t(metric[1]),period:t(hours==='24'?'24 hours':'7 days')})}/>
      </>}
    <Link className="link-arrow" href="/app/analytics">{t('Open full analytics')}<ArrowRight size={14} className="flip-rtl" aria-hidden="true"/></Link>
  </div>
}
