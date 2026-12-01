export type Value = number|string|boolean|null
export type Reading = {received_at:string,payload:{sensors:Record<string,Value>,irrigation?:Record<string,Value>,configuration?:Record<string,Value>}}
