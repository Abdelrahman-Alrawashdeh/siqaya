'use client'

import {Brand} from './brand'

export default function ErrorPage({reset}:{error:Error&{digest?:string},reset:()=>void}) {
  return <main id="main" className="system"><div className="system-card fade-in">
    <Brand/><p className="system-code">ERROR</p><h1>Something went wrong.</h1>
    <p>The page could not be displayed. Your data is unaffected. Try again, or reload the page.</p>
    <div className="actions"><button className="button" onClick={reset}>Try again</button><a className="button outline" href="/">Back to SIQAYA</a></div>
  </div></main>
}
