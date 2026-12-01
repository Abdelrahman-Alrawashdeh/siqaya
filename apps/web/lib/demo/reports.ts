/** CSV, Excel and PDF telemetry reports built in the browser for the public demo. */

import {FIELDS, type Field} from './model'

export type Row = [string, ...(number | null)[]]
const HEADERS = ['Received at (UTC)', ...Object.values(FIELDS).map(item => item[1])]
const encoder = new TextEncoder()

export function csvReport(rows: Row[]) {
  const escape = (value: string | number | null) => {
    const text = value === null ? '' : String(value)
    return /[",\n]/.test(text) ? '"' + text.replace(/"/g, '""') + '"' : text
  }
  return '﻿' + [HEADERS, ...rows].map(row => row.map(escape).join(',')).join('\r\n') + '\r\n'
}

// ——— XLSX: a minimal, valid Office Open XML workbook in an uncompressed ZIP ———

const CRC_TABLE = (() => {
  const table = new Uint32Array(256)
  for (let n = 0; n < 256; n++) {
    let c = n
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1
    table[n] = c >>> 0
  }
  return table
})()
function crc32(bytes: Uint8Array) {
  let crc = 0xffffffff
  for (const byte of bytes) crc = CRC_TABLE[(crc ^ byte) & 0xff] ^ (crc >>> 8)
  return (crc ^ 0xffffffff) >>> 0
}

function zip(files: {name: string, data: string}[]) {
  const chunks: Uint8Array[] = []
  const central: Uint8Array[] = []
  let offset = 0
  for (const file of files) {
    const name = encoder.encode(file.name)
    const data = encoder.encode(file.data)
    const crc = crc32(data)
    const local = new DataView(new ArrayBuffer(30))
    local.setUint32(0, 0x04034b50, true); local.setUint16(4, 20, true); local.setUint16(8, 0, true)
    local.setUint32(14, crc, true); local.setUint32(18, data.length, true); local.setUint32(22, data.length, true)
    local.setUint16(26, name.length, true)
    chunks.push(new Uint8Array(local.buffer), name, data)
    const entry = new DataView(new ArrayBuffer(46))
    entry.setUint32(0, 0x02014b50, true); entry.setUint16(4, 20, true); entry.setUint16(6, 20, true)
    entry.setUint32(16, crc, true); entry.setUint32(20, data.length, true); entry.setUint32(24, data.length, true)
    entry.setUint16(28, name.length, true); entry.setUint32(42, offset, true)
    central.push(new Uint8Array(entry.buffer), name)
    offset += 30 + name.length + data.length
  }
  const size = central.reduce((sum, part) => sum + part.length, 0)
  const end = new DataView(new ArrayBuffer(22))
  end.setUint32(0, 0x06054b50, true); end.setUint16(8, files.length, true); end.setUint16(10, files.length, true)
  end.setUint32(12, size, true); end.setUint32(16, offset, true)
  return new Blob([...chunks, ...central, new Uint8Array(end.buffer)] as BlobPart[],
    {type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'})
}

const xml = (text: string) => text.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')
function column(index: number) {
  let name = ''
  for (let n = index + 1; n > 0; n = Math.floor((n - 1) / 26)) name = String.fromCharCode(65 + ((n - 1) % 26)) + name
  return name
}

export function excelReport(rows: Row[]) {
  const sheetRows = [HEADERS, ...rows].map((row, r) => '<row r="' + (r + 1) + '">' + row.map((value, c) => {
    const ref = column(c) + (r + 1)
    if (value === null) return ''
    if (typeof value === 'number') return '<c r="' + ref + '"><v>' + value + '</v></c>'
    return '<c r="' + ref + '" t="inlineStr"' + (r === 0 ? ' s="1"' : '') + '><is><t>' + xml(value) + '</t></is></c>'
  }).join('') + '</row>').join('')
  return zip([
    {name: '[Content_Types].xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>'},
    {name: '_rels/.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/></Relationships>'},
    {name: 'xl/workbook.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships"><sheets><sheet name="Telemetry" sheetId="1" r:id="rId1"/></sheets></workbook>'},
    {name: 'xl/_rels/workbook.xml.rels', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/></Relationships>'},
    {name: 'xl/styles.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="2"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>'},
    {name: 'xl/worksheets/sheet1.xml', data: '<?xml version="1.0" encoding="UTF-8" standalone="yes"?><worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols><col min="1" max="1" width="26" customWidth="1"/><col min="2" max="8" width="22" customWidth="1"/></cols><sheetData>' + sheetRows + '</sheetData></worksheet>'},
  ])
}

// ——— PDF: one page summary with valid counts, minimums, averages and maximums ———

export function pdfReport(rows: Row[], device: string, range: string) {
  const fields = Object.keys(FIELDS) as Field[]
  const lines: {x: number, y: number, size: number, bold?: boolean, text: string}[] = [
    {x: 50, y: 790, size: 20, bold: true, text: 'SIQAYA telemetry summary'},
    {x: 50, y: 766, size: 10, text: 'Device: ' + device + '    Readings: ' + rows.length + '    ' + range},
    {x: 50, y: 752, size: 9, text: 'Demo data generated in the browser. Values are synthetic.'},
    {x: 50, y: 716, size: 10, bold: true, text: 'Measurement'},
    {x: 250, y: 716, size: 10, bold: true, text: 'Valid'},
    {x: 320, y: 716, size: 10, bold: true, text: 'Minimum'},
    {x: 400, y: 716, size: 10, bold: true, text: 'Average'},
    {x: 480, y: 716, size: 10, bold: true, text: 'Maximum'},
  ]
  fields.forEach((field, index) => {
    const values = rows.map(row => row[index + 1]).filter((value): value is number => typeof value === 'number')
    const y = 694 - index * 22
    const format = (value: number) => value.toFixed(field === 'light_intensity' ? 0 : 2)
    lines.push({x: 50, y, size: 10, text: FIELDS[field][1].replace('°', '')})
    lines.push({x: 250, y, size: 10, text: String(values.length)})
    if (values.length) {
      lines.push({x: 320, y, size: 10, text: format(Math.min(...values))})
      lines.push({x: 400, y, size: 10, text: format(values.reduce((a, b) => a + b, 0) / values.length)})
      lines.push({x: 480, y, size: 10, text: format(Math.max(...values))})
    } else {
      lines.push({x: 320, y, size: 10, text: 'No valid readings'})
    }
  })
  const pdfText = (text: string) => text.replace(/[^\x20-\x7e]/g, '').replace(/([()\\])/g, '\\$1')
  const stream = '0.11 0.43 0.29 rg 50 735 495 2 re f 0 0 0 rg\n' + lines.map(line =>
    'BT /' + (line.bold ? 'F2' : 'F1') + ' ' + line.size + ' Tf ' + line.x + ' ' + line.y + ' Td (' + pdfText(line.text) + ') Tj ET').join('\n')
  const objects = [
    '<< /Type /Catalog /Pages 2 0 R >>',
    '<< /Type /Pages /Kids [3 0 R] /Count 1 >>',
    '<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595 842] /Resources << /Font << /F1 4 0 R /F2 5 0 R >> >> /Contents 6 0 R >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica >>',
    '<< /Type /Font /Subtype /Type1 /BaseFont /Helvetica-Bold >>',
    '<< /Length ' + stream.length + ' >>\nstream\n' + stream + '\nendstream',
  ]
  let body = '%PDF-1.4\n'
  const offsets: number[] = []
  objects.forEach((object, index) => {offsets.push(body.length); body += (index + 1) + ' 0 obj\n' + object + '\nendobj\n'})
  const xref = body.length
  body += 'xref\n0 ' + (objects.length + 1) + '\n0000000000 65535 f \n' + offsets.map(o => String(o).padStart(10, '0') + ' 00000 n \n').join('')
  body += 'trailer\n<< /Size ' + (objects.length + 1) + ' /Root 1 0 R >>\nstartxref\n' + xref + '\n%%EOF\n'
  return new Blob([body], {type: 'application/pdf'})
}
