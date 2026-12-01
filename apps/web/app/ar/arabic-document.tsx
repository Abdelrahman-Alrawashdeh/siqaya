'use client'

import {useEffect} from 'react'

export function ArabicDocument() {
  useEffect(()=>{
    const root = document.documentElement
    const language = root.lang
    const direction = root.dir
    root.lang = 'ar'
    root.dir = 'rtl'
    return ()=>{
      root.lang = language
      if (direction) root.dir = direction
      else root.removeAttribute('dir')
    }
  },[])
  return null
}
