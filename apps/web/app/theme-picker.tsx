'use client'

import {useEffect,useRef,useState} from 'react'
import {Palette} from 'lucide-react'

export function ThemePicker({arabic=false,className=''}:{arabic?:boolean,className?:string} = {}) {
  const [theme,setTheme]=useState('light')
  const touched = useRef(false)
  useEffect(()=>{
    try {
      const saved=localStorage.getItem('siqaya-theme')
      // never overwrite a choice the user already made while the page was hydrating
      if(touched.current) return
      if(saved==='light' || saved==='dark' || saved==='system') setTheme(saved)
      else setTheme(document.documentElement.dataset.theme ?? 'system')
    } catch {}
  },[])
  return <label className={'theme-picker '+className}><Palette size={15} aria-hidden="true"/><span className="visually-hidden">{arabic?'مظهر الألوان':'Color theme'}</span>
    <select name="theme" autoComplete="off" value={theme} onChange={event=>{
      const next=event.target.value
      touched.current=true
      const root=document.documentElement
      setTheme(next)
      root.classList.add('theme-anim')
      if(next==='system') delete root.dataset.theme
      else root.dataset.theme=next
      setTimeout(()=>root.classList.remove('theme-anim'),420)
      try {localStorage.setItem('siqaya-theme',next)} catch {}
    }}><option value="system">{arabic?'النظام':'System'}</option><option value="light">{arabic?'فاتح':'Light'}</option><option value="dark">{arabic?'داكن':'Dark'}</option></select>
  </label>
}
