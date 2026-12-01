'use client'

import {Info} from 'lucide-react'
import {useI18n} from '../i18n'
import {Gate,Freshness,PageHeader} from '../kit'
import {useWorkspace} from '../workspace'
import {DemoIrrigation} from '../overview/demo-irrigation'
import {RemoteControl} from '../overview/remote-control'
import {IrrigationStatus} from '../overview/irrigation-status'

export default function Irrigation() {
  const {t} = useI18n()
  const w = useWorkspace()
  return <>
    <PageHeader title="Irrigation" hint="Reported irrigation state and simulator commands."/>
    <Gate need="telemetry" device>
      <Freshness/>
      {w.latest ? <article className="panel pad"><IrrigationStatus data={w.latest.payload.irrigation} tank={w.tankValue} remote={w.org?.demo ? undefined : typeof w.latest.payload.configuration?.remote_commands==='boolean' ? w.latest.payload.configuration.remote_commands : null}/></article> : null}
      {w.isAdmin ? <article className="panel pad">
        {w.org?.demo ? <DemoIrrigation key={'demo:'+w.device} path={w.apiDevicePath+'/demo-commands'}/> : <RemoteControl key={'remote:'+w.device} path={w.apiDevicePath}/>}
      </article> :
        <p className="notice info"><Info size={16} aria-hidden="true"/><span>{t('Remote control is available to administrators. Irrigation is always decided by the device and its own safety rules.')}</span></p>}
    </Gate>
  </>
}
