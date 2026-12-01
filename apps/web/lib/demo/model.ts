/**
 * Synthetic telemetry for the public demo.
 * Every value is a pure function of the device and the timestamp, so charts, reports and the live view agree
 * with each other and the data keeps moving without a server.
 */

export const FIELDS = {
  soil_moisture: ['soil_valid', 'Soil moisture (%)'],
  air_temperature: ['air_valid', 'Air temperature (°C)'],
  air_humidity: ['air_valid', 'Air humidity (%)'],
  water_temperature: ['water_temperature_valid', 'Water temperature (°C)'],
  water_level: ['water_level_valid', 'Tank level (%)'],
  light_intensity: ['light_valid', 'Light (lx)'],
  ph: ['ph_valid', 'pH'],
} as const
export type Field = keyof typeof FIELDS

export type DeviceProfile = {id: string, seed: number, climate: number, lightValid: boolean}

export const INTERVAL_MS = 5000
const HOUR = 3600_000
const DAY = 24 * HOUR
const IRRIGATION_PERIOD = 6 * HOUR
const IRRIGATION_LENGTH = 4 * 60_000

/** Deterministic noise in [-1, 1]. */
function noise(seed: number, t: number) {
  const x = Math.sin(seed * 12.9898 + Math.floor(t / INTERVAL_MS) * 78.233) * 43758.5453
  return (x - Math.floor(x)) * 2 - 1
}
const round = (value: number, digits: number) => Number(value.toFixed(digits))
const clamp = (value: number, low: number, high: number) => Math.min(high, Math.max(low, value))

/** Hours since local midnight in Jordan (UTC+3), where the demo farms are. */
const localHour = (t: number) => (((t + 3 * HOUR) % DAY) + DAY) % DAY / HOUR

export function pumping(device: DeviceProfile, t: number) {
  const phase = (t + device.seed * 47 * 60_000) % IRRIGATION_PERIOD
  return phase < IRRIGATION_LENGTH
}

export function sensors(device: DeviceProfile, t: number) {
  const h = localHour(t)
  const s = device.seed
  const daylight = clamp(Math.sin(((h - 6) / 13) * Math.PI), 0, 1)
  const air = 19 + device.climate + 9 * Math.sin(((h - 9) / 24) * 2 * Math.PI) + 0.25 * noise(s, t)
  const humidity = clamp(58 - 18 * Math.sin(((h - 9) / 24) * 2 * Math.PI) + 0.8 * noise(s + 1, t), 20, 95)
  // soil dries between irrigation cycles and recovers while the pump runs
  const phase = (t + s * 47 * 60_000) % IRRIGATION_PERIOD
  const soil = phase < IRRIGATION_LENGTH
    ? 36 + 28 * (phase / IRRIGATION_LENGTH)
    : 64 - 28 * Math.pow((phase - IRRIGATION_LENGTH) / (IRRIGATION_PERIOD - IRRIGATION_LENGTH), 0.8)
  // the tank empties over three days, then it is refilled
  const tankPhase = ((t + s * 9 * HOUR) % (3 * DAY)) / (3 * DAY)
  const tank = 92 - 58 * tankPhase
  return {
    soil_moisture: round(clamp(soil + 0.6 * noise(s + 2, t), 0, 100), 5),
    air_temperature: round(air, 1),
    air_humidity: round(humidity, 1),
    water_temperature: round(17.5 + device.climate * 0.5 + 2.2 * Math.sin(((h - 11) / 24) * 2 * Math.PI) + 0.06 * noise(s + 3, t), 4),
    water_level: round(clamp(tank + 0.4 * noise(s + 4, t), 0, 100), 5),
    light_intensity: device.lightValid ? Math.round(daylight * (28000 + 4000 * Math.sin(s)) + (daylight > 0 ? 120 * Math.abs(noise(s + 5, t)) : 0)) : null,
    ph: round(6.55 + 0.12 * Math.sin(((h - 4) / 24) * 2 * Math.PI) + 0.03 * noise(s + 6, t), 2),
    soil_valid: true,
    air_valid: true,
    water_temperature_valid: true,
    water_level_valid: true,
    light_valid: device.lightValid,
    ph_valid: true,
    ph_status: 'OK',
  }
}

export type Overrides = {emergencyStop: boolean, pulseUntil: number}

export function reading(device: DeviceProfile, t: number, overrides?: Overrides) {
  const bootStart = Math.floor(t / DAY) * DAY - device.seed * 1000
  const manual = !!overrides && overrides.pulseUntil > t
  const relay = !overrides?.emergencyStop && (manual || pumping(device, t))
  const values = sensors(device, t)
  if (relay && manual) values.soil_moisture = round(Math.min(100, values.soil_moisture + 6), 5)
  return {
    received_at: new Date(t).toISOString(),
    payload: {
      protocol_version: 1,
      device_id: device.id,
      firmware_version: 'simulator',
      boot_id: 'demo' + device.seed.toString(16).padStart(4, '0'),
      sequence: Math.floor((t - bootStart) / INTERVAL_MS),
      uptime_ms: t - bootStart,
      measured_at: null,
      sensors: values,
      irrigation: {
        state: overrides?.emergencyStop ? 'LOCKOUT' : relay ? 'PUMPING' : 'IDLE',
        pump_relay_command_active: relay,
        leds_active: values.light_intensity !== null && values.light_intensity < 800,
        cycles: Math.floor((t % DAY) / IRRIGATION_PERIOD),
        emergency_stop: !!overrides?.emergencyStop,
        persistent_fault: false,
      },
      configuration: {remote_commands: true},
      network: {wifi_connected: true, rssi: -48 - Math.round(6 * Math.abs(noise(device.seed + 7, t)))},
    },
  }
}

/** Readings from newest to oldest, aligned to the device's 5 second reporting interval. */
export function history(device: DeviceProfile, now: number, count: number, step = INTERVAL_MS, end = now, overrides?: Overrides) {
  const latest = Math.floor(Math.min(now, end - 1) / step) * step
  const rows = []
  for (let index = 0; index < count; index++) {
    const t = latest - index * step
    rows.push(reading(device, t, t > now - 60_000 ? overrides : undefined))
  }
  return rows
}

export function fieldValue(device: DeviceProfile, field: Field, t: number) {
  const values = sensors(device, t) as Record<string, number | boolean | string | null>
  const flag = FIELDS[field][0]
  const value = values[field]
  return values[flag] === true && typeof value === 'number' ? value : null
}
