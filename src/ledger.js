import { dateKey, dateLabel, digitsAloud, money, parse } from './language.js'

export const roleNames = { didi: 'Sunita', madam: 'Madam' }
const opposite = (role) => role === 'didi' ? 'madam' : 'didi'
const id = () => globalThis.crypto?.randomUUID?.() ?? `${Date.now()}-${Math.random()}`
export const entryNames = { absence: 'Chhutti', present: 'Kaam par aayi', extra: 'Extra kaam', advance: 'Advance' }
export const greeting = 'Namaste! Main Hisaab Didi hoon. Aaj ka kya likhein?'
export const datePrompt = 'Kaun si tareekh galat hai?'
export const unknown = 'Samajh nahi aaya. Aap bol sakte hain: aaj nahi aayi, advance diya, ya hisaab.'

export function seed(today = new Date()) {
  const month = dateKey(today).slice(0, 7)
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
      id: `example-${index}`, workerId, date: `${month}-${String(day).padStart(2, '0')}`,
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
  const unresolved = rows.some((row) => row.status !== 'confirmed') || Boolean(state.proposedTerms)
  return { leaves, advances, deduction, due, worked: Math.max(0, 30 - leaves), unresolved }
}

const dateText = (date) => dateLabel(date, { day: 'numeric', month: 'long' })
const termsText = (terms) => `${terms.name} didi, ${money(terms.pay)} rupaye mahina, ${terms.allowed} chhutti.`
const entryText = (entry) => `${dateText(entry.date)} ko ${entry.type === 'advance'
  ? `${money(entry.amount)} rupaye advance` : entryNames[entry.type].toLowerCase()}.`

export function nextPrompt(state, role) {
  if (role === 'didi' && state.proposedTerms?.status === 'pending') {
    return { reply: `Madam ne kaha. ${termsText(state.proposedTerms)} Aap maanti hain?`, context: { kind: 'termsReview' } }
  }
  const entry = state.entries.find((row) => row.status === 'pending' && row.by !== role)
  if (entry) return {
    reply: `${entry.by === 'didi' ? `${state.terms.name} didi` : 'Madam'} ne kaha, ${entryText(entry)} Sahi?`,
    context: { kind: 'entryReview', id: entry.id },
  }
  if (state.closing && !state.closing.approved[role] && !settlement(state, state.closing.month).unresolved) {
    return monthPrompt(state, role, state.closing.month)
  }
  return { reply: role === 'madam' ? 'Namaste Madam! Aaj ka kya likhein?' : greeting, context: null }
}

function monthPrompt(state, role, month) {
  const summary = settlement(state, month)
  const final = summary.due >= 0
    ? `Aapko ${money(summary.due)} rupaye milenge.`
    : `Advance mein ${money(-summary.due)} rupaye zyada diye gaye hain.`
  const text = `${state.terms.name} didi. ${summary.worked} din kaam, ${summary.leaves} chhutti, ${money(summary.advances)} advance. ${final}`
  if (summary.unresolved) return { reply: `${text} Pehle baaki entries ya tankhwa pakki kijiye.`, context: null }
  if (state.closing?.month === month && state.closing.approved[role]) {
    return { reply: `${text} Aapne manzoori de di hai.`, context: null }
  }
  return { reply: `${text} Sahi hai? Theek hai boliye.`, context: { kind: 'month', month } }
}

function detail(action, raw, audioBlob) {
  return {
    ...action, transcript: raw, audioBlob, at: new Date().toISOString(),
  }
}

export function handle(state, role, context, input, today = new Date()) {
  const { raw, confidence = 1, audioBlob = null, source = 'voice' } = input
  const action = input.action ?? parse(raw, {
    name: state.terms.name, today,
    expecting: { disputeDate: 'date', amount: 'amount', setupName: 'setup' }[context?.kind],
  })
  const respond = (reply, next = context, updates = {}) => ({ state, reply, context: next, ...updates })
  const record = (reply, changes, next = null, extras = {}) => respond(reply, next, { state: { ...state, ...changes }, ...extras })
  const confirm = (proposal, reply, kind = 'proposal') => respond(reply, { kind, proposal: detail(proposal, raw, audioBlob) })
  const evidence = { transcript: raw, audioBlob, at: new Date().toISOString(), source }

  if (confidence >= 0.5 && confidence < 0.75) {
    return respond(`Maine suna, “${raw}”. Sahi hai?`, { kind: 'heard', prior: context, input: { ...input, action, confidence: 1 } })
  }
  if (action.type === 'yes' && context?.kind === 'heard') {
    return handle(state, role, context.prior, { ...context.input, source: context.input.source ?? source }, today)
  }
  if (action.type === 'no' && context?.kind === 'heard') {
    return respond('Dobara boliye.', context.prior)
  }

  if (action.type === 'role') {
    return { state, role: action.role, ...nextPrompt(state, action.role) }
  }
  if (action.type === 'ledger') return respond('Aapka hisaab khul gaya.', context, { ledger: true })
  if (action.type === 'closeLedger') return respond('Hisaab band kar diya.', context, { ledger: false })
  if (action.type === 'play') {
    const entry = context?.id ? state.entries.find((row) => row.id === context.id)
      : state.entries.find((row) => row.status === 'disputed')
    return entry ? respond('Yeh rahi awaaz.', context, { play: entry }) : respond('Abhi koi disputed recording nahi hai.')
  }

  if (action.type === 'setup') {
    if (role !== 'madam') return respond('Tankhwa tay karne ke liye Madam ka role chuniye.')
    const terms = { ...action, name: context?.kind === 'setupName' && context.name ? context.name : action.name }
    return confirm(terms, `${termsText(terms)} Sahi hai?`)
  }
  if (action.type === 'startSetup' && role === 'madam') {
    return respond('Naam, mahine ki tankhwa aur chhutti boliye.', { kind: 'setupName' })
  }
  if (action.type === 'setupName' && role === 'madam') {
    return respond('Ab mahine ki tankhwa aur chhutti boliye.', { kind: 'setupName', name: action.name })
  }
  if (action.type === 'month') {
    return { state, ...monthPrompt(state, role, dateKey(today).slice(0, 7)), showMonth: true }
  }

  if (action.type === 'date') {
    if (!action.date) return respond('Tareekh samajh nahi aayi. Jaise, chaudah November boliye.')
    const options = state.entries.filter((row) => row.date === action.date && row.workerId === state.terms.workerId)
    if (!options.length) return respond(`${dateText(action.date)} ki entry nahi mili. Doosri tareekh boliye.`)
    if (options.length > 1) {
      return respond(`${dateText(action.date)} ki ${options.length} entries hain. Kaunsi galat hai? Number boliye.`,
        { kind: 'chooseEntry', options: options.map((row) => row.id) })
    }
    return dispute(options[0])
  }

  if (context?.kind === 'chooseEntry' && !['no', 'date'].includes(action.type)) {
    const index = input.action?.index ?? parse(raw, { expecting: 'date', today }).date?.slice(-2)
    const entry = state.entries.find((row) => row.id === context.options[Number(index) - 1])
    return entry ? dispute(entry) : respond('Entry ka number boliye.')
  }

  if (action.type === 'no') {
    if (context?.kind === 'entryReview') {
      const entry = state.entries.find((row) => row.id === context.id && row.by !== role)
      if (entry) return dispute(entry)
    }
    if (context?.kind === 'termsReview' && role === 'didi') {
      return record('Tankhwa ki baat pakki nahi hui. Madam se dobara bolne ko kahiye.', {
        proposedTerms: { ...state.proposedTerms, status: 'disputed', review: evidence }, closing: null,
      })
    }
    if (['proposal', 'largeAdvance'].includes(context?.kind)) return respond('Theek hai. Dobara boliye.', null)
    return record(datePrompt, { closing: null }, { kind: 'disputeDate' }, { ledger: true })
  }

  if (action.type === 'yes') {
    if (['proposal', 'largeAdvance'].includes(context?.kind)) {
      const proposal = context.proposal
      if (context.kind === 'largeAdvance' &&
        (source === 'tap' || !/^(haan|han|haa|ha|हाँ|हां|हा)([\s,!.।]|$)/iu.test(raw.trim()))) {
        return respond('Is advance ke liye mic par haan boliye.')
      }
      if (proposal.type === 'setup' && role === 'madam') {
        const name = context.name ?? proposal.name
        return record(`${name} didi ki manzoori baaki hai. Didi ka role chuniye.`, {
          proposedTerms: { ...proposal, name, workerId: state.terms.workerId, status: 'pending', submitted: evidence },
          closing: null,
        })
      }
      return addEntry(proposal, evidence)
    }
    if (context?.kind === 'termsReview' && role === 'didi' && state.proposedTerms?.status === 'pending') {
      return record('Tankhwa aur chhutti dono ki manzoori se pakki ho gayi.', {
        terms: { ...state.proposedTerms, status: 'confirmed', review: evidence }, proposedTerms: null, closing: null,
      })
    }
    if (context?.kind === 'entryReview') {
      const entry = state.entries.find((row) => row.id === context.id && row.by !== role && row.status === 'pending')
      if (entry) return record('Entry pakki ho gayi.', {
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
        ? 'Dono ne hisaab maan liya.' : `${opposite(role) === 'didi' ? state.terms.name + ' didi' : 'Madam'} ki manzoori baaki hai.`
      return record(reply, { closing: { month, approved, due: summary.due } }, null, { showMonth: true })
    }
    return respond('Kis baat par haan? Pehle entry ya hisaab boliye.')
  }

  if (action.type === 'advance') {
    if (!Number.isSafeInteger(action.amount) || action.amount <= 0) {
      return respond('Kitne rupaye advance? Rakam boliye ya button dabaiye.', { kind: 'amount', date: action.date })
    }
    const proposal = { ...action, date: context?.kind === 'amount' ? context.date ?? action.date : action.date }
    if (!proposal.date) return respond('Tareekh samajh nahi aayi. Advance aur tareekh dobara boliye.')
    const intro = action.ambiguous ? 'Maine pachaas sau suna. ' : ''
    const high = action.amount >= 2000
    const spoken = high ? ` ${digitsAloud(action.amount)}. Mic par haan boliye.` : ' Sahi hai?'
    return confirm(proposal, `${intro}${money(action.amount)} rupaye advance.${spoken}`, high ? 'largeAdvance' : 'proposal')
  }
  if (['absence', 'present', 'extra'].includes(action.type)) {
    if (!action.date) return respond('Tareekh samajh nahi aayi. Dobara boliye.')
    return addEntry(detail(action, raw, audioBlob))
  }
  return respond(unknown, context, { highlight: true })

  function addEntry(proposal, submitted) {
    const sameDay = state.entries.find((row) => row.date === proposal.date &&
      ['absence', 'present'].includes(row.type) && ['absence', 'present'].includes(proposal.type) &&
      row.status !== 'disputed')
    if (sameDay) {
      const reply = sameDay.type === proposal.type ? 'Is tareekh ki entry pehle se hai.' : 'Is tareekh ki entry alag hai. Galat ho toh nahi boliye.'
      return respond(reply, { kind: 'disputeDate', id: sameDay.id })
    }
    const entry = {
      id: id(), workerId: state.terms.workerId, date: proposal.date, type: proposal.type,
      amount: proposal.amount ?? null, status: 'pending', transcript: proposal.transcript,
      audioBlob: proposal.audioBlob ?? null, at: proposal.at, by: role, submitted,
    }
    const other = role === 'didi' ? 'Madam' : `${state.terms.name} didi`
    return record(`${entryText(entry)} Likh liya. ${other} ki manzoori baaki hai.`, {
      entries: [entry, ...state.entries], closing: null,
    })
  }

  function dispute(entry) {
    const disputed = { ...entry, status: 'disputed', dispute: evidence }
    return record(`${entryText(entry)} Galat mark kar diya.`, {
      entries: state.entries.map((row) => row.id === entry.id ? disputed : row), closing: null,
    }, { kind: 'disputed', id: entry.id }, { ledger: true, play: disputed })
  }
}
