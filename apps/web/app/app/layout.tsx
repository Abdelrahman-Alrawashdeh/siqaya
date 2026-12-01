'use client'

import {Activity,Bell,Box,Cpu,Droplets,FileDown,KeyRound,LayoutDashboard,LineChart,ScrollText,Settings,Sprout} from 'lucide-react'
import {I18nProvider,useI18n} from './i18n'
import {AppShell,type NavItem} from './shell'
import {Notifications} from './notifications'
import {useWorkspace,WorkspaceProvider} from './workspace'

function Frame({children}:{children:React.ReactNode}) {
  const {t} = useI18n()
  const w = useWorkspace()
  const nav:NavItem[] = [
    {href:'/app/overview',label:'Overview',icon:LayoutDashboard,group:'Monitor'},
    ...(w.canReadTelemetry?[
      {href:'/app/telemetry',label:'Live telemetry',icon:Activity,group:'Monitor'},
      {href:'/app/devices',label:'Devices',icon:Cpu,group:'Monitor'},
      {href:'/app/irrigation',label:'Irrigation',icon:Droplets,group:'Operate'},
      {href:'/app/twin',label:'Digital twin',icon:Box,group:'Operate'},
      {href:'/app/alerts',label:'Alerts',icon:Bell,group:'Operate'},
      {href:'/app/analytics',label:'Analytics',icon:LineChart,group:'Insight'},
      {href:'/app/reports',label:'Reports',icon:FileDown,group:'Insight'},
    ]:[]),
    ...(w.canReadInventory?[{href:'/app/farms',label:'Farms and zones',icon:Sprout,group:'Organization'}]:[]),
    ...(w.isAdmin?[{href:'/app/access',label:'Access',icon:KeyRound,group:'Organization'}]:[]),
    ...(w.canReadAudit?[{href:'/app/audit',label:'Audit history',icon:ScrollText,group:'Organization'}]:[]),
    {href:'/app/settings',label:'Settings',icon:Settings,group:'Account'},
  ]
  const controls = <>
    {w.orgs.length>0 && <label className="topbar-select"><span>{t('Organization')}</span>
      <select name="organization" autoComplete="off" value={w.orgId} onChange={event=>w.selectOrg(event.target.value)}>{w.orgs.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}
    {w.canReadTelemetry && (w.inventory?.devices.length ?? 0)>0 && <label className="topbar-select"><span>{t('Device')}</span>
      <select name="device" autoComplete="off" value={w.device} onChange={event=>w.selectDevice(event.target.value)}>{w.inventory!.devices.map(item=><option key={item.id}>{item.id}</option>)}</select></label>}
    <Notifications/>
  </>
  return <AppShell nav={nav} controls={controls} live={w.live} email={w.email} onSignOut={()=>void w.signOut()}>{children}</AppShell>
}

export default function WorkspaceLayout({children}:{children:React.ReactNode}) {
  return <I18nProvider><WorkspaceProvider><Frame>{children}</Frame></WorkspaceProvider></I18nProvider>
}
