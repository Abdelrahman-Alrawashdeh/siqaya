'use client'

import Link from 'next/link'
import {useEffect,useState} from 'react'
import {ArrowRight,Box,Cpu,LineChart,MapPinned,Radio,ShieldCheck,SlidersHorizontal,Sprout,Sprout as Plant} from 'lucide-react'
import {api} from '../api'
import {useI18n} from '../i18n'
import {Freshness,Gate,PageHeader} from '../kit'
import {PanelHead} from '../sections'
import {useWorkspace} from '../workspace'
import {Customize,DEFAULT_LAYOUT,type Layout} from './customize'
import {TrendsWidget} from './trends-widget'
import {DeviceAlerts} from './device-alerts'
import {IrrigationStatus} from './irrigation-status'
import {KpiGrid} from './kpi'
import {RecentEvents} from './recent-events'

export default function Overview() {
  const {t,num} = useI18n()
  const w = useWorkspace()
  const [layout,setLayout] = useState<Layout>(DEFAULT_LAYOUT)
  const [editing,setEditing] = useState(false)
  const [saving,setSaving] = useState(false)
  const [layoutError,setLayoutError] = useState('')

  useEffect(()=>{
    if (!w.orgId) return
    const controller = new AbortController()
    api<{layout:Layout}>(w.path+'/dashboard',{signal:controller.signal}).then(result=>{if(!controller.signal.aborted)setLayout(result.layout)}).catch(()=>{})
    return ()=>controller.abort()
  },[w.orgId,w.path])

  async function save(next:Layout) {
    setSaving(true);setLayoutError('')
    try {
      const result = await api<{layout:Layout}>(w.path+'/dashboard',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify(next)})
      setLayout(result.layout);setEditing(false)
    } catch (failure) {setLayoutError((failure as Error).message)}
    finally {setSaving(false)}
  }
  async function reset() {
    setSaving(true);setLayoutError('')
    try {await api(w.path+'/dashboard',{method:'DELETE'});setLayout(DEFAULT_LAYOUT);setEditing(false)}
    catch (failure) {setLayoutError((failure as Error).message)}
    finally {setSaving(false)}
  }

  const telemetry = w.canReadTelemetry
  const available = ['kpis','status','trends','alerts','summary','activity','shortcuts'].filter(id=>
    (id==='kpis'||id==='status'||id==='trends'||id==='alerts') ? telemetry : id==='activity' ? w.canReadAudit : true)
  const links = [
    {href:'/app/analytics',icon:LineChart,label:'Analytics',hint:'Trends over 24 hours, 7 and 30 days',show:telemetry},
    {href:'/app/twin',icon:Box,label:'Digital twin',hint:'Inspect the irrigation layout in 3D',show:telemetry},
    {href:'/app/farms',icon:Sprout,label:'Farms and zones',hint:'Organize your sites',show:w.canReadInventory},
    {href:'/app/devices',icon:Cpu,label:'Devices',hint:'Registered devices and connectivity',show:telemetry},
  ].filter(link=>link.show)

  const widget = (id:string)=>{
    switch (id) {
      case 'kpis': return <article className="panel pad wide" key={id} data-w="kpis">
        <PanelHead icon={<Cpu size={18}/>} title="Device telemetry" hint="Latest valid readings from the selected device."/>
        <Freshness/>
        {w.latest ? <KpiGrid readings={w.readings} stale={w.stale} hidden={layout.hidden_kpis}/> : w.readingsLoaded ? null : <div className="kpi-grid">{Array.from({length:7}).map((_,index)=><div key={index} className="skeleton" style={{height:112}}/>)}</div>}
      </article>
      case 'status': return w.latest ? <article className="panel pad" key={id} data-w="status"><IrrigationStatus data={w.latest.payload.irrigation} tank={w.tankValue} remote={w.org?.demo ? undefined : typeof w.latest.payload.configuration?.remote_commands==='boolean' ? w.latest.payload.configuration.remote_commands : null}/></article> : null
      case 'trends': return <article className="panel pad" key={id} data-w="trends">
        <PanelHead icon={<LineChart size={18}/>} title="Parameter trends" hint="Hourly averages stored for the selected device."/>
        <TrendsWidget key={'trends:'+w.device} path={w.apiDevicePath}/>
      </article>
      case 'alerts': return <article className="panel pad" key={id} data-w="alerts"><DeviceAlerts compact key={'alerts:'+w.device} canAcknowledge={w.isAdmin} path={w.apiDevicePath}/></article>
      case 'summary': return <article className="panel pad wide" key={id} data-w="summary" aria-label={t('Organization summary')}>
        <dl className="stat-strip">
          <div><span className="stat-ico"><Plant size={18} aria-hidden="true"/></span><dd className="num">{w.canReadInventory ? num(w.inventory?.farms.length ?? 0,0) : '—'}</dd><dt>{t('Farms')}</dt></div>
          <div><span className="stat-ico"><MapPinned size={18} aria-hidden="true"/></span><dd className="num">{w.canReadInventory ? num(w.inventory?.zones.length ?? 0,0) : '—'}</dd><dt>{t('Growing zones')}</dt></div>
          <div><span className="stat-ico"><Radio size={18} aria-hidden="true"/></span><dd className="num">{telemetry ? num(w.inventory?.devices.length ?? 0,0) : '—'}</dd><dt>{t('Active devices')}</dt></div>
          <div><span className="stat-ico"><ShieldCheck size={18} aria-hidden="true"/></span><dd className="word">{t(w.isAdmin?'Administrator':'Viewer')}</dd><dt>{t('Your role')}</dt></div>
        </dl>
      </article>
      case 'activity': return <article className="panel pad" key={id} data-w="activity">
        <PanelHead icon={<Sprout size={18}/>} title="Recent activity" hint="The latest changes made in this organization."/>
        <RecentEvents path={w.path} revision={w.auditRevision}/>
      </article>
      case 'shortcuts': return <nav className="quick-links wide" aria-label={t('Shortcuts')} key={id}>
        {links.map(link=>{const Icon=link.icon;return <Link key={link.href} href={link.href} className="quick panel interactive"><span className="panel-icon"><Icon size={18} aria-hidden="true"/></span>
          <span><strong>{t(link.label)}</strong><span className="hint">{t(link.hint)}</span></span><ArrowRight size={16} className="flip-rtl" aria-hidden="true"/></Link>})}
      </nav>
    }
  }
  const needsDevice = telemetry && layout.order.some(id=>['kpis','status','trends','alerts'].includes(id) && !layout.hidden.includes(id))
  const deviceWidgets = ['kpis','status','trends','alerts']
  const visible = layout.order.filter(id=>available.includes(id) && !layout.hidden.includes(id) && (!deviceWidgets.includes(id) || !!w.device))
  return <>
    <PageHeader title="Workspace overview" hint="Readings, irrigation status and organization data for {name}."
      actions={<button type="button" className="button outline sm" aria-expanded={editing} onClick={()=>setEditing(value=>!value)}><SlidersHorizontal size={14} aria-hidden="true"/>{t('Customize')}</button>}/>
    <Gate>
      {editing && <Customize layout={layout} available={available} saving={saving} error={layoutError} onSave={next=>void save(next)} onReset={()=>void reset()} onCancel={()=>{setEditing(false);setLayoutError('')}}/>}
      {needsDevice && (!w.inventory || !w.device) ? <Gate need="telemetry" device>{null}</Gate> : null}
      {visible.length===0 && <div className="panel empty"><SlidersHorizontal size={28} aria-hidden="true"/><p>{t('Every widget is hidden. Use Customize to show some.')}</p></div>}
      <div className="widgets">{visible.map(widget)}</div>
    </Gate>
  </>
}
