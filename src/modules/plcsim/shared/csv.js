/**
 * Fichiers CSV des modifications groupées : export « Nom;Type;Valeur » des variables choisies,
 * import de couples variable / valeur (séparateur ; , ou tabulation détecté, en-tête facultatif).
 */

const DELIMITERS = [';', ',', '\t']
const NAME_HEADERS = /^(name|nom|tag|variable|symbol|symbole)$/i
const VALUE_HEADERS = /^(value|valeur|val)$/i

/** Séparateur le plus fréquent (hors guillemets) de la première ligne non vide. */
export function detectDelimiter(text) {
  const line = String(text ?? '')
    .split(/\r?\n/)
    .find((l) => l.trim())
  if (!line) return ';'
  const counts = Object.fromEntries(DELIMITERS.map((d) => [d, 0]))
  let quoted = false
  for (const ch of line) {
    if (ch === '"') quoted = !quoted
    else if (!quoted && ch in counts) counts[ch]++
  }
  return DELIMITERS.reduce((best, d) => (counts[d] > counts[best] ? d : best), ';')
}

/**
 * Lignes du fichier avec leur numéro dans le fichier : [{ line, cells }], guillemets RFC 4180
 * compris (une cellule entre guillemets peut contenir des retours à la ligne). Lignes vides omises.
 */
export function parseCsvRows(text, delimiter = detectDelimiter(text)) {
  const source = String(text ?? '').replace(/^\uFEFF/, '')
  const rows = []
  let row = []
  let cell = ''
  let quoted = false
  let line = 1
  let start = 1
  const end = () => {
    row.push(cell)
    if (row.some((c) => c.trim() !== '')) rows.push({ line: start, cells: row })
    row = []
    cell = ''
  }
  for (let i = 0; i < source.length; i++) {
    const ch = source[i]
    if (ch === '\n' || (ch === '\r' && source[i + 1] !== '\n')) line++
    if (quoted) {
      if (ch === '"' && source[i + 1] === '"') {
        cell += '"'
        i++
      } else if (ch === '"') quoted = false
      else cell += ch
    } else if (ch === '"' && cell === '') quoted = true
    else if (ch === delimiter) {
      row.push(cell)
      cell = ''
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && source[i + 1] === '\n') {
        i++
        line++
      }
      end()
      start = line
    } else cell += ch
  }
  if (cell !== '' || row.length) end()
  return rows
}

/** Lignes du fichier (tableaux de cellules), lignes vides omises. */
export const parseCsv = (text, delimiter) => parseCsvRows(text, delimiter).map((r) => r.cells)

const quote = (value, delimiter) => {
  const text = value === null || value === undefined ? '' : String(value)
  return /["\r\n]/.test(text) || text.includes(delimiter) ? `"${text.replace(/"/g, '""')}"` : text
}

/** Texte CSV (lignes CRLF). */
export function formatCsv(rows, delimiter = ';') {
  return rows.map((r) => r.map((c) => quote(c, delimiter)).join(delimiter)).join('\r\n') + '\r\n'
}

/** Export des variables : en-tête puis une ligne par variable (valeur lue, vide si inconnue). */
export function tagsCsv(tags, values = {}) {
  return formatCsv([
    ['Name', 'DataType', 'Value'],
    ...tags.map((tag) => {
      const v = values[tag.name]
      return [tag.name, tag.dataType, v && !v.error && v.value !== null && v.value !== undefined ? v.value : '']
    })
  ])
}

/**
 * Couples variable / valeur d'un fichier : { rows: [{ line, name, value }], errors: [{ line, message }] }.
 * Avec un en-tête (Name / Nom…, Value / Valeur…), ses colonnes sont utilisées ; sinon la première
 * colonne est le nom et la dernière la valeur.
 */
export function csvAssignments(text) {
  const table = parseCsvRows(text)
  const rows = []
  const errors = []
  if (!table.length) return { rows, errors }
  const header = table[0].cells.map((c) => c.trim())
  const nameCol = header.findIndex((c) => NAME_HEADERS.test(c))
  const valueCol = header.findIndex((c) => VALUE_HEADERS.test(c))
  const hasHeader = nameCol >= 0 || valueCol >= 0
  for (const { line, cells } of table.slice(hasHeader ? 1 : 0)) {
    const nCol = nameCol >= 0 ? nameCol : 0
    const vCol = valueCol >= 0 ? valueCol : cells.length - 1
    const name = (cells[nCol] ?? '').trim()
    if (!name) continue
    if (vCol === nCol || vCol >= cells.length) errors.push({ line, name, message: 'missingValue' })
    else rows.push({ line, name, value: cells[vCol].trim() })
  }
  return { rows, errors }
}
