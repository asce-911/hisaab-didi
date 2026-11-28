import { emptyLedger, seed } from './ledger.js'

export const bookKeys = { live: 'hisaab-didi-v1', demo: 'hisaab-didi-demo-v2' }
export function preference(key, fallback) {
  try { return localStorage.getItem(key) || fallback } catch { return fallback }
}
export function remember(key, value) {
  try { localStorage.setItem(key, value) } catch { /* Preferences are optional. */ }
}

export function validLedger(value) {
  const t = value?.terms
  const validMoney = (n) => Number.isSafeInteger(n) && n >= 0
  const validTerms = (terms) => typeof terms?.name === 'string' && typeof terms.workerId === 'string' &&
    validMoney(terms.pay) && Number.isInteger(terms.allowed) && terms.allowed >= 0 && terms.allowed <= 30
  if (!validTerms(t) || !['confirmed', 'unset'].includes(t.status) || !Array.isArray(value.entries)) return false
  if (value.proposedTerms && (!validTerms(value.proposedTerms) || !['pending', 'disputed'].includes(value.proposedTerms.status))) return false
  if (value.closing && (!/^\d{4}-\d{2}$/.test(value.closing.month) || typeof value.closing.approved !== 'object' || !value.closing.approved || !Number.isFinite(value.closing.due))) return false
  const ids = new Set()
  return value.entries.every((row) => {
    if (!row || typeof row.id !== 'string' || ids.has(row.id)) return false
    ids.add(row.id)
    const date = new Date(row.date + 'T12:00:00Z')
    return Number.isFinite(+date) && date.toISOString().slice(0, 10) === row.date &&
      row.workerId === t.workerId && ['present', 'absence', 'extra', 'advance'].includes(row.type) &&
      ['confirmed', 'disputed', 'pending', 'voided'].includes(row.status) && ['madam', 'didi'].includes(row.by) &&
      (row.type !== 'advance' || validMoney(row.amount)) && typeof row.transcript === 'string' &&
      (!row.resolution || ['keep', 'void'].includes(row.resolution.choice))
  })
}

export function readBook(mode) {
  try {
    const raw = localStorage.getItem(bookKeys[mode])
    if (raw === null) return { raw, data: mode === 'demo' ? seed() : emptyLedger() }
    const data = JSON.parse(raw)
    if (validLedger(data)) return { raw, data }
  } catch { /* Retain unreadable data for recovery. */ }
  return { error: 'badData' }
}

export async function saveBook(mode, previous, data) {
  const key = bookKeys[mode]
  const save = () => {
    if (localStorage.getItem(key) !== previous) return { error: 'stale' }
    const raw = JSON.stringify(data)
    localStorage.setItem(key, raw)
    return { raw, data }
  }
  try {
    return navigator.locks ? await navigator.locks.request(key, save) : save()
  } catch { return { error: 'storage' } }
}
