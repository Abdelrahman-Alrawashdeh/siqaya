import Image from 'next/image'
import Link from 'next/link'

export function Brand({arabic=false,href,className=''}:{arabic?:boolean,href?:string,className?:string} = {}) {
  return <Link className={'brand '+className} href={href ?? (arabic?'/ar':'/')} aria-label={arabic?'سقاية، الصفحة الرئيسية':'SIQAYA home'}>
    <Image src="/brand/siqaya-mark.png" alt="" width={40} height={40}/>
    <span className="brand-word">{arabic?'سقاية':'SIQAYA'}</span>
  </Link>
}
