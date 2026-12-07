import {
  Ambulance, X, Baby, Bone, Brain, Check, ChevronDown, Copy, Dog, Droplet, ExternalLink, Flame, HeartPulse, Hospital, Loader2,
  LocateFixed, MapPin, MessageSquareText, Navigation, Phone, PhoneCall, Pill, ShieldAlert, Siren, Skull, Sun, Users, Wind,
  Zap,
} from 'lucide-react'
import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Alert } from '../components/ui'
import { SpeakButton, useSpeaker } from '../components/voice'
import { useAuth } from '../context/AuthContext'
import { useAsync } from '../hooks/useAsync'
import { currentLanguage, t } from '../i18n'
import { emergencyApi, errorMessage } from '../services/api'

/** National numbers (India). 102 and 104 are run by most, not all, states. */
const HELPLINES = [
  { number: '108', key: 'ambulance', icon: Ambulance, primary: true },
  { number: '112', key: 'emergency', icon: Siren },
  { number: '102', key: 'mother', icon: Baby },
  { number: '104', key: 'health', icon: HeartPulse },
  { number: '1098', key: 'child', icon: Users },
  { number: '181', key: 'women', icon: ShieldAlert },
  { number: '14416', key: 'mind', icon: Brain },
  { number: '101', key: 'fire', icon: Flame },
]

/** First-aid guides: number of "do" and "don't" lines for each (text lives in i18n: fa.<key>.do.N / fa.<key>.dont.N). */
const GUIDES = [
  { key: 'heartAttack', icon: HeartPulse, do: 5, dont: 3 },
  { key: 'stroke', icon: Brain, do: 5, dont: 3 },
  { key: 'unconscious', icon: Wind, do: 6, dont: 2 },
  { key: 'bleeding', icon: Droplet, do: 5, dont: 3 },
  { key: 'choking', icon: Wind, do: 5, dont: 2 },
  { key: 'burns', icon: Flame, do: 5, dont: 4 },
  { key: 'snakebite', icon: ShieldAlert, do: 6, dont: 5 },
  { key: 'fits', icon: Zap, do: 5, dont: 3 },
  { key: 'heatstroke', icon: Sun, do: 5, dont: 2 },
  { key: 'poisoning', icon: Skull, do: 5, dont: 3 },
  { key: 'fracture', icon: Bone, do: 4, dont: 3 },
  { key: 'dogBite', icon: Dog, do: 4, dont: 3 },
]

const range = (n) => Array.from({ length: n }, (_, i) => i + 1)

function useLocation() {
  const [state, setState] = useState({ status: 'idle', coords: null, error: '' })
  const locate = () => new Promise((resolve) => {
    if (!navigator.geolocation) { setState({ status: 'error', coords: null, error: t('emergency.noGeolocation') }); resolve(null); return }
    setState((s) => ({ ...s, status: 'loading', error: '' }))
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = { latitude: pos.coords.latitude, longitude: pos.coords.longitude, accuracy_m: Math.round(pos.coords.accuracy) }
        setState({ status: 'ok', coords, error: '' })
        resolve(coords)
      },
      (err) => {
        setState({ status: 'error', coords: null, error: err.code === 1 ? t('emergency.locationDenied') : t('emergency.locationFailed') })
        resolve(null)
      },
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 60000 },
    )
  })
  return { ...state, locate }
}

export default function Emergency() {
  const { user } = useAuth()
  const location = useLocation()
  const speaker = useSpeaker({ server: !!user })

  return (
    <div className="space-y-12">
      <div>
        <span className="eyebrow">{t('emergency.badge')}</span>
        <h1 className="mt-3 text-4xl sm:text-5xl">{t('emergency.heading')}</h1>
        <p className="mt-2 max-w-2xl text-lg text-slate-600">{t('emergency.subtitle')}</p>
      </div>

      {/* ------------------------------------------------------------ call now */}
      <a href="tel:108" className="outlined press flex items-center gap-5 bg-red-600 p-6 text-white sm:p-8" aria-label={t('emergency.call108')}>
        <span className="flex h-20 w-20 shrink-0 items-center justify-center rounded-full border-2 border-ink bg-white text-red-600">
          <Ambulance className="h-10 w-10" />
        </span>
        <span className="min-w-0">
          <span className="block font-display text-3xl font-extrabold leading-tight sm:text-5xl">{t('emergency.callBanner')}</span>
          <span className="mt-1 block text-lg text-white/90">{t('emergency.callBannerText')}</span>
        </span>
      </a>

      {/* ------------------------------------------------------------ helplines */}
      <section>
        <h2 className="text-2xl sm:text-3xl">{t('emergency.helplinesTitle')}</h2>
        <p className="mb-4 text-slate-600">{t('emergency.helplinesNote')}</p>
        <div className="grid grid-cols-2 gap-4 md:grid-cols-3 xl:grid-cols-4">
          {HELPLINES.filter((h) => !h.primary).map(({ number, key }, i) => (
            <a key={number} href={`tel:${number}`} className={`tile flex-col items-start gap-1 p-4 text-on-pastel ${PASTELS[i % PASTELS.length]}`}>
              <span className="flex items-center gap-2 font-display text-3xl font-extrabold leading-none"><Phone className="h-6 w-6" />{number}</span>
              <span className="font-display text-lg font-bold leading-tight">{t(`emergency.line.${key}`)}</span>
              <span className="text-sm">{t(`emergency.lineText.${key}`)}</span>
            </a>
          ))}
        </div>
      </section>

      <div className="grid items-start gap-6 lg:grid-cols-2">
        <AlertFamily user={user} location={location} />
        <OperatorCard location={location} />
      </div>

      {/* ------------------------------------------------------------ first aid */}
      <section>
        <h2 className="text-2xl sm:text-3xl">{t('fa.title')}</h2>
        <p className="mb-4 text-slate-600">{t('fa.subtitle')}</p>
        <div className="card divide-y-2 divide-dashed divide-slate-300 px-5 py-1 sm:px-6">
          {GUIDES.map((g, i) => <FirstAidRow key={g.key} guide={g} speaker={speaker} defaultOpen={i === 0} />)}
        </div>
        <p className="mt-3 text-xs text-slate-500">{t('fa.disclaimer')}</p>
      </section>

      <NearbyFacilities location={location} />

      {user?.role === 'PATIENT' && <MyContacts />}

      <ul className="grid gap-x-6 gap-y-2 rounded-[1.25rem] border-2 border-dashed border-slate-300 p-5 text-slate-700 sm:grid-cols-2">
        {range(6).map((i) => <li key={i} className="flex gap-2"><Siren className="mt-1 h-4 w-4 shrink-0 text-red-600" />{t(`emergency.sign.${i}`)}</li>)}
      </ul>
    </div>
  )
}

const PASTELS = ['bg-rose', 'bg-sky', 'bg-sun', 'bg-leaf', 'bg-clay']

function AlertFamily({ user, location }) {
  const [state, setState] = useState({ status: 'idle', result: null, error: '' })
  const isPatient = user?.role === 'PATIENT'

  const send = async () => {
    if (!window.confirm(t('emergency.alertConfirm'))) return
    setState({ status: 'sending', result: null, error: '' })
    const coords = location.coords || await location.locate()
    try {
      const { data } = await emergencyApi.alert(coords || {})
      setState({ status: 'done', result: data, error: '' })
    } catch (err) {
      setState({ status: 'error', result: null, error: errorMessage(err) })
    }
  }

  return (
    <section className="card p-6">
      <h2 className="flex items-center gap-2 text-xl font-semibold"><MessageSquareText className="h-5 w-5 text-brand-600" />{t('emergency.alertTitle')}</h2>
      <p className="mt-1 text-sm text-slate-600">{t('emergency.alertText')}</p>
      {!isPatient ? (
        <div className="mt-4 rounded-2xl bg-slate-50 p-4 text-sm text-slate-600">
          {user ? t('emergency.alertPatientsOnly') : (
            <>{t('emergency.alertLogin')} <Link to="/login" className="font-semibold text-brand-700 hover:underline">{t('nav.login')}</Link></>
          )}
        </div>
      ) : (
        <>
          <button type="button" onClick={send} disabled={state.status === 'sending'}
            className="btn mt-4 w-full bg-red-600 py-3 text-base text-white hover:bg-red-500">
            {state.status === 'sending' ? <Loader2 className="h-5 w-5 animate-spin" /> : <Siren className="h-5 w-5" />}{t('emergency.alertButton')}
          </button>
          {state.status === 'done' && (
            <div className="mt-4 space-y-2 animate-rise">
              {state.result.recipients.map((r) => (
                <p key={r.phone} className={`flex items-center gap-2 text-sm ${r.sent ? 'text-emerald-800' : 'text-red-700'}`}>
                  {r.sent ? <Check className="h-4 w-4" /> : <ShieldAlert className="h-4 w-4" />}
                  {t(r.sent ? 'emergency.sentTo' : 'emergency.notSentTo', { name: r.name })}
                  <a href={`tel:${r.phone}`} className="ml-auto inline-flex items-center gap-1 font-semibold text-brand-700"><Phone className="h-3.5 w-3.5" />{t('emergency.call')}</a>
                </p>
              ))}
              {!state.result.location_link && <p className="text-xs text-slate-500">{t('emergency.sentWithoutLocation')}</p>}
            </div>
          )}
          <Alert type="error" className="mt-4">{state.error}</Alert>
          <p className="mt-3 text-xs text-slate-500">
            {t('emergency.alertNote')} <Link to="/medications#caregivers" className="font-semibold text-brand-700 hover:underline">{t('emergency.manageContacts')}</Link>
          </p>
        </>
      )}
    </section>
  )
}

function OperatorCard({ location }) {
  const [copied, setCopied] = useState(false)
  const c = location.coords
  const text = c ? `${c.latitude.toFixed(5)}, ${c.longitude.toFixed(5)}` : ''
  const link = c ? `https://maps.google.com/?q=${c.latitude.toFixed(5)},${c.longitude.toFixed(5)}` : ''
  const copy = async () => { try { await navigator.clipboard.writeText(link); setCopied(true); setTimeout(() => setCopied(false), 2000) } catch { /* blocked */ } }
  return (
    <section className="card p-6">
      <h2 className="flex items-center gap-2 text-xl font-semibold"><Ambulance className="h-5 w-5 text-brand-600" />{t('emergency.operatorTitle')}</h2>
      <ol className="mt-3 space-y-2">
        {range(5).map((i) => (
          <li key={i} className="flex gap-3 text-sm text-slate-700">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-brand-50 text-xs font-bold text-brand-800">{i}</span>{t(`emergency.operator.${i}`)}
          </li>
        ))}
      </ol>
      <div className="mt-4 rounded-2xl bg-slate-50 p-4">
        {c ? (
          <div className="flex flex-wrap items-center gap-3">
            <MapPin className="h-5 w-5 text-brand-700" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-slate-900">{text}</p>
              <p className="text-xs text-slate-500">{t('emergency.accuracy', { m: c.accuracy_m })}</p>
            </div>
            <button type="button" className="btn-secondary px-3 py-1.5 text-xs" onClick={copy}>{copied ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}{copied ? t('ai.copied') : t('emergency.copyLink')}</button>
            <a className="btn-secondary px-3 py-1.5 text-xs" href={`sms:?&body=${encodeURIComponent(`${t('emergency.shareText')} ${link}`)}`}><MessageSquareText className="h-3.5 w-3.5" />{t('emergency.shareSms')}</a>
          </div>
        ) : (
          <button type="button" className="btn-secondary w-full" onClick={location.locate} disabled={location.status === 'loading'}>
            {location.status === 'loading' ? <Loader2 className="h-4 w-4 animate-spin" /> : <LocateFixed className="h-4 w-4" />}{t('emergency.findMyLocation')}
          </button>
        )}
        {location.error && <p className="mt-2 text-xs text-red-700">{location.error}</p>}
      </div>
    </section>
  )
}

function MyContacts() {
  const contacts = useAsync(() => emergencyApi.contacts(), [])
  const d = contacts.data
  if (!d) return null
  const people = [
    ...(d.emergency_contact_phone ? [{ name: d.emergency_contact_name || t('emergency.emergencyContact'), relation: t('emergency.emergencyContact'), phone: d.emergency_contact_phone }] : []),
    ...d.caregivers.filter((c) => c.phone !== d.emergency_contact_phone),
  ]
  return (
    <section>
      <h2 className="mb-4 text-2xl sm:text-3xl">{t('emergency.myContacts')}</h2>
      {people.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-slate-300 p-5 text-sm text-slate-600">
          {t('emergency.noContacts')} <Link to="/medications#caregivers" className="font-semibold text-brand-700 hover:underline">{t('emergency.manageContacts')}</Link>
        </p>
      ) : (
        <div className="grid gap-4 sm:grid-cols-2">
          {people.map((p) => (
            <a key={p.phone} href={`tel:${p.phone}`} className="tile bg-sun p-4 text-on-pastel">
              <span className="min-w-0 flex-1">
                <span className="block truncate font-display text-lg font-bold">{p.name}</span>
                <span className="block truncate text-sm">{[p.relation, p.phone].filter(Boolean).join(' · ')}</span>
              </span>
              <span className="icon-ring h-12 w-12"><Phone className="h-5 w-5" /></span>
            </a>
          ))}
        </div>
      )}
    </section>
  )
}

// ------------------------------------------------------------------ nearby facilities (OpenStreetMap)
const KINDS = { hospital: Hospital, clinic: HeartPulse, doctors: HeartPulse, pharmacy: Pill, health_post: HeartPulse }

function distanceKm(a, b) {
  const rad = (x) => (x * Math.PI) / 180
  const dLat = rad(b.lat - a.lat)
  const dLon = rad(b.lon - a.lon)
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(rad(a.lat)) * Math.cos(rad(b.lat)) * Math.sin(dLon / 2) ** 2
  return 12742 * Math.asin(Math.sqrt(h))
}

async function searchFacilities(lat, lon, radius) {
  const query = `[out:json][timeout:25];(
    nwr["amenity"~"^(hospital|clinic|doctors|pharmacy)$"](around:${radius},${lat},${lon});
    nwr["healthcare"~"^(hospital|clinic|centre|health_post)$"](around:${radius},${lat},${lon});
  );out center tags 80;`
  const res = await fetch('https://overpass-api.de/api/interpreter', { method: 'POST', body: new URLSearchParams({ data: query }) })
  if (!res.ok) throw new Error('overpass')
  const json = await res.json()
  const seen = new Set()
  return json.elements.map((el) => {
    const tags = el.tags || {}
    const p = { lat: el.lat ?? el.center?.lat, lon: el.lon ?? el.center?.lon }
    const kind = tags.amenity || tags.healthcare || 'clinic'
    return {
      id: `${el.type}${el.id}`, ...p, kind: KINDS[kind] ? kind : 'clinic',
      name: tags[`name:${currentLanguage()}`] || tags.name || tags['name:en'] || '',
      phone: tags.phone || tags['contact:phone'] || '', emergency: tags.emergency === 'yes', hours: tags.opening_hours || '',
      distance: distanceKm({ lat, lon }, p),
    }
  }).filter((f) => f.lat && f.name && !seen.has(f.name + f.kind) && seen.add(f.name + f.kind))
    .sort((a, b) => (a.kind === 'pharmacy') - (b.kind === 'pharmacy') || a.distance - b.distance)
}

function NearbyFacilities({ location }) {
  const [state, setState] = useState({ status: 'idle', items: [], error: '' })
  const [filter, setFilter] = useState('care')

  const find = async () => {
    const coords = location.coords || await location.locate()
    if (!coords) return
    setState({ status: 'loading', items: [], error: '' })
    try {
      let items = await searchFacilities(coords.latitude, coords.longitude, 10000)
      if (items.filter((f) => f.kind !== 'pharmacy').length < 3) items = await searchFacilities(coords.latitude, coords.longitude, 30000)
      setState({ status: 'done', items, error: '' })
    } catch {
      setState({ status: 'error', items: [], error: t('emergency.nearbyFailed') })
    }
  }

  const c = location.coords
  const shown = state.items.filter((f) => (filter === 'pharmacy' ? f.kind === 'pharmacy' : f.kind !== 'pharmacy')).slice(0, 12)
  const mapsSearch = c ? `https://www.google.com/maps/search/hospital/@${c.latitude},${c.longitude},13z` : 'https://www.google.com/maps/search/hospital+near+me'

  return (
    <section>
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-2xl sm:text-3xl">{t('emergency.nearbyTitle')}</h2>
          <p className="text-sm text-slate-500">{t('emergency.nearbySubtitle')}</p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button type="button" className="btn-primary" onClick={find} disabled={state.status === 'loading' || location.status === 'loading'}>
            {state.status === 'loading' || location.status === 'loading' ? <Loader2 className="h-4 w-4 animate-spin" /> : <LocateFixed className="h-4 w-4" />}
            {state.status === 'done' ? t('emergency.searchAgain') : t('emergency.findNearby')}
          </button>
          <a href={mapsSearch} target="_blank" rel="noreferrer" className="btn-secondary"><ExternalLink className="h-4 w-4" />{t('emergency.openMaps')}</a>
        </div>
      </div>
      {location.error && state.status === 'idle' && <Alert type="warning">{location.error}</Alert>}
      <Alert type="warning">{state.error}</Alert>

      {state.status === 'done' && (
        <div className="grid gap-5 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]">
          <div className="min-w-0">
            <div className="mb-3 inline-flex rounded-2xl bg-slate-100 p-1" role="tablist">
              {[['care', 'emergency.filterCare'], ['pharmacy', 'emergency.filterPharmacy']].map(([key, label]) => (
                <button key={key} role="tab" aria-selected={filter === key} onClick={() => setFilter(key)}
                  className={`rounded-xl px-3 py-1.5 text-sm font-semibold transition ${filter === key ? 'bg-surface text-slate-900 shadow-sm' : 'text-slate-600'}`}>
                  {t(label)}
                </button>
              ))}
            </div>
            {shown.length === 0 ? <p className="rounded-2xl border border-dashed border-slate-300 p-5 text-sm text-slate-600">{t('emergency.nearbyNone')}</p> : (
              <ul className="space-y-2">
                {shown.map((f) => {
                  const Icon = KINDS[f.kind]
                  return (
                    <li key={f.id} className="card flex flex-wrap items-center gap-3 p-4">
                      <div className="min-w-0 flex-1 space-y-1.5">
                        <div className="flex flex-wrap gap-1.5 text-xs font-bold">
                          <span className="rounded-full border-2 border-ink bg-leaf px-2 py-0.5 text-on-pastel"><Icon className="mr-1 inline h-3 w-3" />{t(`emergency.kind.${f.kind}`)}</span>
                          <span className="rounded-full border-2 border-ink px-2 py-0.5">{t('emergency.km', { km: f.distance < 10 ? f.distance.toFixed(1) : Math.round(f.distance) })}</span>
                          {f.emergency && <span className="rounded-full border-2 border-ink bg-rose px-2 py-0.5 text-on-pastel">{t('emergency.hasEmergency')}</span>}
                        </div>
                        <p className="truncate font-display text-lg font-bold">{f.name}</p>
                      </div>
                      <div className="flex gap-1.5">
                        {f.phone && <a href={`tel:${f.phone.split(/[;,]/)[0].trim()}`} className="btn-accent px-3 py-1.5 text-xs"><Phone className="h-3.5 w-3.5" />{t('emergency.call')}</a>}
                        <a href={`https://www.google.com/maps/dir/?api=1&destination=${f.lat},${f.lon}`} target="_blank" rel="noreferrer" className="btn-secondary px-3 py-1.5 text-xs">
                          <Navigation className="h-3.5 w-3.5" />{t('emergency.directions')}
                        </a>
                      </div>
                    </li>
                  )
                })}
              </ul>
            )}
          </div>
          {c && (
            <div className="card overflow-hidden p-0">
              <iframe title={t('emergency.mapTitle')} className="h-80 w-full lg:h-full lg:min-h-96" loading="lazy"
                src={`https://www.openstreetmap.org/export/embed.html?bbox=${c.longitude - 0.08},${c.latitude - 0.06},${c.longitude + 0.08},${c.latitude + 0.06}&layer=mapnik&marker=${c.latitude},${c.longitude}`} />
            </div>
          )}
        </div>
      )}
      <p className="mt-3 text-xs text-slate-500">{t('emergency.nearbyPrivacy')}</p>
    </section>
  )
}

function FirstAidRow({ guide, speaker, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen)
  const Icon = guide.icon
  const k = `fa.${guide.key}`
  const steps = range(guide.do).map((i) => t(`${k}.do.${i}`))
  const donts = range(guide.dont).map((i) => t(`${k}.dont.${i}`))
  const spoken = [t(`${k}.title`), t(`${k}.when`), ...steps, t('fa.dontTitle'), ...donts].join('. ')
  return (
    <article>
      <button type="button" onClick={() => setOpen((v) => !v)} aria-expanded={open} className="flex w-full items-center gap-3 py-4 text-left">
        <Icon className="h-5 w-5 shrink-0 text-red-600" />
        <span className="min-w-0 flex-1">
          <span className="block font-display text-lg font-bold leading-tight">{t(`${k}.title`)}</span>
          {!open && <span className="block truncate text-sm text-slate-600">{t(`${k}.when`)}</span>}
        </span>
        <ChevronDown className={`h-5 w-5 shrink-0 transition ${open ? 'rotate-180' : ''}`} />
      </button>
      {open && (
        <div className="space-y-4 pb-5 pl-8 animate-fade">
          <p className="text-slate-700">{t(`${k}.when`)}</p>
          <a href="tel:108" className="inline-flex items-center gap-2 rounded-full border-2 border-ink bg-rose px-4 py-1.5 font-display font-bold text-on-pastel">
            <PhoneCall className="h-4 w-4" />{t(`${k}.call`)}
          </a>
          <ol className="space-y-2.5">
            {steps.map((s, i) => (
              <li key={i} className="flex items-start gap-3">
                <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full border-2 border-ink bg-marigold-400 font-display text-sm font-extrabold text-on-accent">{i + 1}</span>
                <span className="pt-0.5">{s}</span>
              </li>
            ))}
          </ol>
          <div>
            <h3 className="mb-2 font-display text-base font-bold text-red-700">{t('fa.dontTitle')}</h3>
            <ul className="space-y-1.5">
              {donts.map((s, i) => <li key={i} className="flex gap-2"><X className="mt-1 h-4 w-4 shrink-0 text-red-600" />{s}</li>)}
            </ul>
          </div>
          <SpeakButton speaker={speaker} text={spoken} language={currentLanguage()} id={k} label={t('fa.readAloud')} />
        </div>
      )}
    </article>
  )
}
