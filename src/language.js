const hindiDigits = '०१२३४५६७८९'
const clean = (text, keepBreaks = false) => text.toLowerCase().normalize('NFC')
  .replace(/[०-९]/g, (digit) => String(hindiDigits.indexOf(digit)))
  .replace(/(\d),(?=\d)/g, '$1')
  .replace(/[^\p{L}\p{M}\d\s/-]/gu, (symbol) => keepBreaks && /[,;।]/u.test(symbol) ? ' | ' : ' ')
  .replace(/\s+/g, ' ').trim()

const words = new Map()
const groups = [
  'zero shunya sunya शून्य जीरो', 'one ek एक', 'two do दो', 'three teen tin तीन',
  'four chaar char चार', 'five paanch panch पांच पाँच', 'six chhe che chhah छह छः छे',
  'seven saat sat सात', 'eight aath ath आठ', 'nine nau no नौ', 'ten das दस',
  'eleven gyarah ग्यारह', 'twelve barah बारह', 'thirteen terah तेरह', 'fourteen chaudah चौदह',
  'fifteen pandrah पंद्रह', 'sixteen solah सोलह', 'seventeen satrah सत्रह',
  'eighteen atharah अठारह', 'nineteen unnees उन्नीस', 'twenty bees bis बीस',
  'ikkees इक्कीस', 'baees बाईस', 'teis तेईस', 'chaubees चौबीस', 'pachis pachchis पच्चीस',
  'chabbis छब्बीस', 'sattais सत्ताईस', 'atthais अट्ठाईस', 'untis उनतीस', 'thirty tees तीस',
  'ikattis इकतीस',
]
groups.forEach((group, number) => group.split(' ').forEach((word) => words.set(word, number)))
for (const [number, aliases] of [
  [40, 'forty chalis chaalis चालीस'], [50, 'fifty pachaas pachas पचास'],
  [60, 'sixty saath साठ'], [70, 'seventy sattar सत्तर'],
  [80, 'eighty assi अस्सी'], [90, 'ninety nabbe नब्बे'],
]) aliases.split(' ').forEach((word) => words.set(word, number))

const scales = {
  hundred: 100, sau: 100, सौ: 100,
  thousand: 1000, hazaar: 1000, hazar: 1000, hajaar: 1000, हजार: 1000, हज़ार: 1000,
  lakh: 100000, laakh: 100000, लाख: 100000,
}

export function numbers(text) {
  const found = []
  let total = 0
  let part = 0
  let active = false
  for (const word of [...clean(text, true).split(/[ -]+/), '']) {
    const value = /^\d+$/.test(word) ? Number(word) : words.get(word)
    if (value !== undefined) {
      part += value
      active = true
    } else if (scales[word]) {
      const scale = scales[word]
      if (scale === 100) part = (part || 1) * scale
      else {
        total += (part || 1) * scale
        part = 0
      }
      active = true
    } else if (active && !['and', 'aur', 'और'].includes(word)) {
      found.push(total + part)
      total = part = 0
      active = false
    }
  }
  return found
}

const weekdays = [
  /^(sunday|ravivar|raviwar|रविवार|इतवार)$/,
  /^(monday|somvar|somwar|सोमवार)$/,
  /^(tuesday|mangal|mangalvar|mangalwar|मंगल|मंगलवार)$/,
  /^(wednesday|budh|budhvar|budhwar|बुध|बुधवार)$/,
  /^(thursday|guruvar|guruwar|गुरुवार|बृहस्पतिवार)$/,
  /^(friday|shukravar|shukrawar|शुक्रवार)$/,
  /^(saturday|shanivar|shaniwar|शनिवार)$/,
]

const months = [
  /^(january|jan|janvari|जनवरी)$/, /^(february|feb|farvari|फरवरी|फ़रवरी)$/,
  /^(march|mar|मार्च)$/, /^(april|apr|अप्रैल)$/, /^(may|mai|मई)$/,
  /^(june|jun|जून)$/, /^(july|jul|जुलाई)$/, /^(august|aug|agast|अगस्त)$/,
  /^(september|sep|सितंबर|सितम्बर)$/, /^(october|oct|अक्टूबर)$/,
  /^(november|nov|नवंबर|नवम्बर)$/, /^(december|dec|दिसंबर|दिसम्बर)$/,
]

export function dateKey(date = new Date()) {
  const year = date.getFullYear()
  const month = String(date.getMonth() + 1).padStart(2, '0')
  const day = String(date.getDate()).padStart(2, '0')
  return `${year}-${month}-${day}`
}

export function dateLabel(date, options = { day: 'numeric', month: 'short' }) {
  return new Intl.DateTimeFormat('en-IN', options).format(new Date(`${date}T12:00:00`))
}

export function readDate(text, today = new Date(), required = false) {
  const normalized = clean(text)
  const tokens = normalized.split(' ')
  const weekday = weekdays.findIndex((pattern) => tokens.some((token) => pattern.test(token)))
  const month = months.findIndex((pattern) => tokens.some((token) => pattern.test(token)))
  const iso = normalized.match(/\b(\d{4})-(\d{2})-(\d{2})\b/)
  const slash = normalized.match(/\b(\d{1,2})[/-](\d{1,2})(?:[/-](\d{4}))?\b/)
  const dayPhrase = normalized.match(/(.+?)\s(?:tareekh|tarikh|date|तारीख|तारीख़|दिनांक)(?: |$)/)
  const value = numbers(dayPhrase?.[1] ?? normalized)
  const day = iso ? Number(iso[3]) : slash ? Number(slash[1])
    : (month >= 0 || dayPhrase || required) ? value[0] : undefined
  if (day !== undefined) {
    const targetMonth = iso ? Number(iso[2]) - 1 : slash ? Number(slash[2]) - 1
      : month >= 0 ? month : today.getMonth()
    const year = Number(iso?.[1] ?? slash?.[3] ?? (month >= 0 ? value[1] : undefined) ?? today.getFullYear())
    const candidate = new Date(year, targetMonth, day, 12)
    return candidate.getDate() === day && candidate.getMonth() === targetMonth ? dateKey(candidate) : null
  }
  const relative = tokens.some((word) => /^(parso|parson|परसों|परसो)$/.test(word)) ? 2
    : tokens.some((word) => /^(kal|yesterday|कल)$/.test(word)) ? 1
    : tokens.some((word) => /^(aaj|aj|today|आज)$/.test(word)) ? 0 : null
  const offset = relative ?? (weekday >= 0 ? (today.getDay() - weekday + 7) % 7 : null)
  if (offset === null) return required ? null : dateKey(today)
  const result = new Date(today)
  result.setDate(result.getDate() - offset)
  return dateKey(result)
}

export function distance(first, second) {
  let previous = Array.from({ length: second.length + 1 }, (_, index) => index)
  for (const [row, a] of [...first].entries()) {
    const next = [row + 1]
    for (const [column, b] of [...second].entries()) {
      next.push(Math.min(next[column] + 1, previous[column + 1] + 1, previous[column] + (a !== b)))
    }
    previous = next
  }
  return previous.at(-1)
}

function workerName(name, familiarName) {
  if (!name) return familiarName
  const aliases = [clean(familiarName), ...(familiarName === 'Sunita' ? ['suneeta', 'सुनीता', 'सुनिता'] : [])]
  return aliases.some((alias) => distance(clean(name), alias) <= 2)
    ? familiarName : name.charAt(0).toUpperCase() + name.slice(1)
}

export function parse(text, { name = 'Sunita', today = new Date(), expecting } = {}) {
  const line = clean(text)
  const matches = (pattern) => line.split(' ').some((word) => pattern.test(word))
  if (/^(main )?(didi|sunita|worker)( (hu|hoon|hun|role))?$|^(मैं )?(दीदी|सुनीता)( हूँ| हूं)?$/u.test(line)) {
    return { type: 'role', role: 'didi' }
  }
  if (/^(main )?(madam|gupta|employer)( (hu|hoon|hun|role))?$|^(मैं )?(मैडम|मेडम)( हूँ| हूं)?$/u.test(line)) {
    return { type: 'role', role: 'madam' }
  }
  if (/^(hisaab|hisab|हिसाब) (dekho|dikhao|देखो|दिखाओ)$|^ledger$/.test(line)) return { type: 'ledger' }
  if (/^(sunao|सुनाओ|play recording|recording sunao|awaaz sunao)$/.test(line)) return { type: 'play' }
  if (/^(band karo|बंद करो|close ledger)$/.test(line)) return { type: 'closeLedger' }
  if (matches(/^(galat|गलत|dispute|wrong)$/) || /^(nahi+n?|nhein|nahin|no|नहीं|नही|ना|nahi ji|nahi sahi)$/.test(line)) {
    return { type: 'no' }
  }
  if (/^(haan|han|ha|haa|हाँ|हां|हा|yes|yep|sahi|सही|ok|okay|theek|thik|ठीक)( (hai|है|ji|जी|bilkul|बिल्कुल|sahi|सही))*$/.test(line)) {
    return { type: 'yes' }
  }
  if (expecting === 'date') return { type: 'date', date: readDate(text, today, true) }
  if (expecting === 'setup') {
    const one = line.match(/^([\p{L}\p{M}]+)(?: (?:didi|दीदी))?$/u)
    if (one && !numbers(line).length) return { type: 'setupName', name: workerName(one[1], name) }
  }
  if (matches(/^(mahina|mahine|monthly|महीना|महीने|माह|salary|सैलरी|tankhwa|तनख्वाह)$/) &&
    !matches(/^(hisab|hisaab|हिसाब|summary|settlement)$/) && numbers(line).length >= 2) {
    const pay = numbers(line)[0]
    const off = line.match(/(.+?)\s(?:chhutti|chutti|छुट्टी|छुट्टियां|छुट्टियाँ|leave|leaves|days off)(?: |$)/)
    const allowed = numbers(off?.[1] ?? line).at(-1)
    const tagged = line.match(/(?:^| )([\p{L}\p{M}]+) (?:didi|दीदी)(?: |$)/u)
    const first = line.split(' ')[0]
    const proposedName = tagged?.[1] ?? (first && !numbers(first).length && !/^(mahina|monthly|salary|महीना|महीने)$/.test(first) ? first : undefined)
    if (pay > 0 && allowed >= 0 && allowed <= 30) return { type: 'setup', name: workerName(proposedName, name), pay, allowed }
  }
  if (matches(/^(hisab|hisaab|हिसाब|settlement|summary|balance|salary|सैलरी)$/)) return { type: 'month' }
  const advance = matches(/^(advance|adwans|edvans|advans|advaans|एडवांस|अडवांस|एडवान्स|peshgi|peshgee|पेशगी)$/)
  if (advance || expecting === 'amount') {
    const amount = numbers(line)[0]
    return { type: 'advance', amount, date: readDate(line, today), ambiguous: /(?:pachaas|pachas|पचास) (?:sau|सौ)/.test(line) }
  }
  const date = readDate(line, today)
  if (matches(/^(absent|absence|leave|chhutti|chutti|छुट्टी|गैरहाजिर|ग़ैरहाज़िर)$/) ||
    /(?:nahi|nahin|nhi|नहीं|नही|na|ना) (?:aayi|ayi|aai|aya|aaya|आई|आयी|आया|aaye|आए)|did not (?:come|work)/.test(line)) return { type: 'absence', date }
  if (matches(/^(extra|अतिरिक्त|एक्स्ट्रा|ज्यादा|ज़्यादा)$/)) return { type: 'extra', date }
  if (matches(/^(present|attendance|aayi|ayi|aai|aaya|आई|आयी|आया|aaye|आए)$/)
    || /came to work|kaam kiya|काम किया/.test(line)) return { type: 'present', date }
  return { type: 'unknown' }
}

export const money = (value) => new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 }).format(value)
export const digitsAloud = (value) => String(value).split('').map((digit) =>
  ['शून्य', 'एक', 'दो', 'तीन', 'चार', 'पाँच', 'छह', 'सात', 'आठ', 'नौ'][Number(digit)]).join(', ')

export function aloud(text) {
  const sounds = {
    namaste: 'नमस्ते', main: 'मैं', hisaab: 'हिसाब', didi: 'दीदी', hoon: 'हूँ', aaj: 'आज',
    ka: 'का', kya: 'क्या', likhein: 'लिखें', sunita: 'सुनीता', rupaye: 'रुपये', mahina: 'महीना',
    chhutti: 'छुट्टी', sahi: 'सही', hai: 'है', ne: 'ने', kaha: 'कहा', aap: 'आप',
    maanti: 'मानती', hain: 'हैं', ki: 'की', manzoori: 'मंज़ूरी', baaki: 'बाकी',
    role: 'रोल', chuniye: 'चुनिए', rakam: 'रकम', boliye: 'बोलिए', dobara: 'दोबारा',
    tareekh: 'तारीख़', galat: 'ग़लत', samajh: 'समझ', nahi: 'नहीं', aayi: 'आई',
    advance: 'एडवांस', madam: 'मैडम', kaam: 'काम', din: 'दिन', aur: 'और',
    aapko: 'आपको', milenge: 'मिलेंगे', theek: 'ठीक', mujhe: 'मुझे', sunai: 'सुनाई',
    diya: 'दिया', dikhegi: 'दिखेगी', awaaz: 'आवाज़', ho: 'हो', gayi: 'गई',
    pehle: 'पहले', tankhwa: 'तनख़्वाह', pakki: 'पक्की', pakka: 'पक्का', kijiye: 'कीजिए',
    kaun: 'कौन', si: 'सी', ko: 'को', liya: 'लिया', dono: 'दोनों', dabaiye: 'दबाइए',
    haan: 'हाँ', 'mic': 'माइक',
  }
  return text.replaceAll('₹', '').replace(/(\d),(?=\d)/g, '$1')
    .replace(/\b[a-z]+\b/gi, (word) => sounds[word.toLowerCase()] ?? word)
}
