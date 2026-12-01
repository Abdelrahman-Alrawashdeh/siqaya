'use client'

import {useState} from 'react'
import {KeyRound,Languages,LogOut,Palette,PanelLeft,UserRound} from 'lucide-react'
import {api} from '../api'
import {useI18n} from '../i18n'
import {Gate,PageHeader} from '../kit'
import {PanelHead} from '../sections'
import {ThemePicker} from '../../theme-picker'
import {useWorkspace} from '../workspace'
import {ChangePassword} from './change-password'

export default function SettingsPage() {
  const {t,locale,setLocale} = useI18n()
  const w = useWorkspace()
  const [error,setError] = useState('')
  async function signOutEverywhere() {
    try {await api('/auth/logout-all',{method:'POST'});location.assign('/auth/login')}
    catch (failure) {setError((failure as Error).message)}
  }
  return <>
    <PageHeader title="Settings" hint="Your account and how the workspace looks for you."/>
    <Gate>
      <div className="grid-2">
        <div className="stack">
          <article className="panel pad">
            <PanelHead icon={<UserRound size={18}/>} title="Account" hint="The account you are signed in with."/>
            <dl className="summary one">
              <div><dt>{t('Email')}</dt><dd dir="ltr" className="ltr-cell">{w.email}</dd></div>
            </dl>
            <h3 className="sub-title">{t('Organizations')}</h3>
            <ul className="org-list">{w.orgs.map(item=><li key={item.id}><div><strong data-server>{item.name}</strong><span className="hint">{t(item.role==='admin'?'Administrator':'Viewer')}</span></div>
              {item.demo && <span className="chip warn">{t('DEMO MODE')}</span>}{item.id===w.orgId && <span className="chip ok">{t('Current')}</span>}</li>)}</ul>
          </article>
          <article className="panel pad">
            <PanelHead icon={<KeyRound size={18}/>} title="Security" hint="Change your password and manage your sessions."/>
            <ChangePassword/>
            <div className="subpanel stack">
              <h3>{t('Sessions')}</h3>
              <p className="hint">{t('Sessions last 8 hours. Sign out everywhere if you used a shared computer or suspect someone else has access.')}</p>
              {error && <p role="alert" className="notice crit">{t(error)}</p>}
              <div className="control-row">
                <button type="button" className="button outline sm" onClick={()=>void w.signOut()}><LogOut size={14} aria-hidden="true"/>{t('Sign out')}</button>
                <button type="button" className="button outline sm danger-text" onClick={()=>void signOutEverywhere()}>{t('Sign out everywhere')}</button>
              </div>
            </div>
          </article>
        </div>
        <article className="panel pad">
          <PanelHead icon={<Palette size={18}/>} title="Appearance" hint="Saved in this browser."/>
          <div className="field"><span id="lang-label"><Languages size={14} aria-hidden="true"/> {t('Language')}</span>
            <div className="segmented" role="group" aria-labelledby="lang-label">
              <button type="button" aria-pressed={locale==='en'} onClick={()=>setLocale('en')} lang="en">English</button>
              <button type="button" aria-pressed={locale==='ar'} onClick={()=>setLocale('ar')} lang="ar">العربية</button>
            </div></div>
          <div className="field"><span>{t('Color theme')}</span><ThemePicker arabic={locale==='ar'} className="settings-theme"/></div>
          <p className="hint"><PanelLeft size={14} aria-hidden="true"/> {t('Collapse or expand the sidebar with the control at its bottom. Your choice is remembered.')}</p>
        </article>
      </div>
    </Gate>
  </>
}
