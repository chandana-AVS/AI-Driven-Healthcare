import { Loader2, Mic, Square, Volume2 } from 'lucide-react'
import { useCallback, useEffect, useRef, useState } from 'react'
import { t } from '../i18n'
import { aiApi, contentApi, errorMessage, tokenStore, voiceApi } from '../services/api'

/**
 * Voice layer (Milestone 3).
 * - useRecorder: microphone -> audio Blob, with a live input level and automatic stop after a pause in speech.
 * - useSpeaker: text -> speech. Uses the server's neural voice (natural in all six languages) and falls back to the
 *   browser's built-in voices. Audio is cached per text, so replaying is instant and free.
 */

export const SPEECH_LANG = { en: 'en-IN', te: 'te-IN', hi: 'hi-IN', ta: 'ta-IN', kn: 'kn-IN', ml: 'ml-IN' }

const MAX_RECORDING_MS = 29000 // Sarvam transcribes up to 30 seconds per recording
const SILENCE_STOP_MS = 1800 // stop this long after the speaker goes quiet
const SPEECH_LEVEL = 0.06 // input level that counts as speech

function pickMimeType() {
  if (typeof MediaRecorder === 'undefined') return null
  return ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus']
    .find((type) => MediaRecorder.isTypeSupported?.(type)) || ''
}

/** Which side should turn speech into text: 'server' when the backend has Sarvam (better for Indian speech). */
let voiceConfig = null
export function getVoiceConfig() {
  if (!tokenStore.get()) return Promise.resolve({ voice_input: 'browser', voice_output: false })
  voiceConfig ||= aiApi.status().then(({ data }) => data).catch(() => { voiceConfig = null; return { voice_input: 'browser' } })
  return voiceConfig
}

export const recordingSupported = () =>
  typeof window !== 'undefined' && !!navigator.mediaDevices?.getUserMedia && typeof MediaRecorder !== 'undefined'

export function useRecorder() {
  const [state, setState] = useState('idle') // idle | recording
  const [level, setLevel] = useState(0)
  const [error, setError] = useState('')
  const refs = useRef({})

  const cleanup = useCallback(() => {
    const r = refs.current
    cancelAnimationFrame(r.raf)
    clearTimeout(r.timer)
    r.stream?.getTracks().forEach((track) => track.stop())
    r.audioCtx?.close().catch(() => {})
    refs.current = {}
    setLevel(0)
  }, [])

  useEffect(() => cleanup, [cleanup])

  const stop = useCallback(() => {
    const rec = refs.current.recorder
    if (rec && rec.state !== 'inactive') rec.stop()
  }, [])

  /** Records until stop() or a pause in speech; resolves with the audio Blob (null if nothing was recorded). */
  const record = useCallback(async () => {
    setError('')
    if (!recordingSupported()) { setError(t('voice.unsupported')); return null }
    let stream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true } })
    } catch (err) {
      setError(err?.name === 'NotAllowedError' ? t('voice.micDenied') : t('voice.micMissing'))
      return null
    }
    const mimeType = pickMimeType()
    const recorder = new MediaRecorder(stream, mimeType ? { mimeType } : undefined)
    const chunks = []
    const r = { stream, recorder, heard: false, lastLoud: performance.now() }
    refs.current = r

    // Live level meter + stop after a pause, so people can just talk and wait.
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext
      r.audioCtx = new AudioCtx()
      const analyser = r.audioCtx.createAnalyser()
      analyser.fftSize = 512
      r.audioCtx.createMediaStreamSource(stream).connect(analyser)
      const buf = new Float32Array(analyser.fftSize)
      const tick = () => {
        analyser.getFloatTimeDomainData(buf)
        const rms = Math.sqrt(buf.reduce((s, v) => s + v * v, 0) / buf.length)
        const lvl = Math.min(1, rms * 6)
        setLevel(lvl)
        const now = performance.now()
        if (lvl > SPEECH_LEVEL) { r.heard = true; r.lastLoud = now }
        if (r.heard && now - r.lastLoud > SILENCE_STOP_MS) { stop(); return }
        r.raf = requestAnimationFrame(tick)
      }
      r.raf = requestAnimationFrame(tick)
    } catch { /* level meter is optional */ }

    const done = new Promise((resolve) => {
      recorder.ondataavailable = (e) => { if (e.data?.size) chunks.push(e.data) }
      recorder.onstop = () => {
        const blob = chunks.length ? new Blob(chunks, { type: recorder.mimeType || mimeType || 'audio/webm' }) : null
        cleanup()
        setState('idle')
        resolve(blob && blob.size > 800 ? blob : null)
      }
    })
    r.timer = setTimeout(stop, MAX_RECORDING_MS)
    recorder.start(250)
    setState('recording')
    return done
  }, [cleanup, stop])

  return { state, level, error, setError, record, stop, supported: recordingSupported() }
}

const BrowserRecognition = typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null
let browserRecognitionBroken = false // set when the browser's recogniser fails (e.g. offline); then the server is used

/** Mic level only (for the orb animation while the browser recogniser listens). Returns a stop function. */
async function startLevelMeter(onLevel) {
  try {
    const stream = await navigator.mediaDevices.getUserMedia({ audio: true })
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    const ctx = new AudioCtx()
    const analyser = ctx.createAnalyser()
    analyser.fftSize = 512
    ctx.createMediaStreamSource(stream).connect(analyser)
    const buf = new Float32Array(analyser.fftSize)
    let raf
    const tick = () => {
      analyser.getFloatTimeDomainData(buf)
      onLevel(Math.min(1, Math.sqrt(buf.reduce((s, v) => s + v * v, 0) / buf.length) * 6))
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => { cancelAnimationFrame(raf); stream.getTracks().forEach((tr) => tr.stop()); ctx.close().catch(() => {}); onLevel(0) }
  } catch {
    return () => onLevel(0)
  }
}

export const AUTO_LANGUAGE = 'auto'
let serverAutoBroken = false // set when the server cannot transcribe; auto mode then listens in the browser

/**
 * Speech -> text. Uses the browser's own recogniser when there is one (Chrome, Edge, most Android phones: free, and
 * shows words while you speak); otherwise records and sends the audio to the server for transcription.
 *
 * language = 'auto' recognises which language is spoken. That needs the server (a browser recogniser only listens
 * for one fixed language), so the recording goes to the server; without server voice it listens in `fallback`.
 * Returns { listening, transcribing, interim, level, error, listen, listenDetailed, stop, supported }.
 * listen() resolves with the text; listenDetailed() with { text, language } (the language that was spoken).
 */
export function useVoiceInput(language, fallback = 'en') {
  const recorder = useRecorder()
  const [transcribing, setTranscribing] = useState(false)
  const [browserListening, setBrowserListening] = useState(false)
  const [interim, setInterim] = useState('')
  const [level, setLevel] = useState(0)
  const [browserError, setBrowserError] = useState('')
  const recognition = useRef(null)

  useEffect(() => () => recognition.current?.abort(), [])

  const auto = language === AUTO_LANGUAGE
  const fixedLanguage = auto ? fallback : language // the language a single-language recogniser listens for

  const listenInBrowser = useCallback(() => new Promise((resolve) => {
    const rec = new BrowserRecognition()
    recognition.current = rec
    rec.lang = SPEECH_LANG[fixedLanguage] || 'en-IN'
    rec.interimResults = true
    rec.continuous = false
    rec.maxAlternatives = 1
    let finalText = ''
    let failed = null
    let stopMeter = () => {}
    startLevelMeter(setLevel).then((stop) => { stopMeter = stop })
    rec.onresult = (e) => {
      let text = ''
      for (let i = 0; i < e.results.length; i++) text += e.results[i][0].transcript
      if (e.results[e.results.length - 1].isFinal) finalText = text
      setInterim(text)
    }
    rec.onerror = (e) => { failed = e.error }
    rec.onend = () => {
      stopMeter()
      setBrowserListening(false)
      recognition.current = null
      const text = (finalText || '').trim()
      if (failed === 'not-allowed' || failed === 'service-not-allowed') setBrowserError(t('voice.micDenied'))
      else if (failed === 'network' || failed === 'language-not-supported') { browserRecognitionBroken = true; resolve(null); return }
      else if (!text && failed !== 'aborted') setBrowserError(t('voice.notHeard'))
      resolve(text)
    }
    setInterim('')
    setBrowserError('')
    setBrowserListening(true)
    try { rec.start() } catch { setBrowserListening(false); stopMeter(); resolve(null) }
  }), [fixedLanguage])

  const listenWithServer = useCallback(async (lang) => {
    const blob = await recorder.record()
    if (!blob) return { text: '', language: lang }
    setTranscribing(true)
    try {
      const { data } = await voiceApi.transcribe(blob, lang, fallback)
      if (!data.text) recorder.setError(t('voice.notHeard'))
      return { text: data.text || '', language: data.language || fixedLanguage }
    } catch (err) {
      if (lang === AUTO_LANGUAGE && err?.response?.status === 503 && BrowserRecognition && !browserRecognitionBroken) {
        serverAutoBroken = true // no server voice: next time listen in the browser instead
      }
      recorder.setError(errorMessage(err, t('voice.transcribeFailed')))
      return { text: '', language: fixedLanguage }
    } finally {
      setTranscribing(false)
    }
  }, [recorder, fallback, fixedLanguage])

  const listenDetailed = useCallback(async () => {
    const config = await getVoiceConfig()
    const serverCanListen = recorder.supported && config.voice_provider && config.voice_provider !== 'none'
    // Automatic language: only the server can tell which language was spoken.
    if (auto && serverCanListen && !serverAutoBroken) return listenWithServer(AUTO_LANGUAGE)
    if (config.voice_input === 'server' && recorder.supported) return listenWithServer(fixedLanguage)
    if (BrowserRecognition && !browserRecognitionBroken) {
      const text = await listenInBrowser()
      if (text !== null) return { text, language: fixedLanguage }
    }
    return listenWithServer(fixedLanguage)
  }, [auto, fixedLanguage, listenInBrowser, listenWithServer, recorder.supported])

  const listen = useCallback(async () => (await listenDetailed()).text, [listenDetailed])

  const stop = useCallback(() => { recognition.current?.stop(); recorder.stop() }, [recorder])

  return {
    listening: browserListening || recorder.state === 'recording', transcribing, interim: browserListening ? interim : '',
    level: browserListening ? level : recorder.level, error: browserError || recorder.error,
    clearError: () => { setBrowserError(''); recorder.setError('') }, listen, listenDetailed, stop,
    supported: !!BrowserRecognition || recorder.supported,
  }
}

// ------------------------------------------------------------------ speaking
const audioCache = new Map() // `${lang}:${text}` -> object URL
let current = null // the one thing speaking right now: { audio?, id, onEnd }

function stopCurrent() {
  if (!current) return
  current.audio?.pause()
  if (typeof window !== 'undefined') window.speechSynthesis?.cancel()
  const { onEnd } = current
  current = null
  onEnd?.()
}

function browserVoice(language) {
  const voices = window.speechSynthesis?.getVoices() || []
  return voices.find((v) => v.lang === SPEECH_LANG[language]) || voices.find((v) => v.lang?.toLowerCase().startsWith(language)) || null
}

function speakWithBrowser(text, language, onEnd) {
  const synth = window.speechSynthesis
  if (!synth) return false
  const voice = browserVoice(language)
  if (!voice && language !== 'en') return false
  const u = new SpeechSynthesisUtterance(text)
  u.voice = voice
  u.lang = voice?.lang || SPEECH_LANG[language]
  u.rate = 0.92
  u.onend = u.onerror = onEnd
  synth.cancel()
  synth.speak(u)
  return true
}

/** speak(text, language, id) reads text aloud; `speakingId` / `loadingId` tell buttons which item is active. */
export function useSpeaker({ server = true } = {}) {
  const [speakingId, setSpeakingId] = useState(null)
  const [loadingId, setLoadingId] = useState(null)
  const [error, setError] = useState('')
  const [errorId, setErrorId] = useState(null)
  const mine = useRef(new Set())

  useEffect(() => () => { if (current && mine.current.has(current.id)) stopCurrent() }, [])

  const stop = useCallback(() => { stopCurrent(); setSpeakingId(null); setLoadingId(null) }, [])

  /** speak(text, language, id, { contentId }): with contentId the server reads that published article (works for guests). */
  const speak = useCallback(async (text, language, id = text, { contentId } = {}) => {
    if (!text?.trim()) return
    if (current?.id === id) { stop(); return } // tapping again stops
    stopCurrent()
    setError('')
    setErrorId(null)
    mine.current.add(id)
    const onEnd = () => setSpeakingId((s) => (s === id ? null : s))
    const key = contentId ? `content:${contentId}` : `${language}:${text}`

    if (server || contentId) {
      try {
        let url = audioCache.get(key)
        if (!url) {
          setLoadingId(id)
          const { data } = contentId ? await contentApi.audio(contentId) : await voiceApi.speak(text.slice(0, 2500), language)
          url = URL.createObjectURL(data)
          audioCache.set(key, url)
          if (audioCache.size > 40) { const [oldKey, oldUrl] = audioCache.entries().next().value; URL.revokeObjectURL(oldUrl); audioCache.delete(oldKey) }
        }
        setLoadingId(null)
        const audio = new Audio(url)
        current = { audio, id, onEnd }
        audio.onended = () => { if (current?.id === id) current = null; onEnd() }
        setSpeakingId(id)
        await audio.play()
        return
      } catch {
        setLoadingId(null) // fall back to the browser voice below
      }
    }
    current = { id, onEnd }
    if (speakWithBrowser(text, language, () => { if (current?.id === id) current = null; onEnd() })) setSpeakingId(id)
    else {
      current = null
      setSpeakingId(null)
      setError(server ? t('voice.noVoice') : t('voice.loginToListen'))
      setErrorId(id)
    }
  }, [server, stop])

  return { speak, stop, speakingId, loadingId, error, errorId }
}

/** A soft two-note chime for reminders (no audio file needed). */
export function playChime() {
  try {
    const AudioCtx = window.AudioContext || window.webkitAudioContext
    const ctx = new AudioCtx()
    ;[[660, 0], [880, 0.22]].forEach(([freq, at]) => {
      const osc = ctx.createOscillator()
      const gain = ctx.createGain()
      osc.type = 'sine'
      osc.frequency.value = freq
      gain.gain.setValueAtTime(0, ctx.currentTime + at)
      gain.gain.linearRampToValueAtTime(0.12, ctx.currentTime + at + 0.04)
      gain.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + at + 0.9)
      osc.connect(gain).connect(ctx.destination)
      osc.start(ctx.currentTime + at)
      osc.stop(ctx.currentTime + at + 1)
    })
    setTimeout(() => ctx.close().catch(() => {}), 1600)
  } catch { /* audio blocked until the user interacts with the page */ }
}

// ------------------------------------------------------------------ buttons
/** Small mic button for text boxes: records, transcribes and hands the text to onText. */
export function MicButton({ language, onText, disabled, className = '' }) {
  const voice = useVoiceInput(language)
  if (!voice.supported) return null
  const busy = voice.transcribing
  const onClick = async () => {
    if (voice.listening) { voice.stop(); return }
    const text = await voice.listen()
    if (text) onText(text)
  }
  return (
    <span className="relative inline-flex">
      <button type="button" onClick={onClick} disabled={disabled || busy}
        aria-label={voice.listening ? t('voice.stopListening') : t('voice.speak')} title={voice.error || t('voice.speak')}
        aria-pressed={voice.listening}
        className={`relative flex h-11 w-11 shrink-0 items-center justify-center rounded-2xl border transition ${voice.listening
          ? 'border-red-300 bg-red-50 text-red-700' : 'border-slate-300 bg-surface text-slate-600 hover:border-brand-300 hover:text-brand-700'} ${className}`}>
        {voice.listening && (
          <span className="pointer-events-none absolute inset-0 rounded-2xl ring-4 ring-red-200 transition-transform"
            style={{ transform: `scale(${1 + voice.level * 0.35})` }} aria-hidden="true" />
        )}
        {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : voice.listening ? <Square className="h-4 w-4" /> : <Mic className="h-5 w-5" />}
      </button>
      {voice.error && (
        <span role="alert" className="absolute bottom-full right-0 mb-2 w-56 rounded-xl border border-red-200 bg-red-50 px-3 py-2 text-xs text-red-800 shadow">
          {voice.error}
          <button type="button" className="ml-2 font-semibold underline" onClick={voice.clearError}>{t('voice.ok')}</button>
        </span>
      )}
    </span>
  )
}

/** Icon button that reads `text` aloud with a shared speaker. */
export function SpeakButton({ speaker, text, language, id, label, contentId, className = '' }) {
  const active = speaker.speakingId === id
  const loading = speaker.loadingId === id
  const failed = speaker.errorId === id
  return (
    <span className="inline-flex flex-wrap items-center gap-2">
    <button type="button" onClick={() => speaker.speak(text, language, id, { contentId })} aria-pressed={active}
      aria-label={active ? t('voice.stopSpeaking') : (label || t('voice.listen'))} title={active ? t('voice.stopSpeaking') : (label || t('voice.listen'))}
      className={`inline-flex items-center gap-1.5 rounded-full border-2 border-ink px-3 py-1 font-display text-sm font-bold text-on-accent shadow-[2px_2px_0_0_var(--color-shadow)] transition hover:brightness-95 ${active
        ? 'bg-leaf' : 'bg-marigold-400'} ${className}`}>
      {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : active ? <Square className="h-3.5 w-3.5" /> : <Volume2 className="h-3.5 w-3.5" />}
      {label && <span>{active ? t('voice.stopSpeaking') : label}</span>}
    </button>
    {failed && <span role="status" className="text-xs text-slate-500">{speaker.error}</span>}
    </span>
  )
}
