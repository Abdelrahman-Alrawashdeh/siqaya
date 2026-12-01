'use client'

import {AccessManager} from '../access-manager'
import {Gate,PageHeader} from '../kit'
import {useWorkspace} from '../workspace'

export default function Access() {
  const w = useWorkspace()
  return <>
    <PageHeader title="Organization access" hint="Members, custom roles and invitations. Permissions are enforced by the API."/>
    <Gate need="admin"><AccessManager key={w.orgId} path={w.path} onChange={w.bumpAudit}/></Gate>
  </>
}
