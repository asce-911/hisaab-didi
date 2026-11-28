import { useEffect, useRef, useState } from 'react'
import { aloud } from './language.js'

const Recognition = window.SpeechRecognition || window.webkitSpeechRecognition
export const supported = Boolean(Recognition)

export function speak(text) {
  const synth = window.speechSynthesis
  if (!synth || !text) return
  synth.cancel()
  const line = new SpeechSynthesisUtterance(aloud(text))
  line.lang = 'hi-IN'
  line.rate = 0.9
  const voices = synth.getVoices()
  line.voice = voices.find((voice) => voice.lang.toLowerCase() === 'hi-in') ??
    voices.find((voice) => voice.lang.toLowerCase().startsWith('hi')) ?? null
  synth.speak(line)
}

async function recorder() {
  if (!navigator.mediaDevices?.getUserMedia || !window.MediaRecorder) return null
  let stream
  try {
    stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    const recording = new MediaRecorder(stream)
    const chunks = []
    const finished = new Promise((resolve) => {
      recording.ondataavailable = ({ data }) => { if (data.size) chunks.push(data) }
      recording.onerror = () => resolve(null)
      recording.onstop = () => {
        if (!chunks.length) return resolve(null)
        const reader = new FileReader()
        reader.onload = () => resolve(reader.result)
        reader.onerror = () => resolve(null)
        reader.readAsDataURL(new Blob(chunks, { type: recording.mimeType || 'audio/webm' }))
      }
    })
    recording.start()
    return {
      stop() {
        if (recording.state !== 'inactive') recording.stop()
        stream.getTracks().forEach((track) => track.stop())
        return finished
      },
    }
  } catch {
    stream?.getTracks().forEach((track) => track.stop())
    return null
  }
}

export function useSpeech(onResult, onFailure) {
  const [phase, setPhase] = useState('idle')
  const active = useRef(null)
  const actions = useRef({ onResult, onFailure })
  actions.current = { onResult, onFailure }

  useEffect(() => {
    window.speechSynthesis?.getVoices()
    return () => active.current?.cancel()
  }, [])

  async function start(language, retainAudio) {
    if (!Recognition || active.current) return
    window.speechSynthesis?.cancel()
    const recognition = new Recognition()
    recognition.lang = language
    recognition.interimResults = true
    recognition.continuous = false
    recognition.maxAlternatives = 1

    let mic
    let latest = ''
    let timer
    let done = false
    const session = {
      cancel() {
        if (done) { active.current = null; setPhase('idle') }
        else finish(null, 'cancel')
      },
    }
    active.current = session

    async function finish(result, error) {
      if (done) return
      done = true
      clearTimeout(timer)
      try { recognition.abort() } catch { /* Recognition may have ended. */ }
      const audioBlob = await mic?.stop()
      if (active.current !== session) return
      active.current = null
      setPhase('idle')
      if (result) actions.current.onResult({ ...result, audioBlob, source: 'voice' })
      else if (error !== 'cancel') actions.current.onFailure(latest, 0, error)
    }

    function timeout(ms) {
      clearTimeout(timer)
      timer = setTimeout(() => finish(null, 'no-speech'), ms)
    }

    setPhase('opening')
    const capture = retainAudio ? recorder() : Promise.resolve(null)
    const wait = new Promise((resolve) => { timer = setTimeout(() => resolve(null), 7000) })
    mic = await Promise.race([capture, wait])
    clearTimeout(timer)
    if (done || !mic) capture.then((late) => late?.stop())
    if (retainAudio && !mic && !done) return finish(null, 'audio-capture')
    if (done) return

    recognition.onstart = () => { setPhase('listening'); timeout(6000) }
    recognition.onspeechstart = () => timeout(10000)
    recognition.onresult = (event) => {
      const result = event.results[event.resultIndex]
      latest = result[0].transcript
      if (result.isFinal) finish({ raw: latest, confidence: result[0].confidence })
      else timeout(3500)
    }
    recognition.onerror = (event) => finish(null, event.error)
    recognition.onend = () => finish(null, 'no-speech')
    try {
      recognition.start()
      timeout(6500)
    } catch {
      finish(null, 'audio-capture')
    }
  }

  return { phase, start, stop: () => active.current?.cancel() }
}
