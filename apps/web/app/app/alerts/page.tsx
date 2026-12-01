'use client'

import {Gate,PageHeader} from '../kit'
import {useWorkspace} from '../workspace'
import {DeviceAlerts} from '../overview/device-alerts'

export default function Alerts() {
  const w = useWorkspace()
  return <>
    <PageHeader title="Alerts" hint="Emergency stop and persistent fault episodes for the selected device."/>
    <Gate need="telemetry" device>
      <article className="panel pad"><DeviceAlerts key={'alerts:'+w.device} canAcknowledge={w.isAdmin} path={w.apiDevicePath}/></article>
    </Gate>
  </>
}
