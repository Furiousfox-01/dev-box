/** Render themes for the Markdown tool — one palette drives the in-app
 *  preview, the live tab and the exported page, so they always match. */
export interface Palette {
  font: string
  mono: string
  bg: string
  fg: string
  heading: string
  muted: string
  border: string
  link: string
  codeBg: string
  codeFg: string
  preBg: string
  preFg: string
  quoteBar: string
  quoteBg: string
  quoteFg: string
  thBg: string
  thFg: string
  stripe: string
  strong: string
  /** syntax: keyword, string, number, comment, function/title, type, attribute/property */
  syn?: [string, string, string, string, string, string, string]
  dark?: boolean
}

const SANS = '"Inter Variable",-apple-system,BlinkMacSystemFont,"Segoe UI",Roboto,Helvetica,Arial,sans-serif'
const SERIF = 'Georgia,Cambria,"Times New Roman",serif'
const MONO = '"JetBrains Mono Variable","JetBrains Mono","Fira Code",ui-monospace,Consolas,monospace'

export const THEMES: Record<string, Palette> = {
  devbox: { font: SANS, mono: MONO, bg: '#0e1013', fg: '#e8ebf0', heading: '#ffffff', muted: '#8b94a3', border: '#252a31', link: '#8b95ff', codeBg: '#1d2127', codeFg: '#5eead4', preBg: '#16191e', preFg: '#e8ebf0', quoteBar: '#8b95ff', quoteBg: '#16191e', quoteFg: '#c3c9d3', thBg: '#16191e', thFg: '#c3c9d3', stripe: '#13161a', strong: '#ffffff', syn: ['#c792ea', '#86e1a3', '#fb923c', '#6b7485', '#8ea2ff', '#5eead4', '#fbbf24'], dark: true },
  devboxLight: { font: SANS, mono: MONO, bg: '#ffffff', fg: '#15181d', heading: '#0b0d10', muted: '#5d6573', border: '#e2e5ea', link: '#4c56d6', codeBg: '#f0f2f5', codeFg: '#0f766e', preBg: '#f6f7f9', preFg: '#15181d', quoteBar: '#4c56d6', quoteBg: '#f6f7f9', quoteFg: '#333944', thBg: '#f6f7f9', thFg: '#15181d', stripe: '#fafbfc', strong: '#0b0d10', syn: ['#8250df', '#0a7f3f', '#c2410c', '#6e7781', '#4c56d6', '#0f766e', '#953800'], dark: false },
  light: { font: SANS, mono: MONO, bg: '#ffffff', fg: '#1f2328', heading: '#1f2328', muted: '#656d76', border: '#d1d9e0', link: '#0969da', codeBg: '#eff1f3', codeFg: '#1f2328', preBg: '#f6f8fa', preFg: '#1f2328', quoteBar: '#d0d7de', quoteBg: '#f6f8fa', quoteFg: '#59636e', thBg: '#f6f8fa', thFg: '#1f2328', stripe: '#f6f8fa', strong: '#1f2328', syn: ['#8250df', '#0a7f3f', '#c2410c', '#6e7781', '#0550ae', '#0f766e', '#953800'], dark: false },
  github: { font: SANS, mono: MONO, bg: '#0d1117', fg: '#e6edf3', heading: '#e6edf3', muted: '#7d8590', border: '#30363d', link: '#2f81f7', codeBg: '#161b22', codeFg: '#e6edf3', preBg: '#161b22', preFg: '#e6edf3', quoteBar: '#3d444d', quoteBg: '#161b22', quoteFg: '#9198a1', thBg: '#161b22', thFg: '#e6edf3', stripe: '#161b22', strong: '#e6edf3', syn: ['#ff7b72', '#a5d6ff', '#79c0ff', '#8b949e', '#d2a8ff', '#ffa657', '#79c0ff'], dark: true },
  nord: { font: SANS, mono: MONO, bg: '#2e3440', fg: '#d8dee9', heading: '#eceff4', muted: '#7b88a1', border: '#434c5e', link: '#88c0d0', codeBg: '#3b4252', codeFg: '#8fbcbb', preBg: '#3b4252', preFg: '#d8dee9', quoteBar: '#81a1c1', quoteBg: '#3b4252', quoteFg: '#e5e9f0', thBg: '#3b4252', thFg: '#eceff4', stripe: '#3b4252', strong: '#eceff4', syn: ['#81a1c1', '#a3be8c', '#b48ead', '#616e88', '#88c0d0', '#8fbcbb', '#ebcb8b'], dark: true },
  dracula: { font: SANS, mono: MONO, bg: '#282a36', fg: '#f8f8f2', heading: '#bd93f9', muted: '#6272a4', border: '#44475a', link: '#8be9fd', codeBg: '#44475a', codeFg: '#50fa7b', preBg: '#21222c', preFg: '#f8f8f2', quoteBar: '#ff79c6', quoteBg: '#21222c', quoteFg: '#f8f8f2', thBg: '#21222c', thFg: '#bd93f9', stripe: '#2f3140', strong: '#ffb86c', syn: ['#ff79c6', '#f1fa8c', '#bd93f9', '#6272a4', '#50fa7b', '#8be9fd', '#ffb86c'], dark: true },
  solarized: { font: SANS, mono: MONO, bg: '#fdf6e3', fg: '#586e75', heading: '#073642', muted: '#93a1a1', border: '#eee8d5', link: '#268bd2', codeBg: '#eee8d5', codeFg: '#cb4b16', preBg: '#eee8d5', preFg: '#586e75', quoteBar: '#2aa198', quoteBg: '#f5eed9', quoteFg: '#657b83', thBg: '#eee8d5', thFg: '#073642', stripe: '#f5eed9', strong: '#073642', syn: ['#859900', '#2aa198', '#d33682', '#93a1a1', '#268bd2', '#b58900', '#cb4b16'], dark: false },
  sepia: { font: SERIF, mono: MONO, bg: '#f4ecd8', fg: '#433422', heading: '#2e2416', muted: '#8a7a5c', border: '#ddcfae', link: '#9a5b2f', codeBg: '#eadfc4', codeFg: '#7a4a1a', preBg: '#efe6cf', preFg: '#433422', quoteBar: '#b58a4a', quoteBg: '#efe6cf', quoteFg: '#5a4a30', thBg: '#eadfc4', thFg: '#2e2416', stripe: '#efe6cf', strong: '#2e2416', syn: ['#8b3a2b', '#5f7a2e', '#a0522d', '#9a8a6c', '#2f5d8a', '#7a5a1a', '#9a5b2f'], dark: false },
}

/** 'devbox' follows the app's light/dark switch; every other theme is fixed. */
export const resolveTheme = (name: string, app: 'dark' | 'light'): Palette =>
  name === 'devbox' && app === 'light' ? THEMES.devboxLight : (THEMES[name] ?? THEMES.devbox)

export const THEME_OPTIONS: { value: string; label: string }[] = [
  { value: 'devbox', label: 'Match devbox' },
  { value: 'light', label: 'Artifact Light' },
  { value: 'github', label: 'GitHub Dark' },
  { value: 'nord', label: 'Nord' },
  { value: 'sepia', label: 'Sepia' },
  { value: 'dracula', label: 'Dracula' },
  { value: 'solarized', label: 'Solarized Light' },
]

/** Build a stylesheet string scoping markdown styles to selector `s`. */
export function mdStyles(s: string, p: Palette): string {
  return (
    s + '{background:' + p.bg + ';color:' + p.fg + ';line-height:1.65;font-family:' + p.font + ';}' +
    s + '>*:first-child{margin-top:0;}' +
    s + ' h1,' + s + ' h2,' + s + ' h3,' + s + ' h4,' + s + ' h5,' + s + ' h6{color:' + p.heading + ';line-height:1.25;margin:1.4em 0 .6em;font-weight:600;}' +
    s + ' h1{font-size:1.9em;border-bottom:1px solid ' + p.border + ';padding-bottom:.3em;}' +
    s + ' h2{font-size:1.5em;border-bottom:1px solid ' + p.border + ';padding-bottom:.25em;}' +
    s + ' h3{font-size:1.25em;}' + s + ' h4{font-size:1.05em;}' + s + ' h5,' + s + ' h6{font-size:.95em;color:' + p.muted + ';}' +
    s + ' p{margin:.75em 0;}' +
    s + ' a{color:' + p.link + ';text-decoration:none;}' + s + ' a:hover{text-decoration:underline;}' +
    s + ' strong{color:' + p.strong + ';}' + s + ' del{color:' + p.muted + ';}' +
    s + ' code{font-family:' + p.mono + ';background:' + p.codeBg + ';padding:.15em .4em;border-radius:4px;font-size:.9em;color:' + p.codeFg + ';}' +
    s + ' pre.md-code{position:relative;background:' + p.preBg + ';border:1px solid ' + p.border + ';border-radius:10px;padding:16px 18px;overflow:auto;margin:1.2em 0;}' +
    s + ' pre.md-code[data-lang]{padding-top:38px;}' +
    s + ' pre.md-code code{background:none;padding:0;color:' + p.preFg + ';font-size:.86em;line-height:1.65;tab-size:2;}' +
    s + ' pre.md-code[data-lang]::before{content:attr(data-lang);position:absolute;top:0;left:0;right:0;height:28px;line-height:28px;padding:0 14px;font-family:' + p.mono + ';font-size:11px;color:' + p.muted + ';border-bottom:1px solid ' + p.border + ';background:' + p.codeBg + ';}' +
    syntax(s, p) +
    s + ' mark{background:' + (p.dark ? '#fbbf2438' : '#fde68a') + ';color:inherit;padding:.05em .25em;border-radius:3px;}' +
    s + ' li.md-task{list-style:none;margin-left:-1.4em;}' + s + ' li.md-task input{margin:0 .5em 0 0;vertical-align:-1px;accent-color:' + p.link + ';}' +
    callouts(s, p) +
    s + ' blockquote{margin:1em 0;padding:.6em 1.1em;border:1px solid ' + p.border + ';background:' + p.quoteBg + ';border-radius:8px;color:' + p.quoteFg + ';}' +
    s + ' blockquote>*:first-child{margin-top:0;}' + s + ' blockquote>*:last-child{margin-bottom:0;}' +
    s + ' ul,' + s + ' ol{margin:.75em 0;padding-left:1.6em;}' + s + ' li{margin:.3em 0;}' +
    s + ' hr{border:none;border-top:1px solid ' + p.border + ';margin:1.8em 0;}' +
    s + ' img{max-width:100%;border-radius:8px;}' +
    s + ' table{border-collapse:collapse;margin:1em 0;width:100%;font-size:.92em;}' +
    s + ' th,' + s + ' td{border:1px solid ' + p.border + ';padding:7px 12px;}' +
    s + ' th{background:' + p.thBg + ';color:' + p.thFg + ';font-weight:600;text-align:left;}' +
    s + ' tr:nth-child(even) td{background:' + p.stripe + ';}'
  )
}

function syntax(s: string, p: Palette): string {
  if (!p.syn) return ''
  const [kw, str, num, com, fn, type, attr] = p.syn
  const c = (sel: string, css: string) => sel.split(',').map((x) => s + ' .hljs-' + x.trim()).join(',') + '{' + css + '}'
  return (
    c('keyword,selector-tag,literal,name,doctag', 'color:' + kw) +
    c('string,regexp,addition,char\\.escape', 'color:' + str) +
    c('number,symbol,bullet', 'color:' + num) +
    c('comment,quote', 'color:' + com + ';font-style:italic') +
    c('title,section,selector-id,selector-class', 'color:' + fn) +
    c('type,built_in,title\\.class_', 'color:' + type) +
    c('attr,attribute,property,variable,template-variable,params', 'color:' + attr) +
    c('meta', 'color:' + com) +
    c('deletion', 'color:' + num) +
    c('emphasis', 'font-style:italic') +
    c('strong', 'font-weight:700')
  )
}

// GitHub-style callouts: tinted card, coloured title, colour per kind
function callouts(s: string, p: Palette): string {
  const k = p.dark
    ? { note: '#6cb6ff', tip: '#4ade80', important: '#b49cff', warning: '#fbbf24', caution: '#fb7185' }
    : { note: '#0969da', tip: '#1a7f37', important: '#8250df', warning: '#9a6700', caution: '#cf222e' }
  return (
    s + ' .md-callout{margin:1.1em 0;padding:.7em 1.1em;border-radius:8px;border:1px solid var(--k);background:color-mix(in srgb,var(--k) 9%,transparent);}' +
    s + ' .md-callout>*:last-child{margin-bottom:0;}' +
    s + ' .md-callout-title{margin:0 0 .35em;font-weight:650;color:var(--k);}' +
    Object.entries(k).map(([n, v]) => s + ' .md-' + n + '{--k:' + v + ';}').join('')
  )
}

/** A complete standalone HTML page (no scripts) for rendered Markdown, styled with palette `p`. */
export function standalonePage(bodyHtml: string, title: string, p: Palette): string {
  const base = '*{box-sizing:border-box;}html,body{margin:0;}body{max-width:820px;margin:0 auto;padding:32px 34px;min-height:100vh;}'
  return (
    '<!DOCTYPE html>\n<html lang="en"><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>' +
    title.replace(/[<>&]/g, '') + '</title>\n<style>\n' + base + '\n' + mdStyles('body', p) + '\n</style></head>\n<body>\n' + bodyHtml + '\n</body></html>'
  )
}
