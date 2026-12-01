'use client'

import {Gate,Freshness,PageHeader} from '../kit'
import {useWorkspace} from '../workspace'
import {IrrigationTwin} from '../overview/irrigation-twin'

export default function Twin() {
  const w = useWorkspace()
  return <>
    <PageHeader title="Irrigation digital twin" hint="A representative 3D layout driven by the latest tank level and pump relay command."/>
    <Gate need="telemetry" device>
      <Freshness/>
      <article className="panel pad"><IrrigationTwin key={'twin:'+w.device} values={w.twinValues} defaultOpen/></article>
    </Gate>
  </>
}
