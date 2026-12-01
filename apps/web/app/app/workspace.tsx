'use client'

import {createContext,useCallback,useContext,useEffect,useMemo,useRef,useState} from 'react'
import {api,STALE_MS,type Inventory,type Org} from './api'
import type {LiveState} from './shell'
import type {TwinValues} from './overview/twin-scene'
import type {Reading} from './overview/types'

type Workspace = {
  loaded:boolean,email:string,orgs:Org[],org?:Org,orgId:string,selectOrg:(id:string)=>void,
  inventory?:Inventory,refreshInventory:()=>Promise<void>,
  device:string,selectDevice:(id:string)=>void,
  readings:Reading[],readingsLoaded:boolean,latest?:Reading,stale:boolean,minutes:number,live:LiveState,
  twinValues:TwinValues,tankValue:number|null,
  path:string,devicePath:string,apiDevicePath:string,
  failure:string,setFailure:(message:string)=>void,
  canReadInventory:boolean,canReadTelemetry:boolean,canWriteInventory:boolean,isAdmin:boolean,canReadAudit:boolean,
  auditRevision:number,bumpAudit:()=>void,
  signOut:()=>Promise<void>,
}
const Ctx = createContext<Workspace|null>(null)
export const useWorkspace = ()=>{
  const value = useContext(Ctx)
  if (!value) throw Error('useWorkspace must be used inside WorkspaceProvider')
  return value
}

/** One place for the session, organization, selected device and the live telemetry stream. Pages only read from it. */
export function WorkspaceProvider({children}:{children:React.ReactNode}) {
  const [orgs,setOrgs] = useState<Org[]>([])
  const [email,setEmail] = useState('')
  const [orgId,setOrgId] = useState('')
  const [loaded,setLoaded] = useState(false)
  const [inventory,setInventory] = useState<Inventory>()
  const [device,setDevice] = useState('')
  const selected = useRef('')
  selected.current = device
  const [readings,setReadings] = useState<Reading[]>([])
  const [readingsLoaded,setReadingsLoaded] = useState(false)
  const [failure,setFailure] = useState('')
  const [socket,setSocket] = useState<LiveState>('idle')
  const [now,setNow] = useState(()=>Date.now())
  const [auditRevision,setAuditRevision] = useState(0)
  const org = orgs.find(item=>item.id===orgId)
  const canReadInventory = !!org?.permissions.includes('inventory.read')
  const canReadTelemetry = !!org?.permissions.includes('telemetry.read')
  const path = '/organizations/'+encodeURIComponent(orgId)

  useEffect(()=>{
    const controller = new AbortController()
    api<{email:string,organizations:Org[]}>('/me',{signal:controller.signal}).then(result=>{
      setEmail(result.email)
      setOrgs(result.organizations)
      let saved:string|null = null
      try {saved = localStorage.getItem('siqaya-org')} catch {}
      setOrgId(result.organizations.find(item=>item.id===saved)?.id ?? result.organizations[0]?.id ?? '')
      setLoaded(true)
    }).catch(error=>{if(!controller.signal.aborted)setFailure(error.message)})
    return ()=>controller.abort()
  },[])

  const refreshInventory = useCallback(async ()=>{
    if (!orgId) return
    const next = await api<Inventory>(path+'/inventory')
    setInventory(next)
    // keep the selected device when it still exists; otherwise fall back to the first one (also after the first registration)
    setDevice(current=>next.devices.some(item=>item.id===current) ? current : next.devices[0]?.id ?? '')
  },[orgId,path])

  useEffect(()=>{
    if (!orgId || (!canReadInventory && !canReadTelemetry)) return
    const controller = new AbortController()
    api<Inventory>(path+'/inventory',{signal:controller.signal}).then(result=>{
      setInventory(result)
      let saved:string|null = null
      try {saved = localStorage.getItem('siqaya-device')} catch {}
      setDevice(result.devices.find(item=>item.id===saved)?.id ?? result.devices[0]?.id ?? '')
    }).catch(error=>{if(!controller.signal.aborted)setFailure(error.message)})
    return ()=>controller.abort()
  },[orgId,path,canReadInventory,canReadTelemetry])

  useEffect(()=>{
    if (!device || !canReadTelemetry) {setSocket('idle');return}
    const controller = new AbortController()
    let timer: ReturnType<typeof setTimeout>
    let fetching = false
    const devicePath = path+'/devices/'+encodeURIComponent(device)
    setSocket('connecting');setReadingsLoaded(false)
    // behind a reverse proxy the page's own host serves the stream; NEXT_PUBLIC_LIVE_ORIGIN points local development straight at the API
    const liveOrigin = process.env.NEXT_PUBLIC_LIVE_ORIGIN ?? ((location.protocol==='https:'?'wss://':'ws://')+location.host)
    const stream = new WebSocket(liveOrigin+'/api/v1'+devicePath+'/live')
    stream.onopen = () => {if(!controller.signal.aborted)setSocket('live')}
    stream.onclose = () => {if(!controller.signal.aborted)setSocket('offline')}
    stream.onerror = () => {if(!controller.signal.aborted)setSocket('offline')}
    stream.onmessage = (event) => {
      if (!fetching && JSON.parse(event.data).type==='telemetry') {
        clearTimeout(timer)
        void refresh()
      }
    }
    let failedBefore = false
    async function refresh() {
      fetching = true
      try {
        const data = await api<Reading[]>(devicePath+'/telemetry',{signal:controller.signal})
        if (!controller.signal.aborted) {
          setReadings(data);setReadingsLoaded(true)
          if (failedBefore) {failedBefore = false;setFailure('')}   // a temporary outage (for example an API restart) must not leave its error on screen
        }
      } catch (error) {
        if (!controller.signal.aborted) {failedBefore = true;setFailure((error as Error).message)}
      } finally {
        fetching = false
        if (!controller.signal.aborted) timer = setTimeout(refresh,5000)
      }
    }
    void refresh()
    return ()=>{controller.abort();clearTimeout(timer);stream.close()}
  },[path,device,canReadTelemetry])

  useEffect(()=>{const tick = setInterval(()=>setNow(Date.now()),15000);return ()=>clearInterval(tick)},[])

  const selectOrg = useCallback((id:string)=>{
    setFailure('');setInventory(undefined);setReadings([]);setDevice('');setOrgId(id)
    try {localStorage.setItem('siqaya-org',id)} catch {}
  },[])
  const selectDevice = useCallback((id:string)=>{
    try {localStorage.setItem('siqaya-device',id)} catch {}
    // choosing the device that is already selected changes nothing: do not blank its readings
    if (id===selected.current) return
    setFailure('');setReadings([]);setDevice(id)
  },[])
  const signOut = useCallback(async ()=>{
    try {await api('/auth/logout',{method:'POST'});location.assign('/auth/login')}
    catch (error) {setFailure((error as Error).message)}
  },[])

  const latest = readings[0]
  const sensors = latest?.payload.sensors
  const num = (key:string,flag:string)=>sensors?.[flag]===true && typeof sensors[key]==='number' ? sensors[key] as number : null
  const relay = latest?.payload.irrigation?.pump_relay_command_active
  const tankValue = num('water_level','water_level_valid')
  const twinValues = useMemo<TwinValues>(()=>({
    tank:tankValue,relay:typeof relay==='boolean' ? relay : null,
    soil:num('soil_moisture','soil_valid'),airTemperature:num('air_temperature','air_valid'),airHumidity:num('air_humidity','air_valid'),
    light:num('light_intensity','light_valid'),waterTemperature:num('water_temperature','water_temperature_valid'),ph:num('ph','ph_valid'),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }),[latest])
  const age = latest ? now-new Date(latest.received_at).getTime() : 0
  const stale = !!latest && age>STALE_MS
  const minutes = Math.max(1,Math.round(age/60000))
  const live:LiveState = !device ? 'idle' : socket==='offline' ? (stale||!latest ? 'offline' : 'polling') : socket

  const value:Workspace = {
    loaded,email,orgs,org,orgId,selectOrg,inventory,refreshInventory,device,selectDevice,readings,readingsLoaded,latest,stale,minutes,live,twinValues,tankValue,
    path,devicePath:path+'/devices/'+encodeURIComponent(device),apiDevicePath:'/api/v1'+path+'/devices/'+encodeURIComponent(device),
    failure,setFailure,canReadInventory,canReadTelemetry,canWriteInventory:!!org?.permissions.includes('inventory.write'),
    isAdmin:org?.role==='admin',canReadAudit:!!org?.permissions.includes('audit.read'),
    auditRevision,bumpAudit:()=>setAuditRevision(value=>value+1),signOut,
  }
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}
