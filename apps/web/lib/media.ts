import 'server-only'
import {existsSync} from 'node:fs'
import path from 'node:path'

/** Returns the public URL only when the file really exists, so the UI never points at a missing film. */
export function publicAsset(kind:'videos'|'posters', name:string) {
  return existsSync(path.join(process.cwd(), 'public', kind, name)) ? '/'+kind+'/'+name : null
}
export function film(base:string) {
  return {mp4:publicAsset('videos', base+'.mp4'), webm:publicAsset('videos', base+'.webm'), mobile:publicAsset('videos', base+'-mobile.mp4')}
}

export type Film = {mp4:string,webm:string|null,mobile:string|null,poster:string|null}
/** A film with its poster, or null while the MP4 has not been rendered. */
export function filmWithPoster(base:string):Film|null {
  const f = film(base)
  return f.mp4 ? {mp4:f.mp4, webm:f.webm, mobile:f.mobile, poster:publicAsset('posters', base+'.jpg')} : null
}
