import type {Metadata} from 'next'
import {ArabicDocument} from './arabic-document'

export const metadata: Metadata = {
  title: {absolute:'سقاية | ذكاء في كل قطرة'},
  description:'تقنيات الاستشعار والري الدقيق للزراعة.',
}

export default function ArabicLayout({children}:{children:React.ReactNode}) {
  return <div lang="ar" dir="rtl" className="locale-ar"><ArabicDocument/>{children}</div>
}
