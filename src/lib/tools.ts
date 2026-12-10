import type { Component } from 'svelte'
import { ArrowLeftRight, Binary, BookOpen, Braces, CalendarClock, CaseSensitive, Clock, CodeXml, Database, FileText, GitCompare, Hash as HashIcon, KeyRound, Link, LockKeyhole, QrCode, Regex as RegexIcon, ScrollText, Send, Shapes, Sheet, Table2, Workflow } from '@lucide/svelte'
import Markdown from '../tools/Markdown.svelte'
import Diff from '../tools/Diff.svelte'
import Logs from '../tools/Logs.svelte'
import Json from '../tools/Json.svelte'
import Columns from '../tools/Columns.svelte'
import Time from '../tools/Time.svelte'
import Codec from '../tools/Codec.svelte'
import Jwt from '../tools/Jwt.svelte'
import Html from '../tools/Html.svelte'
import Viewer from '../tools/Viewer.svelte'
import Mermaid from '../tools/Mermaid.svelte'
import Convert from '../tools/Convert.svelte'
import Sql from '../tools/Sql.svelte'
import Schema from '../tools/Schema.svelte'
import Qr from '../tools/Qr.svelte'
import Regex from '../tools/Regex.svelte'
import Hash from '../tools/Hash.svelte'
import Url from '../tools/Url.svelte'
import Cron from '../tools/Cron.svelte'
import Text from '../tools/Text.svelte'
import Xlsx from '../tools/Xlsx.svelte'
import Api from '../tools/Api.svelte'
import Keys from '../tools/Keys.svelte'

/** A tool is a self-contained Svelte component plus registry metadata.
 *  Adding a tool = import it and add one entry here. Nothing else changes:
 *  the sidebar, grouping, routing and lazy-mount are all automatic. */
export interface Tool {
  id: string
  name: string
  icon: Component<any>
  group: string
  desc: string
  component?: Component
  /** greyed-out placeholder: shown in the sidebar, not selectable */
  soon?: boolean
}

export const tools: Tool[] = [
  { id: 'logs', name: 'Log Viewer', icon: ScrollText, group: 'Debug', desc: 'inspect, filter & export JSON logs', component: Logs },
  { id: 'json', name: 'JSON', icon: Braces, group: 'Debug', desc: 'format, minify, validate & query JSON', component: Json },
  { id: 'jwt', name: 'JWT Decoder', icon: KeyRound, group: 'Debug', desc: 'decode header, payload & expiry (no verification)', component: Jwt },
  { id: 'api', name: 'API client', icon: Send, group: 'Debug', desc: 'send requests · cURL import/export · env vars · chained workflows', component: Api },
  { id: 'time', name: 'Time', icon: Clock, group: 'Debug', desc: 'epoch ↔ date across time zones', component: Time },
  { id: 'columns', name: 'Columns', icon: Table2, group: 'Data', desc: 'CSV / TSV / aligned text → sortable table & exports', component: Columns },
  { id: 'diff', name: 'Diff Viewer', icon: GitCompare, group: 'Data', desc: 'compare two texts · line & word diff', component: Diff },
  { id: 'markdown', name: 'Markdown', icon: FileText, group: 'Data', desc: 'render Markdown → HTML page', component: Markdown },
  { id: 'viewer', name: 'MD Viewer', icon: BookOpen, group: 'Data', desc: 'open a .md file · themes · open as its own page', component: Viewer },
  { id: 'codec', name: 'Base64 / Hex', icon: Binary, group: 'Convert', desc: 'encode & decode text, base64, base64url and hex', component: Codec },
  { id: 'url', name: 'URL', icon: Link, group: 'Convert', desc: 'parse URLs, edit query params, percent-encode', component: Url },
  { id: 'convert', name: 'YAML · JSON · TOML', icon: ArrowLeftRight, group: 'Convert', desc: 'convert between JSON, YAML and TOML', component: Convert },
  { id: 'text', name: 'Text', icon: CaseSensitive, group: 'Convert', desc: 'case conversion, sort/dedupe lines, counts', component: Text },
  { id: 'qr', name: 'QR', icon: QrCode, group: 'Convert', desc: 'generate QR codes · your IP:port for a phone · read them from images', component: Qr },
  { id: 'xlsx', name: 'CSV → XLSX', icon: Sheet, group: 'Convert', desc: 'CSV to an Excel file with a sheet preview · open .xlsx', component: Xlsx },
  { id: 'html', name: 'HTML', icon: CodeXml, group: 'Convert', desc: 'preview & save pages · convert HTML → Markdown', component: Html },
  { id: 'sql', name: 'SQL', icon: Database, group: 'Code', desc: 'format SQL for 15+ dialects', component: Sql },
  { id: 'schema', name: 'Schema', icon: Shapes, group: 'Code', desc: 'sample JSON → JSON Schema, TypeScript, SQL table', component: Schema },
  { id: 'regex', name: 'Regex', icon: RegexIcon, group: 'Code', desc: 'test patterns, see groups, preview replace', component: Regex },
  { id: 'cron', name: 'Cron', icon: CalendarClock, group: 'Code', desc: 'explain a cron expression · next run times', component: Cron },
  { id: 'mermaid', name: 'Mermaid', icon: Workflow, group: 'Code', desc: 'live diagram editor · export SVG / PNG', component: Mermaid },
  { id: 'hash', name: 'Hash / UUID', icon: HashIcon, group: 'Security', desc: 'SHA & HMAC · UUID v4/v7 · random strings', component: Hash },
  { id: 'keys', name: 'Keys', icon: LockKeyhole, group: 'Security', desc: 'inspect & convert RSA / EC / Ed25519 keys · extract the public key · check a pair · RSA encrypt / decrypt · generate', component: Keys },
]
