'use client'

import {useState,type FormEvent} from 'react'
import {Plus,Sprout} from 'lucide-react'
import {api} from '../api'
import {useI18n} from '../i18n'
import {Gate,PageHeader} from '../kit'
import {PanelHead} from '../sections'
import {useWorkspace} from '../workspace'

export default function Farms() {
  const {t,num} = useI18n()
  const w = useWorkspace()
  const [busy,setBusy] = useState(false)
  async function create(event:FormEvent<HTMLFormElement>, kind:'farm'|'zone') {
    event.preventDefault()
    const form = event.currentTarget
    const fields = new FormData(form)
    const endpoint = kind === 'farm' ? '/farms' : '/farms/'+encodeURIComponent(String(fields.get('farm')) )+'/zones'
    setBusy(true)
    w.setFailure('')
    try {
      await api(w.path+endpoint,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify({name:fields.get('name')})})
      w.bumpAudit()
      await w.refreshInventory()
      form.reset()
    } catch (error) {
      w.setFailure((error as Error).message)
    } finally {
      setBusy(false)
    }
  }
  const inventory = w.inventory
  return <>
    <PageHeader title="Farms and zones" hint="How your sites and growing zones are organized."/>
    <Gate need="inventory">
      {inventory && <article className="panel pad">
        <PanelHead icon={<Sprout size={18}/>} title="Farms and zones" hint="How your sites and growing zones are organized." quiet/>
        {inventory.farms.length===0 && <div className="empty"><Sprout size={28} aria-hidden="true"/><p>{t('No farms have been created.')}</p></div>}
        <div className="farm-list">{inventory.farms.map(farm=><section key={farm.id} className="farm"><div className="farm-head"><h3>{farm.name}</h3><span className="chip">{t('{n} zones',{n:num(inventory.zones.filter(zone=>zone.farm_id===farm.id).length,0)})}</span></div>
          <ul className="zone-chips">{inventory.zones.filter(zone=>zone.farm_id===farm.id).map(zone=><li key={zone.id} className="chip">{zone.name}</li>)}</ul></section>)}</div>
        {w.canWriteInventory && <div className="split">
          <form className="subpanel stack" onSubmit={event=>void create(event,'farm')}><label className="field">{t('Farm name')}<input name="name" autoComplete="off" required maxLength={120}/></label><button className="button sm rect" disabled={busy} aria-busy={busy}><Plus size={15} aria-hidden="true"/>{t('Add farm')}</button></form>
          {inventory.farms.length>0 && <form className="subpanel stack" onSubmit={event=>void create(event,'zone')}><label className="field">{t('Farm')}<select name="farm" autoComplete="off">{inventory.farms.map(farm=><option value={farm.id} key={farm.id}>{farm.name}</option>)}</select></label><label className="field">{t('Zone name')}<input name="name" autoComplete="off" required maxLength={120}/></label><button className="button sm rect" disabled={busy} aria-busy={busy}><Plus size={15} aria-hidden="true"/>{t('Add zone')}</button></form>}
        </div>}
      </article>}
    </Gate>
  </>
}
