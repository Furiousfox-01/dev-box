import { zipSync, unzipSync, strToU8, strFromU8 } from 'fflate'
import { widest } from './columns.ts'

export interface Cell {
  v: string
  n: boolean // numeric cell: right-aligned in the preview
}

const NS = 'xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"'
const MAX_ROWS = 1_048_576
const MAX_COLS = 16_384

// 0 or no leading zero, at most 15 digits (Excel's precision): "007" and phone-like ids stay text
const NUM = /^-?(0|[1-9]\d{0,14})(\.\d{1,14})?$/
const esc = (s: string) => s.replace(/[\x00-\x08\x0b\x0c\x0e-\x1f]/g, '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const unesc = (s: string) => s.replace(/&(lt|gt|quot|apos|amp|#\d+|#x[0-9a-f]+);/gi, (_, e: string) => ({ lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' })[e.toLowerCase()] ?? String.fromCodePoint(e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1)))

export function colName(i: number): string {
  let s = ''
  for (i++; i > 0; i = Math.floor((i - 1) / 26)) s = String.fromCharCode(65 + ((i - 1) % 26)) + s
  return s
}
const colIndex = (letters: string) => [...letters].reduce((n, c) => n * 26 + c.charCodeAt(0) - 64, 0) - 1

export const cleanSheetName = (s: string) => s.replace(/[\[\]:*?/\\]/g, ' ').trim().replace(/^'+|'+$/g, '').slice(0, 31) || 'Sheet1'

/** Build an .xlsx. Text that looks like a formula is stored as a string, so opening the file never runs anything. */
export function buildXlsx(rows: string[][], header: boolean, sheet = 'Sheet1'): Uint8Array {
  if (rows.length > MAX_ROWS) throw new Error(`Excel allows ${MAX_ROWS.toLocaleString()} rows; this has ${rows.length.toLocaleString()}`)
  const width = widest(rows)
  if (width > MAX_COLS) throw new Error(`Excel allows ${MAX_COLS.toLocaleString()} columns; this has ${width.toLocaleString()}`)

  const widths = Array.from({ length: width }, (_, c) => Math.min(60, Math.max(8, ...rows.slice(0, 1000).map((r) => Math.min(60, Math.max(...(r[c] ?? '').split('\n').map((l) => [...l].length), 0)) + 2))))
  const data = rows
    .map((r, ri) => {
      const cells = r
        .map((v, c) => {
          if (v === '') return ''
          const ref = colName(c) + (ri + 1)
          const s = header && ri === 0 ? ' s="1"' : ''
          return NUM.test(v) && !(header && ri === 0)
            ? `<c r="${ref}"${s}><v>${v}</v></c>`
            : `<c r="${ref}"${s} t="inlineStr"><is><t xml:space="preserve">${esc(v)}</t></is></c>`
        })
        .join('')
      return `<row r="${ri + 1}">${cells}</row>`
    })
    .join('')
  const pane = header && rows.length > 1 ? '<pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/>' : ''
  const filter = header && width && rows.length > 1 ? `<autoFilter ref="A1:${colName(width - 1)}${rows.length}"/>` : ''
  const cols = width ? `<cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols>` : ''
  const x = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n'
  return zipSync({
    '[Content_Types].xml': strToU8(`${x}<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`),
    '_rels/.rels': strToU8(`${x}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>`),
    'xl/workbook.xml': strToU8(`${x}<workbook ${NS} xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="${esc(cleanSheetName(sheet))}" sheetId="1" r:id="rId1"/></sheets></workbook>`),
    'xl/_rels/workbook.xml.rels': strToU8(`${x}<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>`),
    'xl/styles.xml': strToU8(`${x}<styleSheet ${NS}><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="3"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill><fill><patternFill patternType="solid"><fgColor rgb="FFE7EEF8"/></patternFill></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="2" borderId="0" xfId="0" applyFont="1" applyFill="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>`),
    'xl/worksheets/sheet1.xml': strToU8(`${x}<worksheet ${NS}><sheetViews><sheetView workbookViewId="0">${pane}</sheetView></sheetViews>${cols}<sheetData>${data}</sheetData>${filter}</worksheet>`),
  })
}

/** Read the first sheet of an .xlsx (ours or Excel's). Dates come back as Excel serial numbers. */
export function readXlsx(bytes: Uint8Array): { name: string; rows: Cell[][] } {
  let files: Record<string, Uint8Array>
  try {
    files = unzipSync(bytes)
  } catch {
    throw new Error('not a valid .xlsx file')
  }
  const text = (p: string) => (files[p] ? strFromU8(files[p]) : '')
  const book = text('xl/workbook.xml')
  if (!book) throw new Error('not a valid .xlsx file (no workbook)')
  const name = unesc(book.match(/<sheet\b[^>]*\bname="([^"]*)"/)?.[1] ?? 'Sheet1')
  const path = Object.keys(files).filter((f) => /^xl\/worksheets\/sheet\d+\.xml$/.test(f)).sort((a, b) => parseInt(a.replace(/\D/g, '')) - parseInt(b.replace(/\D/g, '')))[0]
  if (!path) throw new Error('no worksheet found')
  const joinT = (s: string) => [...s.matchAll(/<t\b[^>]*>([\s\S]*?)<\/t>/g)].map((m) => unesc(m[1])).join('')
  const shared = [...text('xl/sharedStrings.xml').matchAll(/<si\b[^>]*>([\s\S]*?)<\/si>/g)].map((m) => joinT(m[1]))

  const rows: Cell[][] = []
  for (const c of text(path).matchAll(/<c\b([^>]*?)(?:\/>|>([\s\S]*?)<\/c>)/g)) {
    const attrs = c[1]
    const ref = attrs.match(/\br="([A-Z]+)(\d+)"/)
    if (!ref) continue
    const type = attrs.match(/\bt="(\w+)"/)?.[1]
    const inner = c[2] ?? ''
    const raw = inner.match(/<v>([\s\S]*?)<\/v>/)?.[1] ?? ''
    let v: string
    if (type === 's') v = shared[+raw] ?? ''
    else if (type === 'inlineStr') v = joinT(inner)
    else if (type === 'b') v = raw === '1' ? 'TRUE' : 'FALSE'
    else v = unesc(raw)
    const r = +ref[2] - 1
    const col = colIndex(ref[1])
    while (rows.length <= r) rows.push([])
    rows[r][col] = { v, n: !type || type === 'n' }
  }
  for (const row of rows) for (let i = 0; i < row.length; i++) row[i] ??= { v: '', n: false } // holes from skipped empty cells
  return { name, rows }
}
