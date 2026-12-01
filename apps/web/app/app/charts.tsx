'use client'

import {useEffect,useId,useMemo,useRef,useState} from 'react'
import {useI18n} from './i18n'

/** Compact trend line. `values` are chronological; null breaks the line instead of inventing data. */
export function Sparkline({values,color,height=34}:{values:(number|null)[],color:string,height?:number}) {
  const id = useId()
  const geometry = useMemo(()=>{
    const real = values.filter((value):value is number=>value!==null)
    if (real.length<2) return null
    const min = Math.min(...real), max = Math.max(...real), span = max-min || 1
    const width = 120, step = width/Math.max(values.length-1,1)
    const segments:string[][] = [[]]
    values.forEach((value,index)=>{
      if (value===null) {if(segments[segments.length-1].length)segments.push([]);return}
      segments[segments.length-1].push((index*step).toFixed(1)+','+(height-3-((value-min)/span)*(height-8)).toFixed(1))
    })
    return {segments:segments.filter(segment=>segment.length>1),width}
  },[values,height])
  if (!geometry) return <div className="spark-empty" style={{height}} aria-hidden="true"/>
  return <svg className="spark" viewBox={'0 0 '+geometry.width+' '+height} width="100%" height={height} preserveAspectRatio="none" aria-hidden="true">
    <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={color} stopOpacity=".32"/><stop offset="1" stopColor={color} stopOpacity="0"/></linearGradient></defs>
    {geometry.segments.map((segment,index)=><g key={index}>
      <polygon points={segment.join(' ')+' '+segment[segment.length-1].split(',')[0]+','+height+' '+segment[0].split(',')[0]+','+height} fill={'url(#'+id+')'}/>
      <polyline points={segment.join(' ')} fill="none" stroke={color} strokeWidth="1.6" strokeLinejoin="round" strokeLinecap="round" vectorEffect="non-scaling-stroke"/>
    </g>)}
  </svg>
}

/** Radial gauge, 0–100 %. */
export function Gauge({value,color,label}:{value:number|null,color:string,label:string}) {
  const {t,num} = useI18n()
  const radius = 52, circumference = Math.PI*radius // half circle
  const fill = value===null ? 0 : Math.min(100,Math.max(0,value))/100
  return <figure className="gauge" aria-label={value===null ? t('{label}: unavailable',{label}) : label+': '+num(Math.round(value),0)+'%'}>
    <svg viewBox="0 0 130 78" aria-hidden="true">
      <path d="M13 65a52 52 0 0 1 104 0" fill="none" stroke="var(--border)" strokeWidth="10" strokeLinecap="round"/>
      <path d="M13 65a52 52 0 0 1 104 0" fill="none" stroke={color} strokeWidth="10" strokeLinecap="round"
        strokeDasharray={circumference} strokeDashoffset={circumference*(1-fill)} style={{transition:'stroke-dashoffset 700ms var(--ease-out)'}}/>
    </svg>
    <figcaption><div className="gauge-num"><strong className="num">{value===null?'—':num(Math.round(value),0)}</strong>{value!==null && <span>%</span>}</div><small>{label}</small></figcaption>
  </figure>
}

export type Point = {t:string,mean:number|null,min:number|null,max:number|null}

/** Time-series area chart with a min–max band around the mean, hover read-out and honest gaps. */
export function AreaChart({points,color,format,label,formatTime}:{points:Point[],color:string,format:(value:number)=>string,label:string,formatTime:(iso:string)=>string}) {
  const id = useId()
  const box = useRef<SVGSVGElement>(null)
  const wrap = useRef<HTMLDivElement>(null)
  const [hover,setHover] = useState<number|null>(null)
  const [W,setW] = useState(800)
  useEffect(()=>{
    const node = wrap.current
    if (!node) return
    const observe = new ResizeObserver(()=>setW(Math.max(280,Math.round(node.clientWidth))))
    observe.observe(node)
    setW(Math.max(280,Math.round(node.clientWidth)))
    return ()=>observe.disconnect()
  },[])
  const H = Math.round(Math.min(300,Math.max(200,W*0.24))), padL = 46, padR = 14, padT = 14, padB = 28
  const model = useMemo(()=>{
    const values = points.flatMap(point=>[point.min,point.max,point.mean]).filter((value):value is number=>value!==null)
    if (!values.length) return null
    let lo = Math.min(...values), hi = Math.max(...values)
    if (hi===lo) {lo-=1;hi+=1}
    const pad = (hi-lo)*0.12
    lo -= pad;hi += pad
    const x = (index:number)=>padL+(points.length===1?(W-padL-padR)/2:(index/(points.length-1))*(W-padL-padR))
    const y = (value:number)=>padT+(1-(value-lo)/(hi-lo))*(H-padT-padB)
    const lines:number[][] = [[]]
    points.forEach((point,index)=>{
      if (point.mean===null) {if(lines[lines.length-1].length)lines.push([]);return}
      lines[lines.length-1].push(index)
    })
    return {lo,hi,x,y,lines:lines.filter(line=>line.length>0)}
  },[points,W,H])
  if (!model) return null
  const {x,y,lo,hi,lines} = model
  const ticks = [0,1,2,3].map(index=>lo+((hi-lo)*index)/3)
  const current = hover===null ? null : points[hover]
  function move(event:React.PointerEvent<SVGSVGElement>) {
    const rect = box.current!.getBoundingClientRect()
    const ratio = ((event.clientX-rect.left)/rect.width*W-padL)/(W-padL-padR)
    const index = Math.round(Math.min(1,Math.max(0,ratio))*(points.length-1))
    setHover(points[index]?.mean===null ? null : index)
  }
  const labelIdx = [0,Math.floor((points.length-1)/2),points.length-1].filter((value,index,all)=>all.indexOf(value)===index)
  return <div className="chart" role="img" aria-label={label} ref={wrap}>
    <svg ref={box} viewBox={'0 0 '+W+' '+H} width="100%" onPointerMove={move} onPointerLeave={()=>setHover(null)} className="chart-svg">
      <defs><linearGradient id={id} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={color} stopOpacity=".28"/><stop offset="1" stopColor={color} stopOpacity="0"/></linearGradient></defs>
      {ticks.map(tick=><g key={tick}><line x1={padL} x2={W-padR} y1={y(tick)} y2={y(tick)} stroke="var(--border)" strokeDasharray="2 5"/>
        <text x={padL-8} y={y(tick)+4} textAnchor="end" className="axis">{format(tick)}</text></g>)}
      {lines.map((line,index)=>{
        const band = line.filter(i=>points[i].min!==null&&points[i].max!==null)
        return <g key={index}>
          {band.length>1 && <path className="band" fill={color} opacity=".12" d={'M'+band.map(i=>x(i)+','+y(points[i].max!)).join('L')+'L'+[...band].reverse().map(i=>x(i)+','+y(points[i].min!)).join('L')+'Z'}/>}
          {line.length>1 && <path d={'M'+line.map(i=>x(i)+','+y(points[i].mean!)).join('L')+'L'+x(line[line.length-1])+','+(H-padB)+'L'+x(line[0])+','+(H-padB)+'Z'} fill={'url(#'+id+')'}/>}
          <path className="chart-line" d={'M'+line.map(i=>x(i)+','+y(points[i].mean!)).join('L')} fill="none" stroke={color} strokeWidth="2.2" strokeLinejoin="round" strokeLinecap="round"/>
          {line.length===1 && <circle cx={x(line[0])} cy={y(points[line[0]].mean!)} r="3.5" fill={color}/>}
        </g>})}
      {labelIdx.map(index=><text key={index} x={x(index)} y={H-6} textAnchor={index===0?'start':index===points.length-1?'end':'middle'} className="axis">{formatTime(points[index].t)}</text>)}
      {hover!==null && current && current.mean!==null && <g>
        <line x1={x(hover)} x2={x(hover)} y1={padT} y2={H-padB} stroke="var(--text-2)" strokeOpacity=".5"/>
        <circle cx={x(hover)} cy={y(current.mean)} r="5" fill={color} stroke="var(--surface)" strokeWidth="2"/>
      </g>}
    </svg>
    {hover!==null && current && current.mean!==null && <div className="chart-tip" style={{insetInlineStart:Math.min(Math.max(x(hover)/W*100,12),88)+'%'}}>
      <b className="num">{format(current.mean)}</b><span>{formatTime(current.t)}</span>
      {current.min!==null && current.max!==null && <small className="num">{format(current.min)} – {format(current.max)}</small>}
    </div>}
  </div>
}
