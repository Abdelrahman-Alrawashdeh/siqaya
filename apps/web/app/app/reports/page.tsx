'use client'

import {Gate,PageHeader} from '../kit'
import {useWorkspace} from '../workspace'
import {TelemetryReports} from '../overview/telemetry-reports'

export default function Reports() {
  const w = useWorkspace()
  return <>
    <PageHeader title="Reports" hint="Export device telemetry as CSV, Excel or a PDF summary."/>
    <Gate need="telemetry" device>
      <article className="panel pad"><TelemetryReports key={w.device} devicePath={w.apiDevicePath}/></article>
    </Gate>
  </>
}
