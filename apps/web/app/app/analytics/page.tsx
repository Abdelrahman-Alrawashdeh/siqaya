'use client'

import {Gate,PageHeader} from '../kit'
import {useWorkspace} from '../workspace'
import {TelemetryAnalytics} from '../overview/telemetry-analytics'
import {metrics} from '../overview/metrics'

export default function Analytics() {
  const w = useWorkspace()
  return <>
    <PageHeader title="Analytics" hint="Historical trends for the selected device."/>
    <Gate need="telemetry" device>
      <article className="panel pad"><TelemetryAnalytics key={'history:'+w.device} metrics={metrics} path={w.apiDevicePath} defaultOpen/></article>
    </Gate>
  </>
}
