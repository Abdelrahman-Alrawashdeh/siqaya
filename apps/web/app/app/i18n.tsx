'use client'

import {createContext,useCallback,useContext,useEffect,useMemo,useRef,useState} from 'react'
import {ar,enums} from './ar'

export type Locale = 'en'|'ar'
type Params = Record<string,string|number>
type Api = {
  locale:Locale,setLocale:(locale:Locale)=>void,
  /** Translate an English UI string. Unknown strings (for example server messages) pass through unchanged. */
  t:(text:string,params?:Params)=>string,
  /** Locale-aware number. Latin digits are kept in Arabic: they are the convention for readings in the region. */
  num:(value:number,max?:number)=>string,
  dateTime:(iso:string|Date,options?:Intl.DateTimeFormatOptions)=>string,
  /** Device-reported codes (state, command status, reason) shown as text. */
  code:(namespace:keyof typeof enums,value:string)=>string,
}

const tag = (locale:Locale)=>locale==='ar' ? 'ar-JO-u-nu-latn' : undefined
const fallback = (value:string)=>value.replaceAll('_',' ')
const I18n = createContext<Api|null>(null)

export function applyLocale(locale:Locale) {
  const root = document.documentElement
  root.lang = locale
  if (locale==='ar') root.dir = 'rtl'; else root.removeAttribute('dir')
  root.classList.toggle('locale-ar',locale==='ar')
}

export function I18nProvider({children}:{children:React.ReactNode}) {
  const [locale,setState] = useState<Locale>('en')
  const first = useRef(true)
  useEffect(()=>{
    let saved:string|null = null
    try {saved = localStorage.getItem('siqaya-locale')} catch {}
    if (saved==='ar') setState('ar')
    return ()=>{
      // leaving the workspace restores the document defaults for public pages
      document.documentElement.classList.remove('locale-ar')
    }
  },[])
  // the first commit is always 'en' (matches the server render); the document already carries the saved locale from the inline script
  useEffect(()=>{if(first.current){first.current=false;return};applyLocale(locale)},[locale])
  const setLocale = useCallback((next:Locale)=>{
    setState(next)
    try {localStorage.setItem('siqaya-locale',next)} catch {}
  },[])
  const api = useMemo<Api>(()=>({
    locale,setLocale,
    t:(text,params)=>{
      let out = locale==='ar' ? (ar[text] ?? text) : text
      if (params) for (const [key,value] of Object.entries(params)) out = out.replaceAll('{'+key+'}',String(value))
      return out
    },
    num:(value,max=2)=>new Intl.NumberFormat(tag(locale),{maximumFractionDigits:max}).format(value),
    dateTime:(iso,options)=>{
      const date = typeof iso==='string' ? new Date(iso) : iso
      return options ? new Intl.DateTimeFormat(tag(locale),options).format(date) : date.toLocaleString(tag(locale))
    },
    code:(namespace,value)=>locale==='ar' ? (enums[namespace][value] ?? fallback(value)) : fallback(value),
  }),[locale,setLocale])
  return <I18n.Provider value={api}>{children}</I18n.Provider>
}

export function useI18n() {
  const api = useContext(I18n)
  if (!api) throw Error('useI18n must be used inside I18nProvider')
  return api
}
