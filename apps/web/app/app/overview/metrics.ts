import {Activity,Droplet,Droplets,Gauge,Sun,Thermometer,Waves,type LucideIcon} from 'lucide-react'

export const metrics = [
  ['soil_moisture','Soil moisture','%','soil_valid'],
  ['air_temperature','Air temperature',' °C','air_valid'],
  ['air_humidity','Air humidity','%','air_valid'],
  ['water_temperature','Water temperature',' °C','water_temperature_valid'],
  ['water_level','Tank level','%','water_level_valid'],
  ['light_intensity','Light',' lx','light_valid'],
  ['ph','pH','','ph_valid'],
] as const

export const metricMeta:Record<string,{color:string,icon:LucideIcon}> = {
  soil_moisture:{color:'var(--c-soil)',icon:Droplet},
  air_temperature:{color:'var(--c-temp)',icon:Thermometer},
  air_humidity:{color:'var(--c-humidity)',icon:Droplets},
  water_temperature:{color:'var(--c-water)',icon:Waves},
  water_level:{color:'var(--c-water)',icon:Gauge},
  light_intensity:{color:'var(--c-light)',icon:Sun},
  ph:{color:'var(--c-ph)',icon:Activity},
}
