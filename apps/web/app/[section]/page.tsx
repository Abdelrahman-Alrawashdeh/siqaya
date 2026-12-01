import {notFound} from 'next/navigation'
import {pages} from '../content'
import {SectionPage} from '../section-page'

export function generateStaticParams() {
  return Object.keys(pages).map(section => ({section}))
}
export default async function Section({params}: {params:Promise<{section:string}>}) {
  const {section} = await params
  if (!Object.hasOwn(pages, section)) notFound()
  return <SectionPage page={pages[section as keyof typeof pages]} section={section}/>
}
