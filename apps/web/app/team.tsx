import Image from 'next/image'

type Member = {name:string,role:string,detail?:string,photo:string,lead?:boolean}
const copy = {
  en:{eyebrow:'The team',title:'Meet the people behind SIQAYA.',lead:'Engineers building connected intelligence for agriculture.',leader:'Team Leader',members:[
    {name:'Abdelrahman Alrawashdeh',role:'Full Stack Developer & Cybersecurity Engineer',photo:'/team/abdelrahman-alomari.jpg',lead:true},
    {name:'Abdelrahman Alomari',role:'IoT',photo:'/team/alomari-portrait.jpg'},
  ] as Member[]},
  ar:{eyebrow:'الفريق',title:'تعرّف على من يقف خلف سقاية.',lead:'مهندسون يبنون ذكاءً متصلًا للزراعة.',leader:'قائد الفريق',members:[
    {name:'عبدالرحمن الرواشدة',role:'مطوّر Full Stack ومهندس أمن سيبراني',photo:'/team/abdelrahman-alomari.jpg',lead:true},
    {name:'عبدالرحمن العمري',role:'إنترنت الأشياء (IoT)',photo:'/team/alomari-portrait.jpg'},
  ] as Member[]},
}

export function Team({arabic=false}:{arabic?:boolean}) {
  const c = arabic?copy.ar:copy.en
  return <section className="team" id="team" aria-labelledby="team-title">
    <div className="team-head" data-reveal><p className="eyebrow">{c.eyebrow}</p><h2 id="team-title">{c.title}</h2><p className="team-lead">{c.lead}</p></div>
    <ul className="team-grid">
      {c.members.map((m,i)=><li key={m.name} className="team-card" data-lead={m.lead||undefined} data-reveal data-delay={i*0.1}>
        <div className="team-photo"><Image src={m.photo} alt={m.name} width={280} height={280} sizes="140px"/></div>
        <div className="team-meta">
          {m.lead && <span className="chip ok">{c.leader}</span>}
          <h3>{m.name}</h3>
          <p>{m.role}</p>
        </div>
      </li>)}
    </ul>
  </section>
}
