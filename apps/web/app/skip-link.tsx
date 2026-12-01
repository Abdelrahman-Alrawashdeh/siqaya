'use client'

import {useEffect,useState} from 'react'

/** First focusable element on every page. Follows the document language. */
export function SkipLink() {
  const [arabic,setArabic] = useState(false)
  useEffect(()=>{
    const read = ()=>setArabic(document.documentElement.lang==='ar')
    read()
    const observer = new MutationObserver(read)
    observer.observe(document.documentElement,{attributes:true,attributeFilter:['lang']})
    return ()=>observer.disconnect()
  },[])
  return <a className="skip-link" href="#main">{arabic?'تخطَّ إلى المحتوى':'Skip to content'}</a>
}
