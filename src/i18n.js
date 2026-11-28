import hi from './hi.json' with { type: 'json' }
import roman from './roman.json' with { type: 'json' }

export const dictionaries = { hi, roman }
export const message = (key, values = {}) => ({ key, values })
export const named = (name) => name === 'Sunita' ? message('sunita') : name
export const dated = (date, style = 'short') => ({ date, style })

export function translate(language, value) {
  if (value == null) return ''
  if (typeof value !== 'object') return String(value)
  if (Array.isArray(value)) return value.map((part) => translate(language, part)).join(' ')
  if (value.date) {
    const options = value.style === 'month' ? { month: 'long', year: 'numeric' } : { day: 'numeric', month: value.style }
    return new Intl.DateTimeFormat(language === 'hi' ? 'hi-IN' : 'en-IN', options).format(new Date(value.date + 'T12:00:00'))
  }
  const template = dictionaries[language][value.key]
  if (!template) throw new Error('Missing translation: ' + value.key)
  return template.replace(/\{(\w+)\}/g, (_, key) => translate(language, value.values[key])).trim()
}

export const label = (language, key, values) => translate(language, message(key, values))
