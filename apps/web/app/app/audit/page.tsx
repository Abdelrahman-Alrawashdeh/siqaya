'use client'

import {Gate,PageHeader} from '../kit'
import {AuditHistory} from '../sections'
import {useWorkspace} from '../workspace'

export default function Audit() {
  const w = useWorkspace()
  return <>
    <PageHeader title="Audit history" hint="Tenant-scoped record of changes made in this organization."/>
    <Gate need="audit"><AuditHistory key={w.orgId+':'+w.auditRevision} path={w.path}/></Gate>
  </>
}
