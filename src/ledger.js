import { dateKey, digitsAloud, money, parse } from './language.js'

import { dated, message as m, named, translate } from './i18n.js'
const opposite = (role) => role === 'didi' ? 'madam' : 'didi'
const id = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`
export const greeting = m('greet')
export const datePrompt = m('dateQ')
export const unknown = m('unknown')
const person = (state, role) => role === 'madam' ? m('madam') : m('owner', { name: named(state.terms.name) })
const waiting = (state, role) => m('waitRole', { who: person(state, role) })
const entryText = (entry) => m('entry', { date: dated(entry.date, 'long'), what: entry.type === 'advance'
  ? m('sumAdvance', { amount: money(entry.amount) }) : m(entry.type) })
const termsText = (terms) => m('terms', { name: m('owner', { name: named(terms.name) }), pay: money(terms.pay), off: terms.allowed })
const printable = (result) => ({ ...result, message: result.reply, reply: translate('roman', result.reply) })

export function emptyLedger() {
  return { terms: { workerId: id(), name: '', pay: 0, allowed: 0, status: 'unset' }, proposedTerms: null, entries: [], closing: null }
}

export function seed(today = new Date()) {
  const sampleDate = (day, index) => {
    const date = new Date(today)
    date.setDate(Math.min(day, today.getDate() - (index === 2 ? 1 : 0)))
    return dateKey(date)
  }
  const workerId = 'sunita'
  const examples = [
    [24, 'absence', null, 'Aaj nahi aayi'],
    [19, 'advance', 500, 'Paanch sau advance diya'],
    [12, 'absence', null, 'Aaj chhutti li'],
  ]
  return {
    terms: { workerId, name: 'Sunita', pay: 4000, allowed: 2, status: 'confirmed' },
    proposedTerms: null,
    entries: examples.map(([day, type, amount, transcript], index) => ({
      id: `example-${index}`, workerId, date: sampleDate(day, index),
      type, amount, status: 'confirmed', transcript, audioBlob: null, by: index === 1 ? 'madam' : 'didi',
    })),
    closing: null,
  }
}

export function settlement(state, month = dateKey().slice(0, 7)) {
  const rows = state.entries.filter((row) => row.workerId === state.terms.workerId && row.date.startsWith(month))
  const valid = rows.filter((row) => row.status === 'confirmed')
  const leaves = new Set(valid.filter((row) => row.type === 'absence').map((row) => row.date)).size
  const advances = valid.filter((row) => row.type === 'advance').reduce((sum, row) => sum + row.amount, 0)
  const deduction = Math.max(0, leaves - state.terms.allowed) * state.terms.pay / 30
  const due = Math.round((state.terms.pay - deduction - advances) * 100) / 100
  const unresolved = rows.some((row) => ['pending', 'disputed'].includes(row.status)) || Boolean(state.proposedTerms)
  return { leaves, advances, deduction, due, worked: Math.max(0, 30 - leaves), unresolved }
}

export function nextPrompt(state, role, today = new Date()) { return printable(promptFor(state, role, today)) }

function promptFor(state, role, today = new Date()) {
  if (role === 'didi' && state.proposedTerms?.status === 'pending') {
    return { reply: m('reviewTerms', { text: termsText(state.proposedTerms) }), context: { kind: 'termsReview' } }
  }
  const resolution = state.entries.find((row) => row.status === 'disputed' && row.resolution && row.resolution.by !== role)
  if (resolution) return { reply: m('resolutionReview', { entry: entryText(resolution), choice: m(resolution.resolution.choice) }), context: { kind: 'resolutionReview', id: resolution.id } }
  const entry = state.entries.find((row) => row.status === 'pending' && row.by !== role)
  if (entry) return {
    reply: m('reviewEntry', { who: person(state, entry.by), text: entryText(entry) }),
    context: { kind: 'entryReview', id: entry.id },
  }
  if (state.closing?.month === dateKey(today).slice(0, 7) && !state.closing.approved[role] && !settlement(state, state.closing.month).unresolved) {
    return monthPrompt(state, role, state.closing.month)
  }
  return { reply: state.terms.status === 'unset' ? m('setupHint') : greeting, context: null }
}

function monthPrompt(state, role, month) {
  const summary = settlement(state, month)
  if (state.terms.status === 'unset') return { reply: m('setupRequired'), context: null }
  const approved = state.closing?.month === month && state.closing.approved[role]
  const next = summary.unresolved ? 'pendingFirst' : approved ? 'already' : 'agreeQ'
  const reply = m('sum', {
    name: person(state, 'didi'), work: summary.worked, off: summary.leaves, adv: money(summary.advances),
    total: m(summary.due >= 0 ? 'owe' : 'over', { amount: money(Math.abs(summary.due)) }), next: m(next),
  })
  return { reply, context: next === 'agreeQ' ? { kind: 'month', month } : null }
}

function detail(action, raw, audioBlob) {
  return {
    ...action, transcript: raw, audioBlob, at: new Date().toISOString(),
  }
}

export function handle(state, role, context, input, today = new Date()) {
  return printable(transition(state, role, context, input, today))
}

function transition(state, role, context, input, today) {
  const { raw, confidence = 1, audioBlob = null, source = 'voice' } = input
  const action = input.action ?? parse(raw, {
    name: state.terms.name || 'Sunita', today,
    expecting: { disputeDate: 'date', resolveDate: 'date', amount: 'amount', setupName: 'setup' }[context?.kind],
  })
  const respond = (reply, next = context, updates = {}) => ({ state, reply, context: next, ...updates })
  const record = (reply, changes, next = null, extras = {}) => respond(reply, next, { state: { ...state, ...changes }, ...extras })
  const confirm = (proposal, reply, kind = 'proposal') => respond(reply, { kind, proposal: detail(proposal, raw, audioBlob) })
  const evidence = { transcript: raw, audioBlob, at: new Date().toISOString(), source }

  if (confidence >= 0.5 && confidence < 0.75) {
    return respond(m('repeat', { raw }), { kind: 'heard', prior: context, input: { ...input, action, confidence: 1 } })
  }
  if (action.type === 'yes' && context?.kind === 'heard') {
    return transition(state, role, context.prior, { ...context.input, source: context.input.source ?? source }, today)
  }
  if (action.type === 'no' && context?.kind === 'heard') {
    return respond(m('retry'), context.prior)
  }

  if (action.type === 'role') {
    return { state, role: action.role, ...promptFor(state, action.role, today) }
  }
  if (action.type === 'ledger') return respond(m('opened'), context, { ledger: true })
  if (action.type === 'closeLedger') return respond(m('closed'), context, { ledger: false })
  if (action.type === 'play') {
    const entry = context?.id ? state.entries.find((row) => row.id === context.id)
      : state.entries.find((row) => row.status === 'disputed')
    return entry ? respond(m('audioHere'), context, { play: entry }) : respond(m('noDispute'))
  }

  if (action.type === 'setup') {
    if (role !== 'madam') return respond(m('setupRole'))
    if (!Number.isSafeInteger(action.pay) || action.pay <= 0 || !Number.isInteger(action.allowed) || action.allowed < 0 || action.allowed > 30 || !action.name?.trim()) return respond(m('setupInvalid'))
    const terms = { ...action, name: context?.kind === 'setupName' && context.name ? context.name : action.name }
    return confirm(terms, m('check', { text: termsText(terms) }))
  }
  if (action.type === 'startSetup' && role === 'madam') {
    return respond(m('setupStart'), { kind: 'setupName' })
  }
  if (action.type === 'setupName' && role === 'madam') {
    return respond(m('setupRest'), { kind: 'setupName', name: action.name })
  }
  if (action.type === 'month') {
    return { state, ...monthPrompt(state, role, dateKey(today).slice(0, 7)), showMonth: true }
  }

  const disputed = state.entries.filter((row) => row.status === 'disputed')
  if (action.type === 'resolve') {
    const chosen = disputed.find((row) => row.id === action.id) ?? (disputed.length === 1 ? disputed[0] : null)
    if (chosen) return respond(m('resolutionQ', { entry: entryText(chosen) }), { kind: 'resolveChoice', id: chosen.id })
    if (!disputed.length) return respond(m('noDispute'), null)
    return respond(m('resolveWhich'), { kind: 'resolveDate' }, { ledger: true })
  }
  if (context?.kind === 'resolveChoice' && ['keep', 'void'].includes(action.type)) {
    const entries = state.entries.map((row) => row.id === context.id && row.status === 'disputed'
      ? { ...row, resolution: { choice: action.type, by: role, evidence } } : row)
    return record(waiting(state, opposite(role)), { entries, closing: null })
  }
  if (context?.kind === 'resolutionReview' && ['yes', 'no'].includes(action.type)) {
    const entry = disputed.find((row) => row.id === context.id && row.resolution && row.resolution.by !== role)
    if (!entry) return respond(m('retry'), null)
    const accepted = action.type === 'yes'
    const entries = state.entries.map((row) => row.id === entry.id ? {
      ...row, status: accepted ? (entry.resolution.choice === 'keep' ? 'confirmed' : 'voided') : 'disputed',
      resolutionHistory: [...(row.resolutionHistory ?? []), { ...entry.resolution, accepted, review: evidence }],
      resolution: null,
    } : row)
    return record(m(accepted ? 'resolutionDone' : 'stillDisputed'), { entries, closing: null })
  }
  if (action.type === 'date') {
    if (!action.date) return respond(m('badDate'))
    const resolving = context?.kind === 'resolveDate'
    const options = (resolving ? disputed : state.entries).filter((row) => row.date === action.date && row.workerId === state.terms.workerId && row.status !== 'voided')
    if (!options.length) return respond(m('missingDate', { date: dated(action.date) }))
    if (options.length > 1) {
      return respond(m('pickEntry', { date: dated(action.date), count: options.length, options: options.map((row, i) => m('choice', { n: i + 1, text: entryText(row) })) }),
        { kind: 'chooseEntry', options: options.map((row) => row.id), resolving })
    }
    return resolving ? respond(m('resolutionQ', { entry: entryText(options[0]) }), { kind: 'resolveChoice', id: options[0].id }) : dispute(options[0])
  }

  if (context?.kind === 'chooseEntry' && !['no', 'date'].includes(action.type)) {
    const index = input.action?.index ?? parse(raw, { expecting: 'date', today }).date?.slice(-2)
    const entry = state.entries.find((row) => row.id === context.options[Number(index) - 1])
    if (!entry) return respond(m('pickNumber'))
    return context.resolving ? respond(m('resolutionQ', { entry: entryText(entry) }), { kind: 'resolveChoice', id: entry.id }) : dispute(entry)
  }

  if (action.type === 'startDispute') return respond(datePrompt, { kind: 'disputeDate' }, { ledger: true })
  if (action.type === 'no') {
    if (context?.kind === 'entryReview') {
      const entry = state.entries.find((row) => row.id === context.id && row.by !== role)
      if (entry) return dispute(entry)
    }
    if (context?.kind === 'termsReview' && role === 'didi') {
      return record(m('rejectedTerms'), {
        proposedTerms: { ...state.proposedTerms, status: 'disputed', review: evidence }, closing: null,
      })
    }
    if (['proposal', 'largeAdvance'].includes(context?.kind)) return respond(m('retry'), null)
    return respond(datePrompt, { kind: 'disputeDate' }, { ledger: true })
  }

  if (action.type === 'yes') {
    if (['proposal', 'largeAdvance'].includes(context?.kind)) {
      const proposal = context.proposal
      if (context.kind === 'largeAdvance' &&
        (source === 'tap' || !/^(haan|han|haa|ha|हाँ|हां|हा)([\s,!.।]|$)/iu.test(raw.trim()))) {
        return respond(m('speakYes'))
      }
      if (proposal.type === 'setup' && role === 'madam') {
        const name = context.name ?? proposal.name
        return record(m('waitRole', { who: m('owner', { name: named(name) }) }), {
          proposedTerms: { ...proposal, name, workerId: state.terms.workerId, status: 'pending', submitted: evidence },
          closing: null,
        })
      }
      return addEntry(proposal, evidence)
    }
    if (context?.kind === 'termsReview' && role === 'didi' && state.proposedTerms?.status === 'pending') {
      return record(m('termsOk'), {
        terms: { ...state.proposedTerms, status: 'confirmed', review: evidence }, proposedTerms: null, closing: null,
      })
    }
    if (context?.kind === 'entryReview') {
      const entry = state.entries.find((row) => row.id === context.id && row.by !== role && row.status === 'pending')
      if (entry) return record(m('entryOk'), {
        entries: state.entries.map((row) => row.id === entry.id ? { ...row, status: 'confirmed', review: evidence } : row),
        closing: null,
      })
    }
    if (context?.kind === 'month') {
      const month = context.month
      const summary = settlement(state, month)
      if (summary.unresolved) return { state, ...monthPrompt(state, role, month) }
      const previous = state.closing?.month === month ? state.closing.approved : {}
      const approved = { ...previous, [role]: evidence }
      const ready = Boolean(approved.didi && approved.madam)
      const reply = ready
        ? m('bothOk') : waiting(state, opposite(role))
      return record(reply, { closing: { month, approved, due: summary.due } }, null, { showMonth: true })
    }
    return respond(m('whichYes'))
  }

  if (action.type === 'advance') {
    if (!Number.isSafeInteger(action.amount) || action.amount <= 0) {
      return respond(m('askAmount'), { kind: 'amount', date: action.date })
    }
    const proposal = { ...action, date: context?.kind === 'amount' ? context.date ?? action.date : action.date }
    if (!proposal.date) return respond(m('badDate'))
    const high = action.amount >= 2000
    const next = high ? [digitsAloud(action.amount) + '.', m('speakYes')] : m('agreeQ')
    return confirm(proposal, m('advanceCheck', { intro: action.ambiguous ? [m('ambiguous'), ''] : '', amount: money(action.amount), next }), high ? 'largeAdvance' : 'proposal')
  }
  if (['absence', 'present', 'extra'].includes(action.type)) {
    if (!action.date) return respond(m('badDate'))
    return addEntry(detail(action, raw, audioBlob))
  }
  return respond(unknown, context, { highlight: true })

  function addEntry(proposal, submitted) {
    const sameDay = state.entries.find((row) => row.date === proposal.date &&
      ['absence', 'present'].includes(row.type) && ['absence', 'present'].includes(proposal.type) &&
      row.status !== 'voided')
    if (sameDay) {
      const reply = sameDay.type === proposal.type ? m('duplicate') : m('conflict')
      return respond(reply, { kind: 'disputeDate', id: sameDay.id })
    }
    const entry = {
      id: id(), workerId: state.terms.workerId, date: proposal.date, type: proposal.type,
      amount: proposal.amount ?? null, status: 'pending', transcript: proposal.transcript,
      audioBlob: proposal.audioBlob ?? null, at: proposal.at, by: role, submitted,
    }
    return record(m('added', { entry: entryText(entry), wait: waiting(state, opposite(role)) }), {
      entries: [entry, ...state.entries], closing: null,
    })
  }

  function dispute(entry) {
    const disputed = { ...entry, status: 'disputed', dispute: evidence, resolution: null }
    return record(m('flagged', { entry: entryText(entry) }), {
      entries: state.entries.map((row) => row.id === entry.id ? disputed : row), closing: null,
    }, { kind: 'disputed', id: entry.id }, { ledger: true, play: disputed })
  }
}
