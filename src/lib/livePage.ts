/**
 * A tool's rendered output shown somewhere other than its own pane:
 *  - `liveTab`  — a browser tab on this machine, kept in step through postMessage/BroadcastChannel.
 */

export interface LiveDoc {
  /** rendered body HTML */
  html: string
  /** CSS for that body */
  css: string
  title: string
}

const BASE = '*{box-sizing:border-box;}html,body{margin:0;}#dvb-wait{color:#888;font:14px -apple-system,system-ui,sans-serif;padding:8px 0;}'

/** The shell written into the live tab once: it waits, then applies whatever the app sends. */
function tabHtml(channel: string, baseCss: string): string {
  return (
    '<!DOCTYPE html><html lang="en"><head><meta charset="UTF-8">' +
    '<meta name="viewport" content="width=device-width,initial-scale=1"><title>Live preview</title>' +
    '<style id="dvb-base">' + BASE + baseCss + '</style><style id="dvb-theme"></style></head>' +
    '<body><div id="dvb-root"><div id="dvb-wait">Waiting for devbox… keep this tab open and edit in the app.</div></div>' +
    '<' + 'script>(function(){' +
    'function apply(d){if(!d||d.__devbox!=="update")return;' +
    'if(d.css!=null){document.getElementById("dvb-theme").textContent=d.css;}' +
    'if(d.html!=null){document.getElementById("dvb-root").innerHTML=d.html;}' +
    'if(d.title){document.title=d.title;}}' +
    'window.addEventListener("message",function(e){apply(e.data);});' +
    'try{var bc=new BroadcastChannel(' + JSON.stringify(channel) + ');bc.onmessage=function(e){apply(e.data);};}catch(_){}' +
    'function ready(){try{if(window.opener&&!window.opener.closed)window.opener.postMessage({__devbox:"ready"},"*");}catch(_){}}' +
    'ready();window.addEventListener("load",ready);setTimeout(ready,120);' +
    '})();<' + '/script></body></html>'
  )
}

/**
 * Opens and feeds a live tab. `get` is called for every push, so the tab always shows what the
 * tool renders now. `push()` says whether a tab was there to receive it.
 */
export function liveTab(channel: string, get: () => LiveDoc, opts: { baseCss?: string; onClose?: () => void } = {}) {
  let win: Window | null = null
  let poll: ReturnType<typeof setInterval> | null = null
  const bc = 'BroadcastChannel' in globalThis ? new BroadcastChannel(channel) : null
  const isOpen = () => !!win && !win.closed

  function push(): boolean {
    if (!isOpen()) return false
    const d = get()
    const p = { __devbox: 'update', html: d.html, css: d.css, title: d.title }
    try { win!.postMessage(p, '*') } catch {}
    if (bc) try { bc.postMessage(p) } catch {}
    return true
  }

  function open(): boolean {
    if (isOpen()) {
      win!.focus()
      push()
      return true
    }
    const w = window.open('', channel)
    if (!w) return false
    win = w
    w.document.open()
    w.document.write(tabHtml(channel, opts.baseCss ?? ''))
    w.document.close()
    poll ??= setInterval(() => {
      if (isOpen()) return
      clearInterval(poll!)
      poll = null
      win = null
      opts.onClose?.()
    }, 800)
    setTimeout(push, 80)
    setTimeout(push, 350)
    return true
  }

  // the tab announces itself → (re)send straight away
  if (typeof window !== 'undefined') window.addEventListener('message', (e) => e.data?.__devbox === 'ready' && push())

  return { open, push, isOpen }
}

