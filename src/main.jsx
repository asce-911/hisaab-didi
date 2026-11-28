import React, { useEffect, useRef, useState } from 'react'
import { createRoot } from 'react-dom/client'
import {
  AudioLines, BookOpen, CalendarDays, Check, ChevronDown, CircleAlert, Clock3, Code2,
  Coins, FlaskConical, HandCoins, Headphones, LockKeyhole, MessageCircle, Mic,
  Play, Plus, ReceiptText, RotateCcw, Sparkles, Square, TriangleAlert, UserRound,
  UserRoundCheck, Volume2, X,
} from 'lucide-react'
import '@fontsource-variable/plus-jakarta-sans'
import '@fontsource-variable/noto-sans-devanagari'
import { dateKey, dateLabel, money } from './language.js'
import { datePrompt, entryNames, greeting, handle, nextPrompt, seed, settlement } from './ledger.js'
import { speak, supported, useSpeech } from './speech.js'
import './styles.css'

const storageKey = 'hisaab-didi-v1'
const icons = { absence: CalendarDays, advance: HandCoins, present: UserRoundCheck, extra: Sparkles }
const statusInfo = {
  confirmed: { Icon: Check, label: 'Pakka' },
  pending: { Icon: Clock3, label: 'Baaki' },
  disputed: { Icon: TriangleAlert, label: 'Vivaad' },
}
const scripts = [
  ['Main Madam hoon', 'Madam banein'],
  ['Sunita didi, chaar hazaar mahina, do chhutti allowed', 'Tankhwa tay karein'],
  ['Haan', 'Haan bolein'],
  ['Main Didi hoon', 'Didi banein'],
  ['Aaj nahi aayi', 'Aaj ki chhutti'],
  ['Aaj extra bartan the', 'Extra kaam'],
  ['Paanch sau advance diya', '₹500 advance'],
  ['Do hazaar advance diya', '₹2,000 advance'],
  ['Is mahine ka hisaab', 'Mahine ka hisaab'],
  ['Theek hai', 'Theek hai bolein'],
  ['Nahi, ye galat hai', 'Vivaad uthayein'],
  ['12 tareekh', '12 tareekh bolein'],
  ['Aaj… aa…', 'Shor wala demo', 0.4],
  ['Aaj extra bartan the', 'Kam confidence', 0.65],
]

function load() {
  try {
    const parsed = JSON.parse(localStorage.getItem(storageKey))
    if (parsed?.terms && Array.isArray(parsed.entries)) return parsed
  } catch { /* A fresh ledger can still be used. */ }
  return seed()
}

function TapButton({ icon: Icon, children, className = '', ...props }) {
  return <button type="button" className={`tap ${className}`} {...props}>
    <Icon size={17} aria-hidden="true" /> {children}
  </button>
}

function Wave({ active }) {
  const bars = [4, 9, 17, 11, 26, 35, 23, 14, 24, 37, 26, 15, 22, 32, 19, 12, 19, 26, 14, 8, 4]
  return <div className={`wave ${active ? 'wave-active' : ''}`} aria-hidden="true">
    {bars.map((bar, index) => <i key={index} style={{ '--bar': `${bar}px`, '--delay': `${index * -61}ms` }} />)}
  </div>
}

function LedgerRow({ entry, onPlay }) {
  const Icon = icons[entry.type]
  const { Icon: Status, label } = statusInfo[entry.status]
  const description = entry.type === 'advance' ? `₹${money(entry.amount)} advance` : entryNames[entry.type]
  return <li className="ledger-row">
    <span className={`entry-icon ${entry.type}`}><Icon size={19} aria-hidden="true" /></span>
    <div className="row-text">
      <strong>{description}</strong>
      <span>{dateLabel(entry.date)}</span>
    </div>
    <span className={`status ${entry.status}`}><Status size={14} aria-hidden="true" /> {label}</span>
    {entry.status === 'disputed' && <button type="button" className="icon-button replay-entry"
      onClick={() => onPlay(entry)} aria-label={`${dateLabel(entry.date)} ki awaaz suno`}>
      <Volume2 size={19} />
    </button>}
  </li>
}

function App() {
  const [state, setState] = useState(load)
  const [role, setRole] = useState('didi')
  const [context, setContext] = useState(null)
  const [reply, setReply] = useState(greeting)
  const [heard, setHeard] = useState(null)
  const [failures, setFailures] = useState(0)
  const [forcedTap, setForcedTap] = useState(!supported)
  const [micProblem, setMicProblem] = useState(false)
  const [demo, setDemo] = useState(false)
  const [ledgerOpen, setLedgerOpen] = useState(false)
  const [showMonth, setShowMonth] = useState(false)
  const [highlight, setHighlight] = useState(false)
  const [storageError, setStorageError] = useState(false)
  const [payment, setPayment] = useState(false)
  const ledgerRef = useRef(null)
  const audio = useRef(null)
  const demoRef = useRef(null)
  const month = dateKey().slice(0, 7)
  const summary = settlement(state, month)
  const tapMode = forcedTap || failures >= 2
  const approved = state.closing?.month === month && state.closing.approved
  const paymentReady = approved?.didi && approved?.madam
  const rows = [...state.entries].sort((a, b) => b.date.localeCompare(a.date))
  const pending = (role === 'didi' && state.proposedTerms?.status === 'pending' ? 1 : 0) +
    rows.filter((entry) => entry.status === 'pending' && entry.by !== role).length
  const review = ['heard', 'termsReview', 'entryReview', 'proposal', 'largeAdvance', 'month'].includes(context?.kind)
  const hasAudio = Boolean(context?.id && rows.find((row) => row.id === context.id)?.audioBlob)

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(state))
      setStorageError(false)
    } catch {
      setStorageError(true)
    }
  }, [state])

  const { phase, start, stop } = useSpeech(process, fail)
  const listening = phase !== 'idle'

  function say(text, voice = true) {
    setReply(text)
    if (voice) {
      audio.current?.pause()
      speak(text)
    }
  }

  function play(entry, announce = true) {
    const data = entry.audioBlob
    audio.current?.pause()
    if (data) {
      window.speechSynthesis?.cancel()
      audio.current = new Audio(data)
      audio.current.play().catch(() => {
        if (announce) say('Dobara awaaz ka button dabaiye.', false)
      })
      return
    }
    if (announce) say(`Is entry ki recording nahi hai. Likha hai, ${entry.transcript ?? entryNames[entry.type]}.`)
  }

  function fail(raw, confidence, reason) {
    setHeard({ raw, confidence, source: 'voice' })
    setFailures((count) => count + 1)
    if (['not-allowed', 'service-not-allowed', 'audio-capture'].includes(reason)) {
      setMicProblem(true)
      setForcedTap(true)
    }
    say('Mujhe theek se sunai nahi diya. Dobara boliye.')
  }

  function process(input) {
    const { raw, confidence = 1, source = 'voice', action } = input
    if (confidence < 0.5) {
      fail(raw, confidence, 'no-speech')
      setHeard({ raw, confidence, source })
      return
    }
    if (source !== 'tap') setHeard({ raw, confidence, source })
    if (source === 'voice') {
      setFailures(0)
      setForcedTap(false)
      setMicProblem(false)
    }
    const result = handle(state, role, context, { ...input, confidence, source, action })
    setState(result.state)
    setContext(result.context)
    setHighlight(Boolean(result.highlight))
    if (result.showMonth) setShowMonth(true)
    if (result.role) setRole(result.role)
    if (result.ledger !== undefined) openLedger(result.ledger)
    if (result.state.closing !== state.closing) setPayment(false)
    say(result.reply, !result.play?.audioBlob)
    if (result.play) play(result.play, action?.type === 'play' || result.play.status !== 'disputed')
  }

  const tap = (raw, action) => {
    stop()
    process({ raw, source: 'tap', action })
  }
  const demoPhrase = (raw, confidence = 0.99) => {
    stop()
    process({ raw, confidence, source: 'demo' })
  }

  function switchRole(next) {
    if (next === role) return
    stop()
    const prompt = nextPrompt(state, next)
    setRole(next)
    setContext(prompt.context)
    setHighlight(false)
    say(prompt.reply)
  }

  function openLedger(value) {
    setLedgerOpen(value)
    if (value && matchMedia('(max-width: 820px)').matches) {
      requestAnimationFrame(() => ledgerRef.current?.scrollIntoView({ behavior: 'auto', block: 'start' }))
    }
  }

  function toggleDemo() {
    if (demo) return setDemo(false)
    setDemo(true)
    requestAnimationFrame(() => demoRef.current?.scrollIntoView({ behavior: 'auto', block: 'nearest' }))
  }

  function micPress() {
    if (!supported) {
      setForcedTap(true)
      say('Awaaz ke liye Chrome mein kholiye. Abhi button dabaiye.')
      return
    }
    if (listening) return stop()
    audio.current?.pause()
    start(failures >= 2 || forcedTap ? 'en-IN' : 'hi-IN')
  }

  const list = ledgerOpen ? rows : rows.slice(0, 3)
  return <>
    <header className="topbar">
      <div className="shell top-inner">
        <div className="brand"><span className="brand-icon"><AudioLines size={24} /></span>
          <span>Hisaab<span className="brand-emphasis"> Didi</span><small>आवाज़ वाला हिसाब</small></span>
        </div>
        <TapButton icon={FlaskConical} className={`demo-button ${demo ? 'selected' : ''}`}
          aria-expanded={demo} onClick={toggleDemo}>Demo mode</TapButton>
      </div>
    </header>

    <main className="shell">
      <div className="intro">
        <div><h1>Bolkar rakhein <span>hisaab.</span></h1>
          <p>Sunita aur Madam ka saanjha khata.</p></div>
        <div className="month-label"><CalendarDays size={17} /> {dateLabel(`${month}-01`, { month: 'long', year: 'numeric' })}</div>
      </div>

      <div className="workspace-grid">
        <section className="surface conversation" aria-label="Awaaz se hisaab">
          <div className="role-switch" aria-label="Apna role chunein">
            <TapButton icon={UserRound} className={role === 'didi' ? 'active-role' : ''} aria-pressed={role === 'didi'}
              onClick={() => switchRole('didi')}>Main Didi hoon</TapButton>
            <TapButton icon={UserRoundCheck} className={role === 'madam' ? 'active-role' : ''} aria-pressed={role === 'madam'}
              onClick={() => switchRole('madam')}>Main Madam hoon</TapButton>
          </div>

          {pending > 0 && <TapButton icon={Clock3} className="pending-banner" onClick={() => {
            const prompt = nextPrompt(state, role)
            setContext(prompt.context)
            say(prompt.reply)
          }}>{pending} manzoori baaki</TapButton>}

          <div className="transcript-box" aria-live="polite">
            <div className="block-label"><MessageCircle size={16} /> Aapne kaha</div>
            <p>{heard?.raw ? `“${heard.raw}”` : 'Aapki awaaz yahan dikhegi'}</p>
          </div>
          <div className="reply-box" aria-live="polite">
            <div className="reply-avatar"><AudioLines size={22} /></div>
            <div><div className="block-label">Hisaab Didi</div><p>{reply}</p></div>
            <button type="button" className="icon-button speak-button" aria-label="Didi ka jawab suno" onClick={() => say(reply)}>
              <Volume2 size={20} />
            </button>
          </div>

          {review && <div className="reaction-grid">
            <TapButton icon={Check} className="yes" disabled={context?.kind === 'largeAdvance'} onClick={() => tap('Haan')}>Haan</TapButton>
            <TapButton icon={X} className="no" onClick={() => tap('Nahi')}>Nahi</TapButton>
          </div>}
          {context?.kind === 'amount' && <div className="quick-actions" aria-label="Advance ki rakam">
            {[100, 200, 500, 1000, 2000].map((amount) => <TapButton key={amount} icon={Coins}
              onClick={() => tap(`${amount}`, { type: 'advance', amount, date: dateKey() })}>₹{money(amount)}</TapButton>)}
          </div>}
          {context?.kind === 'chooseEntry' && <div className="quick-actions">
            {context.options.map((id, index) => <TapButton key={id} icon={BookOpen}
              onClick={() => tap(String(index + 1), { type: 'option', index: index + 1 })}>
              {index + 1} · {entryNames[rows.find((row) => row.id === id)?.type]}
            </TapButton>)}
          </div>}
          {context?.kind === 'disputeDate' && <div className="quick-actions" aria-label={datePrompt}>
            {[...new Set(rows.map((entry) => entry.date))].map((date) => <TapButton key={date} icon={CalendarDays}
              onClick={() => tap(date, { type: 'date', date })}>{dateLabel(date)}</TapButton>)}
          </div>}
          {hasAudio && context?.kind === 'disputed' && <TapButton icon={Headphones}
            onClick={() => play(rows.find((row) => row.id === context.id))}>Recording suno</TapButton>}

          {tapMode && <div className="notice" role="status"><CircleAlert size={17} /> {
            !supported ? 'Chrome mein kholiye. Abhi button dabaiye.'
              : micProblem ? 'Mic ki permission dijiye. Abhi button dabaiye.'
                : 'Shor zyada hai. Button dabaiye.'
          }</div>}
          <div className="mic-area">
            <Wave active={listening} />
            <button type="button" className={`mic ${listening ? 'listening' : ''}`} onClick={micPress}
              aria-label={listening ? 'Mic band karein' : 'Mic dabayein aur bolein'}>
              {listening ? <Square strokeWidth={2.3} /> : <Mic strokeWidth={2.2} />}
            </button>
            <strong>{phase === 'opening' ? 'Mic khul raha hai…' : listening ? 'Sun rahi hoon…' : 'Dabayein aur bolein'}</strong>
          </div>
          <div className={`quick-actions ${highlight ? 'nudge' : ''}`} aria-label="Jaldi se chunein">
            <TapButton icon={CalendarDays} onClick={() => tap('Aaj nahi aayi')}>Aaj nahi aayi</TapButton>
            <TapButton icon={HandCoins} onClick={() => tap('Advance')}>Advance</TapButton>
            <TapButton icon={ReceiptText} onClick={() => tap('Is mahine ka hisaab')}>Hisaab</TapButton>
            {tapMode && !review && <><TapButton icon={Check} onClick={() => tap('Haan')}>Haan</TapButton>
              <TapButton icon={X} onClick={() => tap('Nahi')}>Nahi</TapButton></>}
          </div>
        </section>

        <aside className="side">
          <section className="pay-card" aria-label="Is mahine ka hisaab">
            <div className="pay-heading"><span className="pay-icon"><ReceiptText size={20} /></span> Is mahine ka hisaab</div>
            <div className="pay-amount">₹{money(Math.max(0, summary.due))}</div>
            <div className="pay-caption">{summary.due < 0 ? `₹${money(-summary.due)} zyada advance` : 'Didi ko milenge'}</div>
            <div className="pay-divider" />
            <dl className="pay-details">
              <div><dt><CalendarDays size={16} /> Chhutti</dt><dd>{summary.leaves} / {state.terms.allowed}</dd></div>
              <div><dt><HandCoins size={17} /> Advance</dt><dd>₹{money(summary.advances)}</dd></div>
              {showMonth && <div><dt><UserRoundCheck size={17} /> Kaam</dt><dd>{summary.worked} din</dd></div>}
              {showMonth && summary.deduction > 0 && <div><dt><Coins size={17} /> Katauti</dt><dd>₹{money(summary.deduction)}</dd></div>}
            </dl>
            {paymentReady && summary.due > 0 && <TapButton icon={HandCoins} className="fake-pay" onClick={() => {
              setPayment(true)
              say('Yeh demo UPI button hai. Koi paisa nahi bheja gaya.')
            }}>Madam, ₹{money(summary.due)} bhejein</TapButton>}
            {payment && <p className="demo-payment"><Check size={16} /> Demo UPI · Koi payment nahi hua</p>}
            {approved && <div className="approvals">
              <span><Check size={15} /> Didi {approved.didi ? '· Pakka' : '· Baaki'}</span>
              <span><Check size={15} /> Madam {approved.madam ? '· Pakka' : '· Baaki'}</span>
            </div>}
          </section>

          <section className="surface ledger" ref={ledgerRef} aria-label="Hisaab ki entries">
            <div className="ledger-header"><h2><span><BookOpen size={20} /></span> {ledgerOpen ? 'Poora hisaab' : 'Aakhri entries'}</h2>
              {ledgerOpen && <button type="button" className="icon-button" aria-label="Hisaab band karein" onClick={() => openLedger(false)}><X size={20} /></button>}
            </div>
            {list.length ? <ul>{list.map((entry) => <LedgerRow key={entry.id} entry={entry} onPlay={play} />)}</ul>
              : <p className="empty">Abhi koi entry nahi hai.</p>}
            {ledgerOpen && <div className="ledger-terms">
              <span><UserRound size={16} /> {state.terms.name} · ₹{money(state.terms.pay)} mahina</span>
              <span><CalendarDays size={16} /> {state.terms.allowed} chhutti</span>
              {state.proposedTerms && <span><Clock3 size={16} /> Nayi tankhwa · {statusInfo[state.proposedTerms.status].label}</span>}
              {role === 'madam' && <TapButton icon={Plus} onClick={() => tap('Tankhwa tay karein', { type: 'startSetup' })}>Tankhwa tay karein</TapButton>}
            </div>}
            {!ledgerOpen && <TapButton icon={BookOpen} className="ledger-button" onClick={() => openLedger(true)}>Hisaab dekho</TapButton>}
          </section>
        </aside>
      </div>

      {demo && <section className="surface demo-panel" ref={demoRef} aria-label="Demo mode">
        <div className="section-heading"><h2><FlaskConical size={19} /> Demo mode</h2>
          <button type="button" className="icon-button" aria-label="Demo band karein" onClick={() => setDemo(false)}><X size={20} /></button></div>
        <div className="quick-actions">
          {scripts.map(([raw, label, confidence], index) => <TapButton key={index} icon={Play}
            onClick={() => demoPhrase(raw, confidence)}>{label}</TapButton>)}
          <TapButton icon={RotateCcw} onClick={() => {
            if (!window.confirm('Demo ki entries dobara shuru karein?')) return
            stop()
            setState(seed())
            setRole('didi')
            setContext(null)
            setHeard(null)
            setFailures(0)
            setForcedTap(!supported)
            setMicProblem(false)
            setHighlight(false)
            setShowMonth(false)
            setPayment(false)
            say(greeting)
          }}>Demo reset</TapButton>
        </div>
      </section>}

      {storageError && <p className="notice" role="alert"><CircleAlert size={17} /> Phone ki storage mein save nahi hua. Yeh hisaab abhi khula hai.</p>}
      <footer>
        <span><LockKeyhole size={15} /> Hisaab isi device par save hota hai</span>
        <details><summary><Code2 size={16} /> Voice debug <ChevronDown size={15} /></summary>
          <dl>
            <div><dt>Transcript</dt><dd>{heard?.raw || '—'}</dd></div>
            <div><dt>Confidence</dt><dd>{heard ? heard.confidence.toFixed(2) : '—'}</dd></div>
            <div><dt>Source</dt><dd>{heard?.source || '—'}</dd></div>
            <div><dt>Recognition</dt><dd>{failures >= 2 || forcedTap && supported ? 'en-IN' : 'hi-IN'}</dd></div>
          </dl>
        </details>
      </footer>
    </main>
  </>
}

createRoot(document.getElementById('root')).render(<App />)
