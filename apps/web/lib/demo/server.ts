/**
 * The SIQAYA Core API, emulated in the browser for the public demo.
 * Same routes, payloads and status codes as apps/api; state lives in localStorage, per visitor.
 */

import {FIELDS, INTERVAL_MS, fieldValue, history, reading, type DeviceProfile, type Field, type Overrides} from './model'
import {csvReport, excelReport, pdfReport, type Row} from './reports'

import {DEMO_EMAIL, DEMO_PASSWORD} from './account'

const ORG = 'org-demo'
const PERMISSIONS = ['inventory.read', 'inventory.write', 'telemetry.read', 'audit.read']
const WIDGETS = ['kpis', 'status', 'trends', 'alerts', 'summary', 'activity', 'shortcuts']
const STORAGE = 'siqaya-demo-state-v1'
const SESSION = 'siqaya-demo-session'
const MINUTE = 60_000
const HOUR = 60 * MINUTE

type Command = {id: string, device_id: string, kind: string, duration_seconds: number | null, created_at: number, rejected?: string}
type Alert = {id: string, device_id: string, kind: string, opened_at: number, resolved_at: number | null, acknowledged_at: number | null}
type Audit = {id: number, actor_email: string, action: string, resource_name: string, occurred_at: number}
type State = {
  created: number,
  farms: {id: string, name: string}[],
  zones: {id: string, name: string, farm_id: string}[],
  devices: {id: string, zone_id: string, active: boolean, seed: number, climate: number, light: boolean, since: number}[],
  roles: {id: string, name: string, permissions: string[]}[],
  members: {id: string, email: string, role: string, role_id: string | null}[],
  invitations: {id: string, email: string, expires_at: number}[],
  alerts: Alert[],
  commands: Command[],
  audit: Audit[],
  lockout: Record<string, number>,
  layout: {order: string[], hidden: string[], hidden_kpis: string[]} | null,
}

const id = () => crypto.randomUUID()
const token = () => {
  const bytes = crypto.getRandomValues(new Uint8Array(32))
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '')
}

function seed(now: number): State {
  const farms = [{id: 'farm-irbid', name: 'Irbid Greenhouses'}, {id: 'farm-jordan-valley', name: 'Jordan Valley Field'}]
  const zones = [
    {id: 'zone-gh-a', name: 'Greenhouse A — Tomatoes', farm_id: 'farm-irbid'},
    {id: 'zone-gh-b', name: 'Greenhouse B — Herbs', farm_id: 'farm-irbid'},
    {id: 'zone-valley-1', name: 'Block 1 — Cucumbers', farm_id: 'farm-jordan-valley'},
  ]
  const devices = [
    {id: 'esp32s3-gh-a', zone_id: 'zone-gh-a', active: true, seed: 3, climate: 2, light: true, since: now - 40 * 24 * HOUR},
    {id: 'esp32s3-gh-b', zone_id: 'zone-gh-b', active: true, seed: 7, climate: 1, light: true, since: now - 32 * 24 * HOUR},
    {id: 'esp32s3-valley-1', zone_id: 'zone-valley-1', active: true, seed: 11, climate: 5, light: false, since: now - 21 * 24 * HOUR},
  ]
  const events: [string, string, string, number][] = [
    ['farm.created', 'Irbid Greenhouses', DEMO_EMAIL, 41 * 24],
    ['zone.created', 'Greenhouse A — Tomatoes', DEMO_EMAIL, 41 * 24 - 1],
    ['device.registered', 'esp32s3-gh-a', DEMO_EMAIL, 40 * 24],
    ['device.credentials_issued', 'esp32s3-gh-a', DEMO_EMAIL, 40 * 24 - 0.2],
    ['zone.created', 'Greenhouse B — Herbs', DEMO_EMAIL, 33 * 24],
    ['device.registered', 'esp32s3-gh-b', DEMO_EMAIL, 32 * 24],
    ['role.created', 'Field technician', DEMO_EMAIL, 30 * 24],
    ['invitation.created', 'lina.haddad@siqaya.app', DEMO_EMAIL, 29 * 24],
    ['invitation.accepted', 'lina.haddad@siqaya.app', 'lina.haddad@siqaya.app', 28 * 24],
    ['role.assigned', 'lina.haddad@siqaya.app: Field technician', DEMO_EMAIL, 28 * 24 - 2],
    ['farm.created', 'Jordan Valley Field', DEMO_EMAIL, 22 * 24],
    ['zone.created', 'Block 1 — Cucumbers', DEMO_EMAIL, 22 * 24 - 1],
    ['device.registered', 'esp32s3-valley-1', DEMO_EMAIL, 21 * 24],
    ['invitation.created', 'omar.khalil@siqaya.app', DEMO_EMAIL, 14 * 24],
    ['invitation.accepted', 'omar.khalil@siqaya.app', 'omar.khalil@siqaya.app', 13 * 24],
    ['member.role_changed', 'omar.khalil@siqaya.app: admin', DEMO_EMAIL, 13 * 24 - 3],
    ['demo.command.queued', 'esp32s3-gh-a: manual_pulse', DEMO_EMAIL, 6 * 24],
    ['demo.command.queued', 'esp32s3-gh-b: emergency_stop', 'omar.khalil@siqaya.app', 3 * 24 + 2],
    ['alert.acknowledged', 'esp32s3-gh-b: emergency_stop', 'omar.khalil@siqaya.app', 3 * 24 + 1.5],
    ['invitation.created', 'sara.nasser@siqaya.app', DEMO_EMAIL, 2 * 24],
    ['account.password_changed', DEMO_EMAIL, DEMO_EMAIL, 26],
    ['demo.command.queued', 'esp32s3-valley-1: manual_pulse', 'omar.khalil@siqaya.app', 5],
  ]
  return {
    created: now, farms, zones, devices,
    roles: [{id: 'role-technician', name: 'Field technician', permissions: ['inventory.read', 'telemetry.read']}],
    members: [
      {id: 'user-demo', email: DEMO_EMAIL, role: 'admin', role_id: null},
      {id: 'user-lina', email: 'lina.haddad@siqaya.app', role: 'viewer', role_id: 'role-technician'},
      {id: 'user-omar', email: 'omar.khalil@siqaya.app', role: 'admin', role_id: null},
      {id: 'user-yousef', email: 'yousef.amr@siqaya.app', role: 'viewer', role_id: null},
    ],
    invitations: [{id: 'inv-sara', email: 'sara.nasser@siqaya.app', expires_at: now + 30 * HOUR}],
    alerts: [
      {id: 'alert-1', device_id: 'esp32s3-valley-1', kind: 'persistent_fault', opened_at: now - 9 * HOUR, resolved_at: now - 8 * HOUR, acknowledged_at: null},
      {id: 'alert-2', device_id: 'esp32s3-gh-b', kind: 'emergency_stop', opened_at: now - 3 * 24 * HOUR - 2 * HOUR, resolved_at: now - 3 * 24 * HOUR - HOUR, acknowledged_at: now - 3 * 24 * HOUR - 1.5 * HOUR},
      {id: 'alert-3', device_id: 'esp32s3-gh-a', kind: 'persistent_fault', opened_at: now - 11 * 24 * HOUR, resolved_at: now - 11 * 24 * HOUR + 40 * MINUTE, acknowledged_at: now - 11 * 24 * HOUR + 10 * MINUTE},
    ],
    commands: [
      {id: id(), device_id: 'esp32s3-gh-a', kind: 'manual_pulse', duration_seconds: 5, created_at: now - 6 * 24 * HOUR},
      {id: id(), device_id: 'esp32s3-gh-a', kind: 'stop', duration_seconds: null, created_at: now - 6 * 24 * HOUR + 3000},
    ],
    audit: events.map(([action, resource_name, actor_email, hoursAgo], index) => ({
      id: index + 1, action, resource_name, actor_email, occurred_at: now - hoursAgo * HOUR,
    })),
    lockout: {},
    layout: null,
  }
}

let state: State | null = null
function load(): State {
  if (state) return state
  try {
    const saved = localStorage.getItem(STORAGE)
    if (saved) state = JSON.parse(saved) as State
  } catch {}
  return state ??= seed(Date.now())
}
function save() {
  try {localStorage.setItem(STORAGE, JSON.stringify(state))} catch {}
}
function audit(action: string, resource_name: string) {
  const s = load()
  s.audit.push({id: (s.audit.at(-1)?.id ?? 0) + 1, action, resource_name, actor_email: DEMO_EMAIL, occurred_at: Date.now()})
}
function signedIn() {
  try {return localStorage.getItem(SESSION) === '1'} catch {return true}
}
export function setSignedIn(value: boolean) {
  try {value ? localStorage.setItem(SESSION, '1') : localStorage.removeItem(SESSION)} catch {}
}

class Failure extends Error {
  status: number
  constructor(status: number, detail: string) {super(detail); this.status = status}
}
const iso = (t: number | null) => t === null ? null : new Date(t).toISOString()

function profile(deviceId: string): DeviceProfile {
  const device = load().devices.find(item => item.id === deviceId && item.active)
  if (!device) throw new Failure(404, 'Device unavailable')
  return {id: device.id, seed: device.seed, climate: device.climate, lightValid: device.light}
}

/** Lockouts from an emergency stop clear after two minutes, so one visitor cannot leave the demo locked for themselves. */
function overrides(deviceId: string, now: number): Overrides {
  const s = load()
  const lockedAt = s.lockout[deviceId]
  const emergencyStop = !!lockedAt && now - lockedAt < 2 * MINUTE
  let pulseUntil = 0
  for (const command of s.commands) {
    if (command.device_id !== deviceId || command.kind !== 'manual_pulse' || command.rejected) continue
    const start = command.created_at + 1500
    const end = start + (command.duration_seconds ?? 0) * 1000
    const stopped = s.commands.find(other => other.device_id === deviceId && other.kind !== 'manual_pulse' && other.created_at > command.created_at && other.created_at < end)
    pulseUntil = Math.max(pulseUntil, stopped ? stopped.created_at + 1000 : end)
  }
  return {emergencyStop, pulseUntil}
}

/** A command's lifecycle, derived from its age: queued, delivered, executing, then completed or rejected. */
function describe(command: Command, now = Date.now()) {
  const s = load()
  const age = now - command.created_at
  let status = 'QUEUED', reason: string | null = null, acknowledged: number | null = null
  if (command.rejected) {
    status = 'REJECTED'; reason = command.rejected; acknowledged = command.created_at + 1200
  } else if (age > 1500 || command.created_at < s.created) {
    if (command.kind === 'manual_pulse') {
      const end = command.created_at + 1500 + (command.duration_seconds ?? 0) * 1000
      const stopper = s.commands.find(other => other.device_id === command.device_id && other.kind !== 'manual_pulse' && other.created_at > command.created_at && other.created_at < end)
      if (stopper && now > stopper.created_at + 1000) {status = 'REJECTED'; reason = 'STOPPED'; acknowledged = stopper.created_at + 1000}
      else if (now < end) {status = 'EXECUTING'; acknowledged = command.created_at + 1500}
      else {status = 'COMPLETED'; acknowledged = end}
    } else {status = 'COMPLETED'; acknowledged = command.created_at + 1500}
  } else if (age > 700) status = 'DISPATCHED'
  return {
    id: command.id, kind: command.kind, duration_seconds: command.duration_seconds, status, reason,
    created_at: iso(command.created_at), acknowledged_at: iso(acknowledged),
  }
}

function telemetryRows(deviceId: string, start: number, end: number) {
  const device = profile(deviceId)
  const step = 5 * MINUTE
  const rows: Row[] = []
  const latest = Math.floor((Math.min(end, Date.now()) - 1) / step) * step
  for (let t = latest; t >= start && rows.length < 2000; t -= step) {
    rows.push([new Date(t).toISOString(), ...(Object.keys(FIELDS) as Field[]).map(field => fieldValue(device, field, t))])
  }
  return rows
}

function analytics(deviceId: string, field: Field, hours: number) {
  const device = profile(deviceId)
  const now = new Date()
  const end = new Date(now)
  end.setUTCMinutes(0, 0, 0)
  if (hours === 24) end.setUTCHours(end.getUTCHours() + 1)
  else {end.setUTCHours(0); end.setUTCDate(end.getUTCDate() + 1)}
  const step = hours === 24 ? HOUR : 24 * HOUR
  const start = end.getTime() - hours * HOUR
  const first = load().devices.find(item => item.id === deviceId)!.since
  const buckets = []
  for (let index = 0; index < hours * HOUR / step; index++) {
    const from = start + index * step
    const samples: number[] = []
    const sampleStep = hours === 24 ? 5 * MINUTE : 30 * MINUTE
    for (let t = from; t < from + step; t += sampleStep) {
      if (t > now.getTime() || t < first) continue
      const value = fieldValue(device, field, t)
      if (value !== null) samples.push(value)
    }
    const count = samples.length * (sampleStep / INTERVAL_MS)
    buckets.push({
      start: iso(from), count,
      minimum: samples.length ? Math.min(...samples) : null,
      mean: samples.length ? samples.reduce((a, b) => a + b, 0) / samples.length : null,
      maximum: samples.length ? Math.max(...samples) : null,
    })
  }
  return {start: iso(start), end: iso(end.getTime()), truncated: false, buckets}
}

function notifications() {
  const s = load()
  const active = new Set(s.devices.filter(item => item.active).map(item => item.id))
  const since = Date.now() - 30 * 24 * HOUR
  const items = s.alerts
    .filter(alert => active.has(alert.device_id) && alert.opened_at >= since && (alert.resolved_at === null || alert.acknowledged_at === null))
    .sort((a, b) => b.opened_at - a.opened_at)
    .map(alert => ({id: alert.id, type: 'alert', kind: alert.kind, device_id: alert.device_id, at: iso(alert.opened_at),
      resolved: alert.resolved_at !== null, acknowledged: alert.acknowledged_at !== null}))
  return {items: items.slice(0, 25), attention: items.length}
}

/** Close the emergency-stop alerts whose lockout has ended. */
function settleAlerts(now: number) {
  const s = load()
  for (const alert of s.alerts) {
    if (alert.kind === 'emergency_stop' && alert.resolved_at === null) {
      const lockedAt = s.lockout[alert.device_id]
      if (!lockedAt || now - lockedAt >= 2 * MINUTE) alert.resolved_at = (lockedAt ?? now) + 2 * MINUTE
    }
  }
}

function provisioning() {
  return {
    ca_certificate: '-----BEGIN CERTIFICATE-----\nDEMO-ONLY-CERTIFICATE-NOT-VALID-FOR-USE\n-----END CERTIFICATE-----',
    host: 'mqtt.siqaya.app', port: 8883, telemetry_topic: 'siqaya/v1/devices/{device_id}/telemetry', protocol_version: 1,
  }
}

type Body = Record<string, unknown>

/** Routes one /api/v1 request. Returns [status, JSON body]; undefined body means 204. */
export function handle(method: string, url: URL, body: Body): [number, unknown] {
  const path = url.pathname.replace(/^\/api\/v1/, '').replace(/\/$/, '')
  const parts = path.split('/').filter(Boolean).map(decodeURIComponent)
  const now = Date.now()
  const route = method + ' ' + parts.map((part, index) => index % 2 === 1 && parts[index - 1] !== 'auth' ? ':' : part).join('/')

  if (route === 'GET health') return [200, {status: 'ok'}]
  if (route === 'GET auth/features') return [200, {email: true}]
  if (route === 'POST auth/login') {
    const email = String(body.email ?? '').trim().toLowerCase()
    if (email !== DEMO_EMAIL || body.password !== DEMO_PASSWORD) throw new Failure(401, 'Invalid credentials')
    setSignedIn(true)
    return [204, undefined]
  }
  if (route === 'POST auth/forgot-password' || route === 'POST auth/reset-password' || route === 'POST auth/accept-invitation') return [204, undefined]

  if (!signedIn()) throw new Failure(401, 'Authentication required')
  const s = load()
  settleAlerts(now)

  if (route === 'POST auth/logout' || route === 'POST auth/logout-all') {setSignedIn(false); return [204, undefined]}
  if (route === 'POST auth/change-password') {
    if (body.current_password !== DEMO_PASSWORD) throw new Failure(403, 'The current password is incorrect.')
    throw new Failure(403, 'The demo account password cannot be changed.')
  }
  if (route === 'GET me') return [200, {email: DEMO_EMAIL, organizations: [
    {id: ORG, name: 'SIQAYA Demo Farms', demo: true, role: 'admin', permissions: PERMISSIONS},
  ]}]

  if (parts[0] !== 'organizations' || parts[1] !== ORG) throw new Failure(404, 'Organization or resource unavailable')
  const rest = route.replace(/^[A-Z]+ organizations\/:\/?/, '')
  const deviceId = parts[3]
  let result: [number, unknown]

  switch (method + ' ' + rest) {
    case 'GET inventory':
      result = [200, {farms: [...s.farms].sort((a, b) => a.name.localeCompare(b.name)),
        zones: [...s.zones].sort((a, b) => a.name.localeCompare(b.name)),
        devices: s.devices.filter(item => item.active).map(item => ({id: item.id, zone_id: item.zone_id})).sort((a, b) => a.id.localeCompare(b.id))}]
      break
    case 'POST farms': {
      const farm = {id: id(), name: String(body.name ?? '').trim()}
      if (!farm.name) throw new Failure(422, 'A name is required')
      s.farms.push(farm); audit('farm.created', farm.name); result = [201, farm]; break
    }
    case 'POST farms/:/zones': {
      if (!s.farms.some(farm => farm.id === parts[3])) throw new Failure(404, 'Farm unavailable')
      const zone = {id: id(), name: String(body.name ?? '').trim(), farm_id: parts[3]}
      if (!zone.name) throw new Failure(422, 'A name is required')
      s.zones.push(zone); audit('zone.created', zone.name); result = [201, {id: zone.id, name: zone.name}]; break
    }
    case 'GET audit-events': {
      const before = Number(url.searchParams.get('before')) || Infinity
      const limit = Math.min(100, Number(url.searchParams.get('limit')) || 25)
      const rows = s.audit.filter(item => item.id < before).sort((a, b) => b.id - a.id)
      const actor = (email: string) => s.members.find(member => member.email === email)?.id ?? 'user-demo'
      result = [200, {
        events: rows.slice(0, limit).map(item => ({id: item.id, actor_id: actor(item.actor_email), actor_email: item.actor_email,
          action: item.action, resource_id: null, resource_name: item.resource_name, occurred_at: iso(item.occurred_at)})),
        next_before: rows.length > limit ? rows[limit - 1].id : null,
      }]
      break
    }
    case 'GET access':
      result = [200, {permissions: PERMISSIONS, roles: [...s.roles].sort((a, b) => a.name.localeCompare(b.name)),
        members: [...s.members].sort((a, b) => a.email.localeCompare(b.email))}]
      break
    case 'POST roles': case 'PUT roles/:': {
      const name = String(body.name ?? '').trim()
      const permissions = Array.isArray(body.permissions) ? body.permissions.map(String).filter(item => PERMISSIONS.includes(item)) : []
      if (!name || !permissions.length) throw new Failure(422, 'Select at least one permission.')
      if (permissions.includes('inventory.write') && !permissions.includes('inventory.read')) throw new Failure(422, 'Creating farms and zones also requires viewing them.')
      let role = s.roles.find(item => item.id === parts[3])
      if (method === 'PUT' && !role) throw new Failure(404, 'Role unavailable')
      if (role) {role.name = name; role.permissions = permissions; audit('role.updated', name)}
      else {role = {id: id(), name, permissions}; s.roles.push(role); audit('role.created', name)}
      result = [method === 'POST' ? 201 : 200, role]
      break
    }
    case 'DELETE roles/:': {
      const role = s.roles.find(item => item.id === parts[3])
      if (!role) throw new Failure(404, 'Role unavailable')
      s.roles = s.roles.filter(item => item !== role)
      s.members.forEach(member => {if (member.role_id === role.id) member.role_id = null})
      audit('role.deleted', role.name); result = [204, undefined]; break
    }
    case 'PUT members/:/role': {
      const member = s.members.find(item => item.id === parts[3])
      if (!member) throw new Failure(404, 'Member unavailable')
      if (member.role === 'admin') throw new Failure(409, 'Administrators already have every permission')
      const role = s.roles.find(item => item.id === body.role_id) ?? null
      member.role_id = role?.id ?? null
      audit(role ? 'role.assigned' : 'role.cleared', member.email + (role ? ': ' + role.name : ''))
      result = [204, undefined]; break
    }
    case 'PUT members/:/access': {
      const member = s.members.find(item => item.id === parts[3])
      if (!member) throw new Failure(404, 'Member unavailable')
      const role = body.role === 'admin' ? 'admin' : 'viewer'
      if (member.role === 'admin' && role !== 'admin' && s.members.filter(item => item.role === 'admin').length === 1)
        throw new Failure(409, 'An organization needs at least one administrator')
      if (member.id === 'user-demo' && role !== 'admin') throw new Failure(409, 'The demo account stays an administrator.')
      member.role = role; if (role === 'admin') member.role_id = null
      audit('member.role_changed', member.email + ': ' + role); result = [204, undefined]; break
    }
    case 'DELETE members/:': {
      const member = s.members.find(item => item.id === parts[3])
      if (!member) throw new Failure(404, 'Member unavailable')
      if (member.id === 'user-demo') throw new Failure(409, 'The demo account cannot be removed.')
      s.members = s.members.filter(item => item !== member)
      audit('member.removed', member.email); result = [204, undefined]; break
    }
    case 'POST members/:/password-reset': {
      const member = s.members.find(item => item.id === parts[3])
      if (!member) throw new Failure(404, 'Member unavailable')
      audit('member.password_reset_issued', member.email)
      result = [201, {token: token(), expires_at: iso(now + HOUR), emailed: false}]; break
    }
    case 'GET invitations':
      result = [200, s.invitations.filter(item => item.expires_at > now).map(item => ({id: item.id, email: item.email, expires_at: iso(item.expires_at)}))]
      break
    case 'POST invitations': {
      const email = String(body.email ?? '').trim().toLowerCase()
      if (!/^[^\s@]+@[^\s@]+$/.test(email)) throw new Failure(422, 'Enter a valid email address')
      s.invitations.push({id: id(), email, expires_at: now + 48 * HOUR})
      audit('invitation.created', email)
      result = [201, {token: token(), expires_at: iso(now + 48 * HOUR), emailed: false}]; break
    }
    case 'DELETE invitations/:': {
      const invitation = s.invitations.find(item => item.id === parts[3])
      if (!invitation) throw new Failure(404, 'Invitation unavailable')
      s.invitations = s.invitations.filter(item => item !== invitation)
      audit('invitation.revoked', invitation.email); result = [204, undefined]; break
    }
    case 'GET devices':
      result = [200, s.devices.map(item => ({id: item.id, zone_id: item.zone_id, active: item.active})).sort((a, b) => a.id.localeCompare(b.id))]
      break
    case 'POST zones/:/devices': {
      const deviceName = String(body.device_id ?? '')
      if (!/^[A-Za-z0-9_-]{1,64}$/.test(deviceName)) throw new Failure(422, 'Use letters, numbers, hyphens and underscores only')
      if (!s.zones.some(zone => zone.id === parts[3])) throw new Failure(404, 'Zone unavailable')
      if (s.devices.some(item => item.id === deviceName)) throw new Failure(409, 'A device with that identifier already exists')
      s.devices.push({id: deviceName, zone_id: parts[3], active: true, seed: 13 + s.devices.length * 4, climate: 3, light: true, since: now})
      audit('device.registered', deviceName)
      result = [201, {id: deviceName, zone_id: parts[3], active: true}]; break
    }
    case 'DELETE devices/:': {
      const device = s.devices.find(item => item.id === deviceId)
      if (!device) throw new Failure(404, 'Device unavailable')
      device.active = false; audit('device.deactivated', device.id); result = [204, undefined]; break
    }
    case 'POST devices/:/credentials': {
      const device = s.devices.find(item => item.id === deviceId)
      if (!device) throw new Failure(404, 'Device unavailable')
      if (!device.active) {device.active = true; audit('device.reactivated', device.id)}
      audit('device.credentials_issued', device.id)
      result = [200, {device_id: device.id, username: device.id, password: token().slice(0, 24), ...provisioning()}]; break
    }
    case 'GET provisioning':
      result = [200, {...provisioning(), automatic: true}]; break
    case 'GET notifications':
      result = [200, notifications()]; break
    case 'GET dashboard':
      result = [200, {layout: s.layout ?? {order: WIDGETS, hidden: [], hidden_kpis: []}, default: !s.layout}]; break
    case 'PUT dashboard': {
      const order = (Array.isArray(body.order) ? body.order : []).map(String).filter(item => WIDGETS.includes(item))
      s.layout = {order: [...order, ...WIDGETS.filter(item => !order.includes(item))],
        hidden: (Array.isArray(body.hidden) ? body.hidden : []).map(String), hidden_kpis: (Array.isArray(body.hidden_kpis) ? body.hidden_kpis : []).map(String)}
      result = [200, {layout: s.layout, default: false}]; break
    }
    case 'DELETE dashboard':
      s.layout = null; result = [204, undefined]; break
    case 'GET devices/:/telemetry': {
      const limit = Math.min(200, Number(url.searchParams.get('limit')) || 30)
      result = [200, history(profile(deviceId), now, limit, INTERVAL_MS, now + 1, overrides(deviceId, now))]; break
    }
    case 'GET devices/:/analytics': {
      const field = (url.searchParams.get('field') ?? 'soil_moisture') as Field
      const hours = Number(url.searchParams.get('hours') ?? '24')
      if (!(field in FIELDS)) throw new Failure(422, 'Unknown sensor field')
      if (![24, 168, 720].includes(hours)) throw new Failure(422, 'Unsupported range')
      result = [200, analytics(deviceId, field, hours)]; break
    }
    case 'GET devices/:/alerts': {
      profile(deviceId)
      result = [200, s.alerts.filter(alert => alert.device_id === deviceId)
        .sort((a, b) => Number(a.resolved_at !== null) - Number(b.resolved_at !== null) || b.opened_at - a.opened_at)
        .map(alert => ({id: alert.id, kind: alert.kind, opened_at: iso(alert.opened_at), resolved_at: iso(alert.resolved_at), acknowledged_at: iso(alert.acknowledged_at)}))]
      break
    }
    case 'POST devices/:/alerts/:/acknowledge': {
      const alert = s.alerts.find(item => item.id === parts[5] && item.device_id === deviceId)
      if (!alert) throw new Failure(404, 'Alert unavailable')
      if (alert.acknowledged_at === null) {alert.acknowledged_at = now; audit('alert.acknowledged', deviceId + ': ' + alert.kind)}
      result = [204, undefined]; break
    }
    case 'GET devices/:/control': {
      profile(deviceId)
      const o = overrides(deviceId, now)
      const busy = s.commands.some(command => command.device_id === deviceId && ['QUEUED', 'DISPATCHED', 'EXECUTING'].includes(describe(command, now).status))
      result = [200, {mode: 'simulator', simulator: true, fresh: true, remote_enabled: true, blocked: o.emergencyStop, busy, can_pulse: !o.emergencyStop && !busy}]
      break
    }
    case 'GET devices/:/commands': case 'GET devices/:/demo-commands':
      profile(deviceId)
      result = [200, s.commands.filter(command => command.device_id === deviceId).sort((a, b) => b.created_at - a.created_at).slice(0, 20).map(command => describe(command, now))]
      break
    case 'POST devices/:/commands': case 'POST devices/:/demo-commands': {
      profile(deviceId)
      const kind = String(body.kind)
      if (!['manual_pulse', 'stop', 'emergency_stop'].includes(kind)) throw new Failure(422, 'Unknown command')
      const existing = s.commands.find(command => command.id === body.id)
      if (existing) {result = [202, describe(existing, now)]; break}
      const duration = kind === 'manual_pulse' ? Number(body.duration_seconds ?? 5) : null
      if (duration !== null && !(Number.isInteger(duration) && duration >= 1 && duration <= 10)) throw new Failure(422, 'Pulses last 1 to 10 seconds')
      const command: Command = {id: String(body.id ?? id()), device_id: deviceId, kind, duration_seconds: duration, created_at: now}
      const o = overrides(deviceId, now)
      if (kind === 'manual_pulse' && o.emergencyStop) command.rejected = 'EMERGENCY_STOP'
      else if (kind === 'manual_pulse' && o.pulseUntil > now) command.rejected = 'PUMP_BUSY'
      if (kind === 'emergency_stop') {
        s.lockout[deviceId] = now
        s.alerts.push({id: id(), device_id: deviceId, kind: 'emergency_stop', opened_at: now, resolved_at: null, acknowledged_at: null})
      }
      s.commands.push(command)
      audit('demo.command.queued', deviceId + ': ' + kind)
      result = [202, describe(command, now)]; break
    }
    default: {
      const report = rest.match(/^devices\/:\/telemetry\.(csv|xlsx|pdf)$/)
      if (method === 'GET' && report) {
        // handled as a download by the interceptor; reaching here means a direct fetch
        result = [200, {download: report[1]}]; break
      }
      throw new Failure(404, 'This action is not available in the demo')
    }
  }
  save()
  return result
}

/** Builds a report file for a /telemetry.{csv,xlsx,pdf} link. */
export function report(url: URL): {blob: Blob, name: string} {
  if (!signedIn()) throw new Failure(401, 'Authentication required')
  const parts = url.pathname.split('/').filter(Boolean).map(decodeURIComponent)
  const deviceId = parts[5]
  const extension = url.pathname.split('.').pop() as 'csv' | 'xlsx' | 'pdf'
  const start = url.searchParams.get('start') ? Date.parse(url.searchParams.get('start')!) : Date.now() - 7 * 24 * HOUR
  const end = url.searchParams.get('end') ? Date.parse(url.searchParams.get('end')!) : Date.now()
  if (start >= end) throw new Failure(422, 'Start must be earlier than end')
  const rows = telemetryRows(deviceId, start, end)
  const name = 'siqaya-telemetry.' + extension
  if (extension === 'xlsx') return {blob: excelReport(rows), name}
  if (extension === 'pdf') {
    const range = new Date(start).toISOString().slice(0, 10) + ' to ' + new Date(Math.min(end, Date.now())).toISOString().slice(0, 10) + ' (UTC)'
    return {blob: pdfReport(rows, deviceId, range), name}
  }
  return {blob: new Blob([csvReport(rows)], {type: 'text/csv'}), name}
}

export {Failure}
export function latestReading(deviceId: string) {
  const now = Date.now()
  return reading(profile(deviceId), Math.floor(now / INTERVAL_MS) * INTERVAL_MS, overrides(deviceId, now))
}
