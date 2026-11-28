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
  const second = voice(first.state, 'madam', nextPrompt(first.state, 'madam').context, 'Theek hai')
  assert.equal(second.state.closing.due, 3500)
  assert.ok(second.state.closing.approved.madam)
  const objection = voice(second.state, 'madam', null, 'Nahi ye galat hai')
  const result = voice(objection.state, 'madam', objection.context, '12 tareekh')
  assert.equal(result.state.entries.filter((entry) => entry.status === 'disputed').length, 1)
  assert.equal(result.play.date, '2026-11-12')
  assert.equal(result.state.closing, null)
})
