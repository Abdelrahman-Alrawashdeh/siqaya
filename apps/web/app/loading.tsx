import Image from 'next/image'

export default function Loading() {
  return <div className="system" role="status" aria-label="Loading"><Image className="loader-mark" src="/brand/siqaya-mark.png" alt="" width={56} height={56}/><span className="visually-hidden">Loading…</span></div>
}
