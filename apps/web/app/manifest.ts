import type {MetadataRoute} from 'next'

export const dynamic = 'force-static'

export default function manifest():MetadataRoute.Manifest {
  return {
    id:'/',name:'SIQAYA',short_name:'SIQAYA',
    description:'Environmental intelligence and precision irrigation.',
    start_url:'/',display:'standalone',background_color:'#f7f8f5',theme_color:'#103b2b',
    icons:[{src:'/brand/icon-192.png',sizes:'192x192',type:'image/png'},{src:'/brand/icon-512.png',sizes:'512x512',type:'image/png'}],
  }
}
