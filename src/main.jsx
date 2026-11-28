import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  AudioLines, Banknote, BookOpen, BookOpenCheck, CalendarCheck2, CalendarDays, CalendarMinus2,
  Check, ChevronDown, Clock3, Code2, Ear,
  FlaskConical, HandCoins, Handshake, Languages, LockKeyhole, MessageCircle, Mic, NotebookPen,
  Play, RotateCcw, ShieldCheck, Sparkles, Square, TriangleAlert, UsersRound, Volume2, X,
} from 'lucide-react'
import '@fontsource-variable/plus-jakarta-sans'
import '@fontsource-variable/noto-sans-devanagari'
import { dateKey, money, parse } from './language.js'
import { handle, nextPrompt, seed, settlement } from './ledger.js'
import { dated, label, message, named, translate } from './i18n.js'
import { bookKeys, preference, readBook, remember, saveBook } from './storage.js'
import { demoPhrases } from './demo.js'
import { supported, speak, useSpeech } from './speech.js'
import './styles.css'

const entryIcons = { present: CalendarCheck2, absence: CalendarMinus2, advance: HandCoins, extra: Sparkles }
const statusIcons = { confirmed: Check, pending: Clock3, disputed: TriangleAlert, voided: X }
const reviewKinds = ['heard', 'termsReview', 'entryReview', 'resolutionReview', 'proposal', 'largeAdvance', 'month']
const languageKey = 'hisaab-interface'
const modeKey = 'hisaab-book'
const localeFor = (language) => language === 'hi' ? 'hi-IN' : 'hi-Latn-IN'
const rupees = (n) => '₹' + money(n)
const dateTitle = (lang, value) => translate(lang, dated(value))
const entryTitle = (lang, row) => row.type === 'advance' ? rupees(row.amount) + ' · ' + label(lang, 'advance') : label(lang, row.type)

function Button({ icon: Icon, children, className = '', ...props }) {
  return <button type="button" className={'btn ' + className} {...props}>
    {Icon && <Icon size={19} aria-hidden="true" />} {children}
  </button>
}

function Receipt() {
  return <div className="receipt-art" aria-hidden="true">
    <div className="paper-back" /><div className="paper-front"><BookOpenCheck size={31} /><i /><i /><i /></div>
    <div className="stamp"><Check size={19} /></div>
  </div>
}

function Recorder({ phase, onMic, t }) {
  const active = phase !== 'idle'
  const bars = Array.from({ length: 32 }, (_, i) => {
    const shape = Math.sin(i * 1.81) * Math.cos(i * .47)
    return <i key={i} style={{ height: (5 + Math.abs(shape) * 40) + 'px', animationDelay: -(i % 7) * 90 + 'ms' }} />
  })
  return <div className={'recorder ' + (active ? 'is-active' : '')}>
    <div className="wave" aria-hidden="true">{bars}</div>
    <button type="button" className="mic" aria-label={t(active ? 'stop' : 'speak')} aria-pressed={active} onClick={onMic}>
      {active ? <Square size={42} /> : <Mic size={50} strokeWidth={1.8} />}
    </button>
    <strong aria-live="polite">{t(phase === 'opening' ? 'opening' : active ? 'listening' : 'speak')}</strong>
    <span>{t('example')}</span>
  </div>
}

function EntryList({ rows, lang, onPlay, onResolve, t }) {
  return <ul className="rows">{rows.map((row) => {
    const Icon = entryIcons[row.type]
    const Status = statusIcons[row.status]
    return <li key={row.id}><details className="entry-detail">
      <summary>
        <span className={'tile ' + row.type}><Icon size={20} /></span>
        <span className="row-title"><b>{entryTitle(lang, row)}</b><small>{dateTitle(lang, row.date)}</small></span>
        <span className={'status ' + row.status}><Status size={14} />{t(row.status)}</span>
        <ChevronDown size={14} className="expand" />
      </summary>
      <div className="row-content"><p>{row.transcript}</p>
        <Button icon={Volume2} onClick={() => onPlay(row)}>{t('play')}</Button>
        {row.review?.audioBlob && <Button icon={Handshake} onClick={() => onPlay(row.review)}>{t('reviewList')}</Button>}
        {row.status === 'disputed' && <Button icon={Handshake} onClick={() => onResolve(row.id)}>{t('resolve')}</Button>}
      </div>
    </details></li>
  })}</ul>
}

function Shell() {
  const [lang, setLang] = useState(() => preference(languageKey, 'hi') === 'roman' ? 'roman' : 'hi')
  const [mode, setMode] = useState(() => preference(modeKey, preference(bookKeys.live, '') ? 'live' : 'demo') === 'live' ? 'live' : 'demo')
  const t = (key, values) => label(lang, key, values)
  useEffect(() => { document.documentElement.lang = localeFor(lang); remember(languageKey, lang) }, [lang])
  const switchBook = () => {
    const next = mode === 'live' ? 'demo' : 'live'
    remember(modeKey, next)
    setMode(next)
  }
  return <>
    <header><div className="wrap top">
      <div className="brand"><span className="logo"><BookOpenCheck strokeWidth={2} size={25}/></span>
        <div><b>{t('brand')}</b><small>{t('strap')}</small></div></div>
      <div className="tools"><div className="langs" role="group" aria-label={t('language')}><Languages size={17} />
        {['hi', 'roman'].map((code) => <button key={code} type="button" lang={localeFor(code)} aria-pressed={lang === code}
          onClick={() => setLang(code)}>{t(code)}</button>)}</div>
        <Button className="switch-book" icon={mode === 'live' ? FlaskConical : BookOpen} onClick={switchBook}>{t(mode === 'live' ? 'openDemo' : 'openLive')}</Button>
      </div>
    </div></header>
    <Book key={mode} mode={mode} lang={lang} t={t} onLang={setLang} switchBook={switchBook}/>
  </>
}

function Book({ mode, lang, t, onLang, switchBook }) {
  const [snapshot, setSnapshot] = useState(() => readBook(mode))
  const [role, setRole] = useState('didi')
  const [dialog, setDialog] = useState(() => snapshot.data ? nextPrompt(snapshot.data, role) : {})
  const [heard, setHeard] = useState(null)
  const [error, setError] = useState(snapshot.error)
  const [failures, setFailures] = useState(0)
  const [denied, setDenied] = useState(false)
  const [open, setOpen] = useState(false)
  const [practice, setPractice] = useState(false)
  const [highlight, setHighlight] = useState(false)
  const consentDialog = useRef(null)
  const consentOrigin = useRef(null)
  const [custom, setCustom] = useState('')
  const [paid, setPaid] = useState(false)
  const [setupPay, setSetupPay] = useState('')
  const [setupName, setSetupName] = useState('')
  const [setupOff, setSetupOff] = useState('2')
  const audio = useRef(null)
  const busy = useRef(false)
  const [saving, setSaving] = useState(false)
  function markSaving(active) {
    busy.current = active
    setSaving(active)
  }
  const currentRole = useRef(role)
  const ledger = useRef(null)
  const voiceCard = useRef(null)
  const state = snapshot.data
  const context = dialog.context
  const saying = dialog.message
  const now = dateKey()
  const month = now.slice(0, 7)
  const demo = mode === 'demo'
  const focus = (element) => requestAnimationFrame(() => element.current?.scrollIntoView({ block: 'nearest' }))

  function narrate(msg) {
    audio.current?.pause()
    speak(translate('hi', msg))
  }
  function say(msg, next = context) {
    setDialog({ message: msg, context: next })
    narrate(msg)
  }
  function play(row) {
    audio.current?.pause()
    if (!row.audioBlob) return narrate(message('noRecording', { text: row.transcript }))
    window.speechSynthesis?.cancel()
    const player = new Audio(row.audioBlob)
    audio.current = player
    player.play().catch(() => narrate(message('retryPlay')))
  }

  function reload(notice, activeRole = currentRole.current) {
    const value = readBook(mode)
    setSnapshot(value)
    setError(value.error || notice)
    if (value.data) setDialog(nextPrompt(value.data, activeRole))
    setPaid(false)
  }

  useEffect(() => {
    function updated(event) {
      if (event.key === bookKeys[mode] || event.key === null) {
        stop()
        reload('stale')
      }
    }
    window.addEventListener('storage', updated)
    return () => {
      window.removeEventListener('storage', updated)
      audio.current?.pause()
      window.speechSynthesis?.cancel()
    }
  }, [mode])

  function failed(raw, confidence, reason, source = 'voice') {
    setHeard({ raw, confidence, source })
    setFailures((n) => n + 1)
    const blocked = ['not-allowed', 'service-not-allowed', 'audio-capture'].includes(reason)
    if (blocked) setDenied(true)
    say(message(blocked ? 'micDenied' : 'failed'))
  }

  async function process(input) {
    if (!state || busy.current) return
    const { raw, confidence = 1, source = 'voice' } = input
    if (!Number.isFinite(confidence) || confidence < .5) return failed(raw, confidence, 'no-speech', source)
    if (source !== 'tap') setHeard({ raw, confidence, source })
    if (source === 'voice') { setFailures(0); setDenied(false) }
    const command = raw.toLowerCase().trim()
    if (/^(हिंदी|हिन्दी|hindi|hinglish|हिंग्लिश)( में| mein)?$/.test(command)) {
      onLang(/hinglish|हिंग्लिश/.test(command) ? 'roman' : 'hi')
      return
    }
    if (/^(डेमो भुगतान|भुगतान करें|demo payment|bhugtaan karein)$/.test(command) && paymentReady && role === 'madam' && summary.due > 0) {
      setPaid(true); say(message('demoPayment')); return
    }
    const result = handle(state, role, context, input)
    if (result.state !== state) {
      markSaving(true)
      const saved = await saveBook(mode, snapshot.raw, result.state)
      markSaving(false)
      if (saved.error === 'stale') return reload('stale')
      if (saved.error) { setError(saved.error); narrate(message(saved.error)); return }
      setSnapshot(saved)
      setPaid(false)
    }
    setError(null)
    setHighlight(Boolean(result.highlight))
    setDialog(result)
    if (result.role) { setRole(result.role); currentRole.current = result.role }
    if (result.ledger !== undefined) setOpen(result.ledger)
    if (result.play?.audioBlob) play(result.play)
    else if (result.play && (input.action?.type === 'play' || parse(raw).type === 'play')) play(result.play)
    else narrate(result.message)
    if (result.context?.kind === 'amount') setCustom('')
    if (result.context?.kind === 'setupName') setSetupName(result.context.name || state.terms.name)
  }

  const { phase, start, stop } = useSpeech(process, failed)
  const action = (type, key = type, extra = {}) => {
    stop()
    return process({ raw: t(key), source: 'tap', action: { type, ...extra } })
  }
  const selectRole = (value) => action('role', value === 'didi' ? 'asDidi' : 'asMadam', { role: value })
  const listen = () => {
    if (!supported) return say(message('unsupported'))
    if (phase !== 'idle') return stop()
    audio.current?.pause()
    const choice = preference('hisaab-audio-' + mode + '-' + role, '')
    if (choice) return start(failures >= 2 ? 'en-IN' : 'hi-IN', choice === 'yes')
    consentOrigin.current = 'mic'
    consentDialog.current.showModal()
    narrate(message('askAudio'))
  }
  function chooseAudio(value) {
    remember('hisaab-audio-' + mode + '-' + role, value)
    consentDialog.current.close()
    if (consentOrigin.current === 'mic') start(failures >= 2 ? 'en-IN' : 'hi-IN', value === 'yes')
    else narrate(message('preferenceSaved'))
  }
  async function eraseAudio() {
    if (busy.current || !window.confirm(t('deleteQ'))) return
    stop()
    audio.current?.pause()
    const data = JSON.parse(JSON.stringify(state, (key, value) => key === 'audioBlob' ? null : value))
    markSaving(true)
    const saved = await saveBook(mode, snapshot.raw, data)
    markSaving(false)
    if (saved.error) return reload(saved.error)
    setSnapshot(saved); setError(null)
    setDialog(nextPrompt(data, role)); narrate(message('deleted'))
  }
  if (!state) return <main className="wrap"><p className="notice" role="alert">{t('badData')}</p><Button icon={RotateCcw} onClick={() => reload()}>{t('retryLoad')}</Button></main>

  const summary = settlement(state, month)
  const configured = state.terms.status === 'confirmed'
  const approved = state.closing?.month === month && state.closing.approved
  const paymentReady = approved?.didi && approved?.madam && !summary.unresolved
  const rows = [...state.entries].sort((a,b) => b.date.localeCompare(a.date))
  const disputed = rows.filter((row) => row.status === 'disputed')
  const pending = rows.filter((row) => row.status === 'pending' && row.by !== role || row.status === 'disputed' && row.resolution && row.resolution.by !== role).length +
    Number(role === 'didi' && state.proposedTerms?.status === 'pending') + Number(Boolean(approved && !approved[role]))
  const fallback = !supported || failures >= 2 || denied
  const needsAnswer = reviewKinds.includes(context?.kind)
  const displayRows = open ? rows : rows.slice(0, 3)
  const details = [
    ['salary', Banknote, rupees(state.terms.pay)], ['used', CalendarMinus2, summary.leaves + ' / ' + state.terms.allowed],
    ['advance', HandCoins, rupees(summary.advances)], ...(summary.deduction ? [['deduction', Coins, rupees(summary.deduction)]] : []),
  ]
  const resolve = (id) => { action('resolve', 'resolve', { id }); focus(voiceCard) }
  const validPay = /^\d{1,9}$/.test(setupPay) && +setupPay > 0
  return <main className="wrap" aria-busy={saving}>
    <div className="page-title"><div>
      <div className="book-kind">{demo ? <FlaskConical size={15}/> : <BookOpen size={15}/>} {t(demo ? 'sample' : 'live')}</div>
      <h1>{configured ? t('headline', { name: named(state.terms.name) }) : t('newHeadline')}</h1></div>
      <Button className="mobile-book" icon={demo ? BookOpen : FlaskConical} onClick={switchBook}>{t(demo ? 'openLive' : 'openDemo')}</Button>
      <div className="month-tag"><CalendarDays size={17}/>{translate(lang, dated(now, 'month'))}</div>
    </div>
    {error && <div className="notice" role="alert"><TriangleAlert size={20}/>{t(error)}</div>}
    <div className="layout">
      <section className="panel voice-panel" ref={voiceCard} aria-label={t('voiceBook')}>
        <div className="role-bar"><b><UsersRound size={18}/>{t('role')}</b>
          <div className="roles" role="group" aria-label={t('role')}>
            {['didi','madam'].map((v) => <button type="button" key={v} aria-pressed={role === v} onClick={() => selectRole(v)}>
              {role === v && <Check size={15}/>} {t(v === 'didi' ? 'asDidi' : 'asMadam')}</button>)}
          </div>
        </div>
        {pending > 0 && <Button icon={Clock3} className="pending-banner" onClick={() => {
          stop(); const prompt = nextPrompt(state, role); setDialog(prompt); narrate(prompt.message)
        }}>{t('countReview', { n: pending })}</Button>}
        {fallback && <p className="notice"><Ear size={19}/>{t(!supported ? 'unsupported' : denied ? 'micDenied' : 'noise')}</p>}
        {heard && <div className="heard" aria-live="polite"><MessageCircle size={16}/><b>{t('heard')}</b><span>{heard.raw || '—'}</span></div>}
        <Recorder phase={phase} onMic={listen} t={t}/>
        <div className="answer">
          <span className="answer-icon"><AudioLines size={22}/></span>
          <div><strong>{t('reply')}</strong><p aria-live="polite">{translate(lang, saying)}</p></div>
          <button type="button" aria-label={t('replay')} onClick={() => narrate(saying)}><Volume2 size={21}/></button>
        </div>
        {needsAnswer && <div className="responses"><Button icon={context.kind === 'largeAdvance' ? Mic : Check}
          onClick={() => context.kind === 'largeAdvance' ? listen() : action('yes')}>{t('yes')}</Button>
          <Button icon={X} className="reject" onClick={() => action('no')}>{t('no')}</Button></div>}
        {context?.kind === 'resolveChoice' && <div className="responses">
          {['keep','void'].map((key) => <Button key={key} icon={key === 'keep' ? Check : X} onClick={() => action(key)}>{t(key)}</Button>)}</div>}
        {context?.kind === 'amount' && <div className="controls"><b>{t('amount')}</b><div className="options">
          {[100, 500, 1000, 2000].map((n) => <Button key={n} onClick={() => action('advance', 'advance', { amount: n, date: now })}>{rupees(n)}</Button>)}</div>
          <form onSubmit={(e) => { e.preventDefault(); if (+custom > 0) action('advance','advance',{ amount: +custom, date: now }) }}>
            <label>{t('amount')}<input inputMode="numeric" pattern="[0-9]+" value={custom} onChange={(e) => setCustom(e.target.value)} /></label>
            <button type="submit" disabled={!/^\d{1,9}$/.test(custom) || +custom === 0}><Check size={18}/>{t('checkAmount')}</button>
          </form></div>}
        {context?.kind === 'setupName' && <form className="setup-form" onSubmit={(e) => {
          e.preventDefault(); if (validPay) action('setup','setup',{ name: setupName.trim() || t('worker'), pay: +setupPay, allowed: +setupOff })
        }}>
          <label>{t('name')}<input value={setupName} maxLength={60} onChange={(e) => setSetupName(e.target.value)}/></label>
          <label>{t('salary')}<input inputMode="numeric" pattern="[0-9]+" value={setupPay} onChange={(e) => setSetupPay(e.target.value)}/></label>
          <label>{t('allowed')}<select aria-label={t('allowed')} value={setupOff} onChange={(e) => setSetupOff(e.target.value)}>{Array.from({length:31}, (_, n) => <option key={n}>{n}</option>)}</select></label>
          <button type="submit" disabled={!validPay}><Check size={17}/>{t('reviewList')}</button>
        </form>}
        {['disputeDate','resolveDate'].includes(context?.kind) && <div className="options">
          {[...new Set((context.kind === 'resolveDate' ? disputed : rows.filter((row) => row.status !== 'voided')).map((row) => row.date))].map((date) =>
            <Button key={date} icon={CalendarDays} onClick={() => action('date','dateQ',{date})}>{dateTitle(lang,date)}</Button>)}</div>}
        {context?.kind === 'chooseEntry' && <div className="options">{context.options.map((id,i) => <Button key={id} onClick={() => action('option','pickNumber',{index:i+1})}>
          {t('choice',{n:i+1,text:entryTitle(lang, rows.find((row)=>row.id===id))})}</Button>)}</div>}
        <div className="shortcut-heading"><span/>{t('quick')}<span/></div>
        <div className={'shortcuts ' + (highlight ? 'highlight' : '')}>{Object.entries(entryIcons).map(([type,Icon]) =>
          <button key={type} type="button" onClick={() => action(type,type,{ date:now })}><span className={'tile '+type}><Icon size={22}/></span>{t(type)}</button>)}</div>
        <div className="secondary-actions"><Button icon={BookOpen} onClick={() => action('month')}>{t('month')}</Button>
          {role === 'madam' && <Button icon={NotebookPen} onClick={() => action('startSetup','setup')}>{t('setup')}</Button>}
          {fallback && !needsAnswer && <><Button icon={Check} onClick={() => action('yes')}>{t('yes')}</Button>
            <Button icon={X} onClick={() => action('no')}>{t('no')}</Button></>}
        </div>
      </section>
      <aside>
        <section className="balance" aria-label={t('month')}>
          <div className="balance-head"><BookOpen size={18}/>{t('month')}</div><Receipt/>
          <div className="balance-amount">{configured ? rupees(Math.abs(summary.due)) : '—'}</div>
          <b>{t(!configured ? 'unconfigured' : summary.due < 0 ? 'credit' : 'due')}</b>
          <div className="balance-lines">{details.map(([key,Icon,value]) => <div key={key}><span><Icon size={16}/>{t(key)}</span><strong>{configured ? value : '—'}</strong></div>)}</div>
          <small><ShieldCheck size={15}/>{t('estimated')}</small>
          {approved && <div className="approvals">{['didi','madam'].map((v) => <span key={v}>{t(v === 'didi' ? 'worker' : 'madam')} · {t(approved[v] ? 'confirmed' : 'pending')}</span>)}</div>}
          {paymentReady && role === 'madam' && summary.due > 0 && <Button icon={HandCoins} onClick={() => {setPaid(true); say(message('demoPayment'))}}>{t('pay',{amount:money(summary.due)})}</Button>}
          {paid && <p role="status">{t('demoPayment')}</p>}
        </section>
        <section className="panel entries" ref={ledger}><div className="section-title"><span className="section-icon"><NotebookPen size={21}/></span>
          <h2>{t(open ? 'all' : 'recent')}</h2></div>
          {displayRows.length ? <EntryList rows={displayRows} t={t} lang={lang} onPlay={play} onResolve={resolve}/> : <p>{t('empty')}</p>}
          {open && <div className="secondary-actions">
            <Button icon={TriangleAlert} onClick={() => { action('startDispute','disputeBtn'); focus(voiceCard) }}>{t('disputeBtn')}</Button>
            {state.proposedTerms && <span>{t('newTerms')} · {t(state.proposedTerms.status)}</span>}
          </div>}
          <Button className="full-ledger" icon={BookOpen} onClick={() => setOpen(!open)} aria-expanded={open}>{t(open ? 'close' : 'show')}<ChevronDown size={16}/></Button>
        </section>
      </aside>
    </div>
    {demo && <section className="practice panel">
      <button type="button" className="practice-head" aria-expanded={practice} onClick={() => setPractice(!practice)}><FlaskConical size={21}/><b>{t('demoHelp')}</b><ChevronDown size={18}/></button>
      {practice && <div className="practice-body"><p>{t('demoHint')}</p><div className="options">{demoPhrases(state).map(([key, hi, roman, confidence], i) => {
        const phrase = lang === 'hi' ? hi : roman
        return <Button icon={Play} key={i} onClick={() => {stop(); process({raw:phrase, confidence:confidence ?? .99, source:'demo'}); focus(voiceCard)}}>
          {['noisyDemo','weakDemo'].includes(key) ? t(key) : phrase}</Button>})}</div>
        <Button className="reset" icon={RotateCcw} onClick={async () => {
          if (!window.confirm(t('resetConfirm')) || busy.current) return
          stop(); markSaving(true)
          const saved = await saveBook(mode, snapshot.raw, seed()); markSaving(false)
          if (saved.error) return reload(saved.error)
          setRole('didi'); currentRole.current = 'didi'; setSnapshot(saved); setDialog(nextPrompt(saved.data,'didi')); setHeard(null)
          setFailures(0); setDenied(false); setError(null); setPaid(false); setHighlight(false); setOpen(false)
        }}>{t('reset')}</Button>
      </div>}
    </section>}
    <footer><details><summary><LockKeyhole size={16}/>{t('privacy')}<ChevronDown size={15}/></summary><p>{t('voicePrivacy')}</p><div className="options">
        <Button icon={Mic} onClick={() => { stop(); consentOrigin.current = 'settings'; consentDialog.current.showModal() }}>{t('changeAudio')}</Button>
        <Button icon={X} onClick={eraseAudio}>{t('deleteAudio')}</Button></div></details>
      <details><summary><Code2 size={17}/>{t('debug')}<ChevronDown size={15}/></summary>
        <dl>{[['heard',heard?.raw],['confidence',heard?.confidence?.toFixed(2)],['source',heard && t(heard.source)],['recognition',failures >= 2 ? 'en-IN' : 'hi-IN']].map(([key,value])=><div key={key}><dt>{t(key)}</dt><dd>{value || '—'}</dd></div>)}</dl>
      </details></footer>
    <dialog ref={consentDialog} aria-labelledby="consent-title"><div className="section-title"><Mic size={22}/><h2 id="consent-title">{t('askAudio')}</h2></div><p>{t('voicePrivacy')}</p><div className="options"><Button icon={Mic} onClick={() => chooseAudio('yes')}>{t('withAudio')}</Button><Button icon={Ear} onClick={() => chooseAudio('no')}>{t('withoutAudio')}</Button><Button icon={X} onClick={() => consentDialog.current.close()}>{t('close')}</Button></div></dialog>
  </main>
}
createRoot(document.getElementById('root')).render(<Shell/>)
