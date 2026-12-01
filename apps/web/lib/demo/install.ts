/**
 * Installs the in-browser demo backend: /api/v1 requests, the live telemetry WebSocket and report downloads
 * are answered locally, so the full workspace runs as a static site.
 */

import {Failure, handle, report} from './server'

const API = /^\/api\/v1(\/|$)/
const REPORT = /^\/api\/v1\/organizations\/[^/]+\/devices\/[^/]+\/telemetry\.(csv|xlsx|pdf)$/
const latency = () => new Promise(resolve => setTimeout(resolve, 90 + Math.random() * 140))

function json(status: number, body: unknown) {
  return new Response(status === 204 || body === undefined ? null : JSON.stringify(body), {
    status, headers: {'Content-Type': 'application/json', 'Cache-Control': 'no-store', 'X-SIQAYA-Demo': 'true'},
  })
}

function download(url: URL) {
  try {
    const {blob, name} = report(url)
    const link = document.createElement('a')
    link.href = URL.createObjectURL(blob)
    link.download = name
    document.body.append(link)
    link.click()
    link.remove()
    setTimeout(() => URL.revokeObjectURL(link.href), 10_000)
  } catch (error) {
    if (error instanceof Failure && error.status === 401) location.assign('/auth/login?reason=expired')
    else alert((error as Error).message)
  }
}

/** Telemetry notifications every five seconds, like Redis + WebSocket on the real stack. */
class DemoSocket extends EventTarget {
  static CONNECTING = 0; static OPEN = 1; static CLOSING = 2; static CLOSED = 3
  readonly CONNECTING = 0; readonly OPEN = 1; readonly CLOSING = 2; readonly CLOSED = 3
  url: string
  readyState = 0
  protocol = ''
  extensions = ''
  bufferedAmount = 0
  binaryType: BinaryType = 'blob'
  onopen: ((event: Event) => void) | null = null
  onmessage: ((event: MessageEvent) => void) | null = null
  onclose: ((event: CloseEvent) => void) | null = null
  onerror: ((event: Event) => void) | null = null
  private timer?: ReturnType<typeof setInterval>

  constructor(url: string | URL) {
    super()
    this.url = String(url)
    setTimeout(() => {
      if (this.readyState !== 0) return
      this.readyState = 1
      this.emit(new Event('open'))
      this.timer = setInterval(() => this.emit(new MessageEvent('message', {data: JSON.stringify({type: 'telemetry'})})), 5000)
    }, 250)
  }
  private emit(event: Event) {
    const handler = (this as unknown as Record<string, ((event: Event) => void) | null>)['on' + event.type]
    handler?.call(this, event)
    this.dispatchEvent(event)
  }
  send() {}
  close() {
    if (this.readyState >= 2) return
    clearInterval(this.timer)
    this.readyState = 3
    this.emit(new CloseEvent('close', {code: 1000, wasClean: true}))
  }
}

let installed = false
export function installDemo() {
  if (installed || typeof window === 'undefined') return
  installed = true

  const nativeFetch = window.fetch.bind(window)
  window.fetch = async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const request = input instanceof Request ? input : null
    const url = new URL(request ? request.url : String(input), location.href)
    if (url.origin !== location.origin || !API.test(url.pathname)) return nativeFetch(input, init)
    const method = (init.method ?? request?.method ?? 'GET').toUpperCase()
    const signal = init.signal ?? request?.signal
    let body: Record<string, unknown> = {}
    const raw = init.body ?? (request && method !== 'GET' ? await request.clone().text() : null)
    if (typeof raw === 'string' && raw) try {body = JSON.parse(raw)} catch {}
    await latency()
    if (signal?.aborted) throw new DOMException('The operation was aborted.', 'AbortError')
    if (REPORT.test(url.pathname)) {
      try {
        const {blob} = report(url)
        return new Response(blob, {status: 200, headers: {'Content-Type': blob.type}})
      } catch (error) {
        return json(error instanceof Failure ? error.status : 500, {detail: (error as Error).message})
      }
    }
    try {
      const [status, result] = handle(method, url, body)
      return json(status, result)
    } catch (error) {
      if (error instanceof Failure) return json(error.status, {detail: error.message})
      console.error('[SIQAYA demo]', error)
      return json(500, {detail: 'SIQAYA Core could not complete that request.'})
    }
  }

  const NativeSocket = window.WebSocket
  const Socket = function (this: unknown, url: string | URL, protocols?: string | string[]) {
    const target = new URL(String(url), location.href)
    if (API.test(target.pathname)) return new DemoSocket(url)
    return new NativeSocket(url, protocols)
  } as unknown as typeof WebSocket
  Object.assign(Socket, {CONNECTING: 0, OPEN: 1, CLOSING: 2, CLOSED: 3, prototype: NativeSocket.prototype})
  window.WebSocket = Socket

  // report links are plain anchors: build the file instead of navigating to an API that does not exist here
  document.addEventListener('click', event => {
    const anchor = (event.target as Element | null)?.closest?.('a[href]') as HTMLAnchorElement | null
    if (!anchor || event.defaultPrevented || event.button !== 0) return
    const url = new URL(anchor.href, location.href)
    if (url.origin !== location.origin || !REPORT.test(url.pathname)) return
    event.preventDefault()
    download(url)
  }, true)
}
