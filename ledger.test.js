import test from 'node:test'
import assert from 'node:assert/strict'
import { numbers, parse, readDate } from './src/language.js'
import { handle, nextPrompt, seed, settlement } from './src/ledger.js'

const today = new Date(2026, 10, 28, 12)
const fresh = () => seed(today)
const voice = (state, role, context, raw, options = {}) =>
  handle(state, role, context, { raw, ...options }, today)

test('Hindi, English, Devanagari, fuzzy names and relative dates share the parser', () => {
  assert.deepEqual(numbers('पाँच सौ, four thousand'), [500, 4000])
  assert.deepEqual(parse('सुनीता दीदी, चार हज़ार महीना, दो छुट्टी'), {
    type: 'setup', name: 'Sunita', pay: 4000, allowed: 2,
  })
  assert.equal(parse('Sunta didi chaar hazaar mahina do chhutti').name, 'Sunita')
  assert.equal(parse('edvans five hundred diya', { today }).amount, 500)
  assert.equal(parse('pachaas sau peshgi li', { today }).ambiguous, true)
  assert.equal(parse('Sunita kal absent thi', { today }).date, '2026-11-27')
  assert.equal(readDate('Tuesday', today), '2026-11-24')
  assert.equal(readDate('परसों', today), '2026-11-26')
  assert.equal(readDate('31 November', today, true), null)
  assert.equal(readDate('बारह नवंबर', today, true), '2026-11-12')
})

test('terms remain pending until the worker approves', () => {
  const proposed = voice(fresh(), 'madam', null, 'Suneeta didi, five thousand mahina, do chhutti')
  const sent = voice(proposed.state, 'madam', proposed.context, 'Haan')
  assert.equal(sent.state.terms.pay, 4000)
  assert.equal(sent.state.proposedTerms.status, 'pending')
  const worker = nextPrompt(sent.state, 'didi')
  const accepted = voice(sent.state, 'didi', worker.context, 'हाँ')
  assert.equal(accepted.state.terms.pay, 5000)
  assert.equal(accepted.state.terms.status, 'confirmed')
})

test('repeat-back does not log before approval and only the other role confirms', () => {
  const uncertain = voice(fresh(), 'didi', null, 'Aaj nahi aayi', { confidence: 0.65 })
  assert.equal(uncertain.state.entries.length, 3)
  const sent = voice(uncertain.state, 'didi', uncertain.context, 'Haan')
  assert.equal(sent.state.entries[0].status, 'pending')
  assert.equal(nextPrompt(sent.state, 'didi').context, null)
  const received = nextPrompt(sent.state, 'madam')
  const approved = voice(sent.state, 'madam', received.context, 'Haan')
  assert.equal(approved.state.entries[0].status, 'confirmed')
  assert.equal(settlement(approved.state, '2026-11').due, 3366.67)
})

test('high-value advances require explicit spoken haan before becoming pending', () => {
  const initial = voice(fresh(), 'madam', null, 'Do hazaar advance diya', { audioBlob: 'data:audio/webm;base64,dGVzdA==' })
  assert.match(initial.reply, /दो, शून्य, शून्य, शून्य/)
  const tapped = voice(initial.state, 'madam', initial.context, 'Haan', { source: 'tap' })
  const generic = voice(initial.state, 'madam', initial.context, 'Theek hai')
  assert.equal(tapped.state.entries.length, 3)
  assert.equal(generic.state.entries.length, 3)
  const sent = voice(initial.state, 'madam', initial.context, 'Haan')
  assert.equal(sent.state.entries[0].amount, 2000)
  assert.ok(sent.state.entries[0].audioBlob)
  assert.equal(sent.state.entries[0].status, 'pending')
})

test('settlement needs both roles and a dated objection affects only the selected row', () => {
  const preview = voice(fresh(), 'didi', null, 'Is mahine ka hisaab')
  assert.match(preview.reply, /28 din kaam, 2 chhutti, 500 advance/)
  const first = voice(preview.state, 'didi', preview.context, 'Theek hai')
  assert.equal(first.state.closing.approved.madam, undefined)
  const second = voice(first.state, 'madam', nextPrompt(first.state, 'madam', today).context, 'Theek hai')
  assert.equal(second.state.closing.due, 3500)
  assert.ok(second.state.closing.approved.madam)
  const objection = voice(second.state, 'madam', null, 'Nahi ye galat hai')
  const result = voice(objection.state, 'madam', objection.context, '12 tareekh')
  assert.equal(result.state.entries.filter((entry) => entry.status === 'disputed').length, 1)
  assert.equal(result.play.date, '2026-11-12')
  assert.equal(result.state.closing, null)
})
test('amounts and dates are extracted independently and unsafe amounts request clarification', () => {
  for (const raw of ['12 नवंबर को 500 पेशगी दी', '500 पेशगी 12 नवंबर को दी', '12/11/2026 ko 500 advance diya']) {
    const entry = parse(raw, { today })
    assert.equal(entry.amount, 500)
    assert.equal(entry.date, '2026-11-12')
  }
  for (const raw of ['-500 advance', '500.50 advance', '500 ya 5000 peshgi']) assert.equal(parse(raw).amount, undefined)
  assert.equal(parse('पैंतीस सौ पेशगी दी').amount, 3500)
  assert.equal(parse('12 नवंबर को 2000 रुपये पेशगी दी', { today }).date, '2026-11-12')
})

test('a disputed advance can only be voided with two roles and keeps its evidence', () => {
  const d = voice(fresh(), 'didi', { kind:'disputeDate' }, '19 November')
  const row = d.state.entries.find((entry) => entry.status === 'disputed')
  assert.equal(settlement(d.state, '2026-11').unresolved, true)
  const choice = voice(d.state, 'madam', null, 'आपत्ति सुलझाएँ')
  const proposal = voice(d.state, 'madam', choice.context, 'रद्द करें')
  assert.equal(nextPrompt(proposal.state, 'madam', today).context, null)
  const review = nextPrompt(proposal.state, 'didi', today)
  const result = voice(proposal.state, 'didi', review.context, 'हाँ')
  const settled = result.state.entries.find((entry) => entry.id === row.id)
  assert.equal(settled.status, 'voided')
  assert.equal(settled.resolutionHistory.length, 1)
  assert.equal(settlement(result.state,'2026-11').due, 4000)
  assert.equal(settlement(result.state,'2026-11').unresolved, false)
})

test('two entries on the same date are disambiguated before disputing one', () => {
  const state = fresh()
  state.entries[1].date = state.entries[0].date
  const choices = voice(state, 'didi', {kind:'disputeDate'}, state.entries[0].date)
  assert.equal(choices.context.kind, 'chooseEntry')
  const result = voice(state, 'didi', choices.context, 'दो')
  assert.deepEqual(result.state.entries.map((r) => r.status), ['confirmed','disputed','confirmed'])
})

test('new accounts require confirmed pay and older approvals never close a new month', async () => {
  const { emptyLedger } = await import('./src/ledger.js')
  assert.equal(voice(emptyLedger(),'didi',null,'हिसाब').context, null)
  const closed = { ...fresh(), closing:{month:'2026-10',due:3500,approved:{didi:{}}} }
  assert.equal(nextPrompt(closed,'madam',today).context, null)
  const datedEntries = seed(new Date(2026, 10, 1)).entries
  assert.ok(datedEntries.every((row) => row.date <= '2026-11-01'))
})

test('both language catalogs provide every label and legacy data stays readable', async () => {
  const { dictionaries } = await import('./src/i18n.js')
  const { validLedger } = await import('./src/storage.js')
  assert.deepEqual(Object.keys(dictionaries.hi).sort(), Object.keys(dictionaries.roman).sort())
  assert.equal(validLedger(fresh()), true)
  const invalid = fresh()
  invalid.entries[0].date = '2026-02-31'
  assert.equal(validLedger(invalid), false)
})
