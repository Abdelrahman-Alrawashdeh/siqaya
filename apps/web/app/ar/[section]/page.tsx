import type {Metadata} from 'next'
import {notFound} from 'next/navigation'
import {arabicPages} from '../../content'
import {SectionPage} from '../../section-page'

type Props = {params:Promise<{section:string}>}

function content(section:string) {
  if (!Object.hasOwn(arabicPages,section)) notFound()
  return arabicPages[section as keyof typeof arabicPages]
}

export function generateStaticParams() {
  return Object.keys(arabicPages).map(section=>({section}))
}

export async function generateMetadata({params}:Props):Promise<Metadata> {
  const page = content((await params).section)
  return {title:{absolute:page.label+' | سقاية'},description:page.description}
}

export default async function ArabicSection({params}:Props) {
  const {section} = await params
  return <SectionPage page={content(section)} section={section} arabic/>
}
