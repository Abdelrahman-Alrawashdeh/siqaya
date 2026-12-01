'use client'

import {useCallback,useEffect,useState,type FormEvent} from 'react'
import {KeyRound,Link2,Mail,Pencil,ShieldCheck,ShieldOff,Trash2,TriangleAlert,Undo2,Users} from 'lucide-react'
import {api,type Access} from './api'
import {ConfirmDialog} from './confirm-dialog'
import {CopyField} from './copy-field'
import {useI18n} from './i18n'
import {PanelHead,permissionLabels} from './sections'
import {useWorkspace} from './workspace'

type Invite = {id:string,email:string,expires_at:string}
type Pending = {kind:'remove'|'reset'|'role'|'revoke'|'delete-role',id:string,label:string,role?:'admin'|'viewer'}

/** Members, custom roles, invitations and password-reset links for one organization. Every change is audited by the API. */
export function AccessManager({path,onChange}:{path:string,onChange:()=>void}) {
  const {t,dateTime} = useI18n()
  const {email:me} = useWorkspace()
  const [access,setAccess] = useState<Access>()
  const [invites,setInvites] = useState<Invite[]>([])
  const [error,setError] = useState('')
  const [notice,setNotice] = useState('')
  const [busy,setBusy] = useState(false)
  const [editing,setEditing] = useState<string>()
  const [invitation,setInvitation] = useState('')
  const [reset,setReset] = useState<{email:string,link:string,expires:string}>()
  const [pending,setPending] = useState<Pending>()
  const [revision,setRevision] = useState(0)
  const editedRole = access?.roles.find(role=>role.id===editing)
  const admins = access?.members.filter(member=>member.role==='admin').length ?? 0

  useEffect(()=>{
    const controller = new AbortController()
    Promise.all([api<Access>(path+'/access',{signal:controller.signal}),api<Invite[]>(path+'/invitations',{signal:controller.signal})])
      .then(([result,pendingInvites])=>{if(!controller.signal.aborted){setAccess(result);setInvites(pendingInvites)}})
      .catch(failure=>{if(!controller.signal.aborted)setError(failure.message)})
    return ()=>controller.abort()
  },[path,revision])

  const refresh = useCallback(()=>{setRevision(value=>value+1);onChange()},[onChange])
  async function run(action:()=>Promise<void>,success?:string) {
    setBusy(true);setError('');setNotice('')
    try {await action();if(success)setNotice(success)}
    catch (failure) {setError((failure as Error).message)}
    finally {setBusy(false)}
  }

  async function save(event:FormEvent<HTMLFormElement>, member?:string) {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    const granted = fields.getAll('permission')
    if (!member && (!granted.length || (granted.includes('inventory.write') && !granted.includes('inventory.read')))) {
      setError(t('Select at least one permission. Creating farms and zones also requires viewing them.'))
      return
    }
    await run(async ()=>{
      const endpoint = member ? '/members/'+encodeURIComponent(member)+'/role' : editing ? '/roles/'+encodeURIComponent(editing) : '/roles'
      await api(path+endpoint,{method:member || editing ? 'PUT' : 'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify(member ? {role_id:fields.get('role') || null} : {name:fields.get('name'),permissions:granted})})
      if (!member) {form.reset();setEditing(undefined)}
      refresh()
    })
  }
  async function invite(event:FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const form = event.currentTarget
    const address = new FormData(form).get('email')
    setInvitation('')
    await run(async ()=>{
      const result = await api<{token:string,emailed:boolean}>(path+'/invitations',{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({email:address})})
      setInvitation(location.origin+'/auth/accept-invitation#'+result.token)
      setNotice(result.emailed ? t('The invitation was emailed to {email}. The link is also below in case it does not arrive.',{email:String(address)}) : '')
      form.reset();refresh()
    })
  }
  async function confirm() {
    const action = pending
    setPending(undefined)
    if (!action) return
    await run(async ()=>{
      if (action.kind==='remove') await api(path+'/members/'+encodeURIComponent(action.id),{method:'DELETE'})
      if (action.kind==='revoke') await api(path+'/invitations/'+encodeURIComponent(action.id),{method:'DELETE'})
      if (action.kind==='delete-role') {await api(path+'/roles/'+encodeURIComponent(action.id),{method:'DELETE'});setEditing(undefined)}
      if (action.kind==='role') await api(path+'/members/'+encodeURIComponent(action.id)+'/access',{method:'PUT',headers:{'Content-Type':'application/json'},body:JSON.stringify({role:action.role})})
      if (action.kind==='reset') {
        const result = await api<{token:string,expires_at:string,emailed:boolean}>(path+'/members/'+encodeURIComponent(action.id)+'/password-reset',{method:'POST'})
        setReset({email:action.label,link:location.origin+'/auth/reset-password#'+result.token,expires:result.expires_at})
        if (result.emailed) setNotice(t('The reset link was also emailed to {email}.',{email:action.label}))
      }
      refresh()
    })
  }

  const dialog = pending && ({
    remove:{title:t('Remove {name}?',{name:pending.label}),body:t('They lose access to this organization immediately. Their account and its other organizations are not affected.'),label:t('Remove member')},
    reset:{title:t('Create a reset link for {name}?',{name:pending.label}),body:t('Any previous reset link stops working. The person must open the new link within one hour to choose a new password, and is signed out everywhere when they do.'),label:t('Create reset link')},
    role:{title:t(pending.role==='admin'?'Make {name} an administrator?':'Make {name} a viewer?',{name:pending.label}),body:t(pending.role==='admin'?'Administrators can manage members, roles, devices and every setting of this organization.':'They keep read access but lose the ability to manage this organization. Any custom role is cleared.'),label:t(pending.role==='admin'?'Make administrator':'Make viewer')},
    revoke:{title:t('Revoke the invitation for {name}?',{name:pending.label}),body:t('The invitation link stops working immediately.'),label:t('Revoke invitation')},
    'delete-role':{title:t('Delete the role {name}?',{name:pending.label}),body:t('Members with this role return to the default Viewer access.'),label:t('Delete role')},
  })[pending.kind]

  return <article className="panel pad">
    <PanelHead icon={<Users size={18}/>} title="Organization access" hint="Members, custom roles and invitations. Permissions are enforced by the API." quiet/>
    {error && <p role="alert" className="notice crit"><TriangleAlert size={16} aria-hidden="true"/>{t(error)}</p>}
    {notice && <p role="status" className="notice ok">{notice}</p>}
    {!access && !error && <div role="status" aria-label={t('Loading members and roles')} className="stack"><div className="skeleton" style={{height:38}}/><div className="skeleton" style={{height:38}}/><span className="visually-hidden">{t('Loading members and roles…')}</span></div>}
    {access && <>
      <div className="table"><table>
        <thead><tr><th scope="col">{t('Member')}</th><th scope="col">{t('Access')}</th><th scope="col"><span className="visually-hidden">{t('Actions')}</span></th></tr></thead>
        <tbody>{access.members.map(member=>{
          const self = member.email===me
          return <tr key={member.id}><td dir="ltr" className="ltr-cell">{member.email}{self && <span className="chip you">{t('You')}</span>}</td><td>
            {member.role==='admin' ? <span className="chip ok">{t('Administrator')}</span> :
              <form className="inline-form" onSubmit={event=>void save(event,member.id)} key={member.role_id ?? 'viewer'}>
                <select name="role" autoComplete="off" aria-label={t('Role for {email}',{email:member.email})} defaultValue={member.role_id ?? ''}>
                  <option value="">{t('Viewer')}</option>
                  {access.roles.map(role=><option key={role.id} value={role.id}>{role.name}</option>)}
                </select><button className="button outline sm" disabled={busy}>{t('Save role')}</button>
              </form>}
          </td><td><div className="row-actions">
            {member.role==='admin'
              ? <button type="button" className="button ghost sm" disabled={busy || self || admins<=1} title={self ? t('You cannot change your own access') : undefined} onClick={()=>setPending({kind:'role',id:member.id,label:member.email,role:'viewer'})}><ShieldOff size={14} aria-hidden="true"/>{t('Make viewer')}</button>
              : <button type="button" className="button ghost sm" disabled={busy} onClick={()=>setPending({kind:'role',id:member.id,label:member.email,role:'admin'})}><ShieldCheck size={14} aria-hidden="true"/>{t('Make administrator')}</button>}
            <button type="button" className="button ghost sm" disabled={busy || self} onClick={()=>setPending({kind:'reset',id:member.id,label:member.email})}><KeyRound size={14} aria-hidden="true"/>{t('Reset password')}</button>
            <button type="button" className="button ghost sm danger-text" disabled={busy || self} aria-label={t('Remove {name}',{name:member.email})} onClick={()=>setPending({kind:'remove',id:member.id,label:member.email})}><Trash2 size={14} aria-hidden="true"/>{t('Remove')}</button>
          </div></td></tr>})}</tbody>
      </table></div>
      {reset && <div className="subpanel stack" role="status">
        <h3>{t('Password reset link for {name}',{name:reset.email})}</h3>
        <CopyField label={t('Reset link')} value={reset.link} secret/>
        <p className="hint">{t('Share it with {name} privately. It works once and expires {time}.',{name:reset.email,time:dateTime(reset.expires)})}</p>
        <button type="button" className="button outline sm" onClick={()=>setReset(undefined)}>{t('Done')}</button>
      </div>}
      <div className="split">
        <div className="stack">
          <form className="subpanel stack" onSubmit={invite}>
            <h3>{t('Invite a member')}</h3>
            <label className="field">{t('Email to invite')}<input name="email" type="email" dir="ltr" maxLength={254} autoComplete="off" required/></label>
            <button className="button sm rect" disabled={busy} aria-busy={busy}><Link2 size={15} aria-hidden="true"/>{t('Create invitation link')}</button>
            {invitation && <>
              <CopyField label={t('Invitation link')} value={invitation} secret/>
              <p role="status" className="notice ok">{t('Share this link with the invited person. It expires in 48 hours.')}</p>
            </>}
          </form>
          <div className="subpanel stack">
            <h3>{t('Pending invitations')}</h3>
            {invites.length===0 ? <p className="hint">{t('No pending invitations.')}</p> : <ul className="role-list">{invites.map(item=><li key={item.id}>
              <div><strong dir="ltr" className="ltr-cell"><Mail size={13} aria-hidden="true"/> {item.email}</strong><span className="hint">{t('Expires {time}',{time:dateTime(item.expires_at)})}</span></div>
              <button type="button" className="button ghost sm danger-text" disabled={busy} aria-label={t('Revoke the invitation for {name}',{name:item.email})} onClick={()=>setPending({kind:'revoke',id:item.id,label:item.email})}><Undo2 size={14} aria-hidden="true"/>{t('Revoke')}</button></li>)}</ul>}
          </div>
        </div>
        <div className="stack">
          {access.roles.length>0 && <ul className="role-list">{access.roles.map(role=><li key={role.id}><div><strong>{role.name}</strong><span className="hint">{role.permissions.map(item=>t(permissionLabels[item])).join(' · ')}</span></div>
            <div className="row-actions"><button className="button outline sm" disabled={busy} onClick={()=>setEditing(role.id)} aria-label={t('Edit {name}',{name:role.name})}><Pencil size={14} aria-hidden="true"/>{t('Edit')}</button>
              <button className="button ghost sm danger-text" disabled={busy} onClick={()=>setPending({kind:'delete-role',id:role.id,label:role.name})} aria-label={t('Delete {name}',{name:role.name})}><Trash2 size={14} aria-hidden="true"/></button></div></li>)}</ul>}
          <form key={editing ?? 'new'} className="subpanel stack" onSubmit={event=>void save(event)}>
            <label className="field">{t('Role name')}<input name="name" maxLength={120} autoComplete="off" required defaultValue={editedRole?.name}/></label>
            <fieldset><legend>{t('Permissions')}</legend><div className="stack tight">{access.permissions.map(item=>
              <div key={item} className="check"><input type="checkbox" id={'permission-'+item} name="permission" value={item} defaultChecked={editedRole?.permissions.includes(item)}/>
                <label htmlFor={'permission-'+item}>{t(permissionLabels[item])}</label></div>
            )}</div></fieldset>
            <div className="control-row"><button className="button sm rect" disabled={busy} aria-busy={busy}>{t(editing ? 'Update role' : 'Create role')}</button>
            {editing && <button className="button outline sm rect" type="button" disabled={busy} onClick={()=>setEditing(undefined)}>{t('Cancel')}</button>}</div>
          </form>
        </div>
      </div>
    </>}
    <ConfirmDialog open={!!pending} tone={pending?.kind==='remove'||pending?.kind==='delete-role'||pending?.kind==='revoke'?'emergency':'default'}
      title={dialog?.title ?? ''} body={dialog?.body ?? ''} confirmLabel={dialog?.label ?? ''} onConfirm={()=>void confirm()} onCancel={()=>setPending(undefined)}/>
  </article>
}
