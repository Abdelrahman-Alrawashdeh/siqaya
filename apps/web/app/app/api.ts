export type Org = {id:string,name:string,demo:boolean,role:string,permissions:string[]}
export type Item = {id:string,name:string}
export type Inventory = {farms:Item[],zones:(Item & {farm_id:string})[],devices:{id:string,zone_id?:string}[]}
export type AuditPage = {events:{id:number,actor_id:string,actor_email:string|null,action:string,resource_name:string,occurred_at:string}[],next_before:number|null}
export type Access = {permissions:string[],roles:(Item & {permissions:string[]})[],members:{id:string,email:string,role:string,role_id:string|null}[]}
export const STALE_MS = 5*60*1000

export class ApiError extends Error {
  status:number
  constructor(message:string,status:number) {super(message);this.status = status}
}
export const GENERIC_ERROR = 'SIQAYA Core could not complete that request.'

/** JSON request to the API. Server messages are passed through so the user sees the real reason. */
export async function api<T>(path:string, options:RequestInit = {}):Promise<T> {
  const response = await fetch('/api/v1'+path,{cache:'no-store',...options})
  if (response.status === 401) location.assign('/auth/login?reason=expired')
  if (!response.ok) {
    const detail = (await response.json().catch(()=>null))?.detail
    throw new ApiError(typeof detail==='string' ? detail : GENERIC_ERROR,response.status)
  }
  return (response.status === 204 ? undefined : await response.json()) as T
}
