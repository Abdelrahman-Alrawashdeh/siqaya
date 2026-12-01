/* Engineering-style chapter visuals. They are schematic, labelled as illustrative, and never claim to be measurements. */
import Image from 'next/image'

const sensors = [
  ['Soil moisture','var(--v-soil)'],['Air temperature','var(--v-temp)'],['Air humidity','var(--v-hum)'],['Water temperature','var(--v-water)'],
  ['Tank level','var(--v-water)'],['Light','var(--v-light)'],['pH','var(--v-ph)'],
] as const
const sensorsAr = ['رطوبة التربة','حرارة الهواء','رطوبة الهواء','حرارة الماء','مستوى الخزان','الإضاءة','الحموضة']

export function RootsVisual({arabic}:{arabic:boolean}) {
  const t = arabic?{probe:'مجسّ رطوبة التربة',halo:'توزيع رطوبة توضيحي',root:'منطقة الجذور',surface:'سطح التربة'}:{probe:'Soil moisture probe',halo:'Illustrative moisture distribution',root:'Root zone',surface:'Soil surface'}
  return <svg viewBox="0 0 640 520" role="img" aria-label={t.root+' — '+t.halo} className="vis-svg roots">
    <defs>
      <linearGradient id="soil" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#6d5742"/><stop offset=".45" stopColor="#4a3a2c"/><stop offset="1" stopColor="#2b2119"/></linearGradient>
      <radialGradient id="moist" cx=".5" cy=".5" r=".5"><stop offset="0" stopColor="#38A9D8" stopOpacity=".55"/><stop offset="1" stopColor="#38A9D8" stopOpacity="0"/></radialGradient>
      <linearGradient id="leaf" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#8fd43a"/><stop offset="1" stopColor="#2e8b4a"/></linearGradient>
      <linearGradient id="metal" x1="0" x2="1"><stop offset="0" stopColor="#7d8a86"/><stop offset=".5" stopColor="#d6dedb"/><stop offset="1" stopColor="#6a7773"/></linearGradient>
    </defs>
    <rect y="170" width="640" height="350" fill="url(#soil)"/>
    <g fill="#00000022">{Array.from({length:46}).map((_,i)=><circle key={i} cx={(i*97)%640} cy={190+((i*61)%320)} r={1.5+(i%4)}/>)}</g>
    <path d="M0 170h640" stroke="#a88a68" strokeWidth="2"/>
    <ellipse className="moist" cx="395" cy="318" rx="170" ry="130" fill="url(#moist)"/>
    {/* plant */}
    <path d="M318 170c-2-40 0-80 6-118" stroke="#4c9a3f" strokeWidth="7" strokeLinecap="round" fill="none"/>
    <path d="M322 110c-50-6-92-30-112-70 52-4 100 14 112 70z" fill="url(#leaf)"/>
    <path d="M324 80c44-14 82-6 112 22-40 22-90 18-112-22z" fill="url(#leaf)" opacity=".92"/>
    <path d="M320 140c-38 2-72 18-92 46 40 8 86-4 92-46z" fill="url(#leaf)" opacity=".85"/>
    {/* roots */}
    <g className="root-lines" fill="none" stroke="#e5d6b3" strokeLinecap="round">
      <path pathLength="1" d="M318 170c4 60-6 120-2 250" strokeWidth="5"/>
      <path pathLength="1" d="M316 215c-60 20-100 50-130 110" strokeWidth="3.2"/>
      <path pathLength="1" d="M316 250c70 10 120 40 170 96" strokeWidth="3.2"/>
      <path pathLength="1" d="M314 300c-40 30-60 70-70 120" strokeWidth="2.6"/>
      <path pathLength="1" d="M316 330c40 24 70 56 92 96" strokeWidth="2.6"/>
      <path pathLength="1" d="M186 325c-22 18-34 40-40 70M486 346c10 22 14 46 12 70M244 420c-8 20-8 40 0 56M408 426c10 18 12 38 6 54" strokeWidth="1.8"/>
      <path pathLength="1" d="M250 262c-24 6-44 20-60 42M390 292c24-4 46 4 66 22" strokeWidth="1.6"/>
    </g>
    {/* probe */}
    <g className="probe">
      <rect x="428" y="96" width="22" height="262" rx="6" fill="url(#metal)"/>
      <rect x="424" y="76" width="30" height="40" rx="8" fill="#2a3834" stroke="#55665f"/>
      <circle cx="439" cy="96" r="3.5" fill="#9BD82C"/>
      <path d="M428 358l11 24 11-24z" fill="#9aa8a3"/>
      <rect x="428" y="300" width="22" height="30" fill="#0e1a15" opacity=".45"/>
    </g>
    <g className="notes" fontSize="13" fill="var(--media-ink)" fontWeight="600">
      <path className="note-line" pathLength="1" d="M450 318h70l24-52" fill="none" stroke="#C5F35A" strokeWidth="1.4"/>
      <circle cx="450" cy="318" r="4" fill="#C5F35A"/>
      <text x="622" y="262" textAnchor="end">{t.probe}</text>
      <path className="note-line" pathLength="1" d="M186 325l-70-40" fill="none" stroke="#C5F35A" strokeWidth="1.4"/>
      <text x="26" y="278">{t.root}</text>
      <text x="26" y="196" fill="#cbb994" fontSize="12">{t.surface}</text>
      <text x="410" y="470" fill="#8fd6f2" fontSize="12">{t.halo}</text>
    </g>
  </svg>
}

export function SensingVisual({arabic}:{arabic:boolean}) {
  const names = arabic?sensorsAr:sensors.map(item=>item[0])
  const left = [0,1,2,3], right = [4,5,6]
  return <svg viewBox="-40 0 720 520" role="img" aria-label={arabic?'القياسات السبعة':'The seven measurements'} className="vis-svg sensing">
    <defs><linearGradient id="board" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stopColor="#1f342b"/><stop offset="1" stopColor="#12211b"/></linearGradient></defs>
    <rect x="236" y="170" width="168" height="180" rx="16" fill="url(#board)" stroke="#3d5a4c" strokeWidth="1.5"/>
    <rect x="262" y="198" width="116" height="60" rx="6" fill="#0b1511" stroke="#34493f"/>
    <text x="320" y="233" textAnchor="middle" fontSize="15" fontWeight="800" fill="#C5F35A" letterSpacing=".12em">ESP32-S3</text>
    <g stroke="#6b7f76" strokeWidth="2">{Array.from({length:8}).map((_,i)=><g key={i}><path d={'M'+(250+i*20)+' 170v-10'}/><path d={'M'+(250+i*20)+' 350v10'}/></g>)}</g>
    <text x="320" y="302" textAnchor="middle" fontSize="12" fill="var(--media-ink)" opacity=".75">SIQAYA Edge</text>
    {left.map((n,i)=>{const y=96+i*112;return <g key={n} className="sensor" style={{'--d':i*120+'ms'} as React.CSSProperties}>
      <path className="note-line" pathLength="1" d={'M236 '+(200+i*34)+'H170V'+y+'H128'} fill="none" stroke={sensors[n][1]} strokeWidth="1.6"/>
      <circle cx="128" cy={y} r="5" fill={sensors[n][1]}/>
      <text x={arabic?'118':'118'} y={y+5} textAnchor="end" fontSize="14" fontWeight="700" fill="var(--media-ink)">{names[n]}</text></g>})}
    {right.map((n,i)=>{const y=130+i*130;return <g key={n} className="sensor" style={{'--d':(i+4)*120+'ms'} as React.CSSProperties}>
      <path className="note-line" pathLength="1" d={'M404 '+(210+i*50)+'H470V'+y+'H512'} fill="none" stroke={sensors[n][1]} strokeWidth="1.6"/>
      <circle cx="512" cy={y} r="5" fill={sensors[n][1]}/>
      <text x="524" y={y+5} fontSize="14" fontWeight="700" fill="var(--media-ink)">{names[n]}</text></g>})}
  </svg>
}

export function IrrigationVisual({arabic}:{arabic:boolean}) {
  const t = arabic?{res:'الخزان',pump:'المضخة (أمر مرحّل)',line:'خط التنقيط',bed:'حوض الزراعة',note:'التدفق توضيحي، ولا تقيسه سقاية'}:{res:'Reservoir',pump:'Pump · relay command',line:'Drip line',bed:'Growing bed',note:'Flow is illustrative — SIQAYA does not measure it'}
  return <svg viewBox="0 0 640 520" role="img" aria-label={t.res+', '+t.pump+', '+t.line} className="vis-svg irrigation">
    <defs>
      <linearGradient id="glass" x1="0" x2="1"><stop offset="0" stopColor="#ffffff" stopOpacity=".18"/><stop offset=".5" stopColor="#ffffff" stopOpacity=".03"/><stop offset="1" stopColor="#ffffff" stopOpacity=".12"/></linearGradient>
      <linearGradient id="water" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#58c2ea"/><stop offset="1" stopColor="#1d7da8"/></linearGradient>
      <linearGradient id="bed" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor="#6d5742"/><stop offset="1" stopColor="#3a2d22"/></linearGradient>
      <clipPath id="tank"><rect x="60" y="130" width="150" height="230" rx="16"/></clipPath>
    </defs>
    <g clipPath="url(#tank)"><rect x="60" y="210" width="150" height="150" fill="url(#water)" opacity=".9"/><path className="wave" d="M40 212q25-8 50 0t50 0 50 0 50 0 50 0V230H40z" fill="#8bdcf6" opacity=".6"/></g>
    <rect x="60" y="130" width="150" height="230" rx="16" fill="url(#glass)" stroke="#6f8a80" strokeWidth="2"/>
    <rect x="52" y="120" width="166" height="16" rx="8" fill="#2d403a" stroke="#506a60"/>
    <path className="pipe" d="M135 360v38h110" fill="none" stroke="#364a43" strokeWidth="14" strokeLinecap="round"/>
    <circle cx="275" cy="398" r="34" fill="#22332d" stroke="#6f8a80" strokeWidth="2"/><circle cx="275" cy="398" r="14" fill="#9BD82C" opacity=".9"/>
    <path className="pipe" d="M309 398h90v-18h190" fill="none" stroke="#364a43" strokeWidth="14" strokeLinecap="round"/>
    <path className="flow" d="M135 360v38h110M309 398h90v-18h190" fill="none" stroke="#7fd4f4" strokeWidth="4" strokeLinecap="round" strokeDasharray="2 16"/>
    <rect x="400" y="350" width="210" height="64" rx="10" fill="url(#bed)"/>
    {[430,490,550].map(x=><g key={x}><path d={'M'+x+' 350c-2-26 4-44 14-58 6 20 2 40-14 58z'} fill="#6fbf3f"/><path d={'M'+x+' 350c4-24-2-40-16-52-4 20 2 38 16 52z'} fill="#3f9d4a"/><path className="drip" d={'M'+x+' 346v0'} stroke="#7fd4f4" strokeWidth="3" strokeLinecap="round"/></g>)}
    <g fontSize="13" fontWeight="600" fill="var(--media-ink)">
      <text x="60" y="110">{t.res}</text><text x="212" y="456">{t.pump}</text><text x="440" y="262">{t.bed}</text><text x="440" y="446">{t.line}</text></g>
    <text x="30" y="500" fontSize="12" fill="#8fd6f2">{t.note}</text>
  </svg>
}

export function ConnectedVisual({arabic}:{arabic:boolean}) {
  const nodes = arabic?['ESP32-S3','وسيط MQTT','خدمة سقاية','WebSocket','مساحة العمل']:['ESP32-S3','MQTT broker','SIQAYA API','WebSocket','Workspace']
  const meta = arabic?['القياسات','TLS + حسابات','حفظ وصلاحيات','تحديث فوري','عرض']:['Telemetry','TLS · ACL','Store · permissions','Live push','Display']
  return <svg viewBox="10 140 620 240" role="img" aria-label={nodes.join(' → ')} className="vis-svg connected">
    <path className="note-line" pathLength="1" d="M70 260H570" stroke="#3d5a4c" strokeWidth="2" fill="none"/>
    <path className="packet-path" d="M70 260H570" stroke="#C5F35A" strokeWidth="2.4" strokeDasharray="3 18" strokeLinecap="round" fill="none"/>
    {nodes.map((name,i)=>{const x=70+i*125;const up=i%2===0;return <g key={name} className="node" style={{'--d':i*140+'ms'} as React.CSSProperties}>
      <rect x={x-46} y="228" width="92" height="64" rx="12" fill="#13221c" stroke={i===0||i===4?'#C5F35A':'#3d5a4c'} strokeWidth="1.6"/>
      {i===0 && <g stroke="#6b7f76" strokeWidth="2">{[0,1,2,3,4].map(k=><path key={k} d={'M'+(x-30+k*15)+' 228v-8'}/>)}</g>}
      {i===4 && <g fill="none" stroke="#C5F35A" strokeWidth="1.6"><rect x={x-24} y="240" width="48" height="30" rx="3"/><path d={'M'+(x-16)+' 262l10-8 8 5 12-10'}/></g>}
      {i===1 && <g fill="none" stroke="#9aa8a3" strokeWidth="1.6"><circle cx={x} cy="260" r="12"/><path d={'M'+x+' 248v-9M'+x+' 272v9M'+(x-12)+' 260h-9M'+(x+12)+' 260h9'}/></g>}
      {i===2 && <g fill="none" stroke="#9aa8a3" strokeWidth="1.6"><rect x={x-18} y="244" width="36" height="12" rx="3"/><rect x={x-18} y="262" width="36" height="12" rx="3"/></g>}
      {i===3 && <g fill="none" stroke="#9aa8a3" strokeWidth="1.6"><path d={'M'+(x-16)+' 260q8-14 16 0t16 0'}/></g>}
      <text x={x} y={up?208:326} textAnchor="middle" fontSize="13" fontWeight="700" fill="var(--media-ink)">{name}</text>
      <text x={x} y={up?190:344} textAnchor="middle" fontSize="11.5" fill="#9fb4aa">{meta[i]}</text></g>})}
  </svg>
}

export function DashboardVisual({screenshot,arabic}:{screenshot:string|null,arabic:boolean}) {
  return <div className="vis-browser">
    <div className="vis-browser-bar" aria-hidden="true"><i/><i/><i/><span>siqaya · workspace</span></div>
    {screenshot ? <Image src={screenshot} alt={arabic?'لقطة من مساحة عمل سقاية':'Screenshot of the SIQAYA workspace'} width={1440} height={900} sizes="(max-width:960px) 92vw, 52vw" className="vis-shot"/>
      : <div className="vis-shot-empty">{arabic?'لقطة المنصة قيد الإعداد':'Platform capture pending'}</div>}
  </div>
}
