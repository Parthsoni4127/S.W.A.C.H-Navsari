import { lazy, Suspense, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import './App.css'
import BrandLogo from './components/BrandLogo'
import {
  SpecializedComplaintForm,
  type FormVariant,
  type SpecializedSubmitPayload,
  type WorkflowMeta,
} from './components/ActionForms'
import type { AssistantActionType, MascotSignal } from './components/SwachAssistant'
import type { DashboardRole } from './components/RoleDashboards'
import {
  type DetectedLocation,
  type LocalityRecord,
  type WardRecord,
} from './data/navsariLocations'
import {
  apiBase,
  fetchLocalitiesFromApi,
  fetchWardsFromApi,
  readStoredLocalities,
  readStoredWards,
} from './utils/locationService'

const MapView = lazy(() => import('./MapView'))
const RoleDashboards = lazy(() => import('./components/RoleDashboards'))
const SwachAssistant = lazy(() => import('./components/SwachAssistant'))

type Theme = 'light' | 'dark'
type Report = {
  id: string
  category: string
  area: string
  details: string
  status: string
  date: string
  image?: string
  afterImage?: string
  source?: string
  location?: string
  voiceNoteName?: string
  voiceNoteData?: string
  latitude?: number | null
  longitude?: number | null
  address?: string | null
  locality?: string | null
  localityId?: number | null
  wardId?: number | null
  wardNumber?: number | null
  wardName?: string | null
  detectionMethod?: string | null
  gpsAccuracy?: number | null
  pincode?: string | null
}
type Modal = 'login' | 'report' | 'track' | 'activity' | 'feedback' | null
type QrDetector = { detect: (source: CanvasImageSource) => Promise<{ rawValue: string }[]> }
type QrDetectorConstructor = new (options: { formats: string[] }) => QrDetector

const roleOptions: DashboardRole[] = ['Citizen', 'Officer', 'Sanitation Worker', 'Municipal Admin']
const storageKey = 'swach-navsari-demo-reports'
const workflowStorageKey = 'swach-navsari-workflow-meta-v1'
const themeStorageKey = 'swach-navsari-theme'

const initialReports: Report[] = [
  { id: 'SW-2048', category: 'Overflowing bin', area: 'Lunsikui', locality: 'Lunsikui', latitude: 20.9458, longitude: 72.9185, address: 'Lunsikui, Navsari, Gujarat 396445', detectionMethod: 'sample_reference', status: 'Crew assigned', details: 'Community report · example record', date: 'Today, 9:40 AM' },
  { id: 'SW-2052', category: 'Street litter', area: 'Lunsikui', locality: 'Lunsikui', latitude: 20.9458, longitude: 72.9185, address: 'Lunsikui, Navsari, Gujarat 396445', detectionMethod: 'sample_reference', status: 'Received (demo)', details: 'Community report · example record', date: 'Today, 8:10 AM' },
  { id: 'SW-2055', category: 'Missed collection', area: 'Lunsikui', locality: 'Lunsikui', latitude: 20.9458, longitude: 72.9185, address: 'Lunsikui, Navsari, Gujarat 396445', detectionMethod: 'sample_reference', status: 'In progress', details: 'Community report · example record', date: 'Today, 7:35 AM' },
  { id: 'SW-2039', category: 'Street litter', area: 'Grid Road', locality: 'Grid Road', latitude: 20.9382, longitude: 72.9262, address: 'Grid Road, Navsari, Gujarat 396445', detectionMethod: 'sample_reference', status: 'In progress', details: 'Community report · example record', date: 'Yesterday, 4:15 PM' },
  { id: 'SW-2041', category: 'Overflowing bin', area: 'Grid Road', locality: 'Grid Road', latitude: 20.9382, longitude: 72.9262, address: 'Grid Road, Navsari, Gujarat 396445', detectionMethod: 'sample_reference', status: 'Received (demo)', details: 'Community report · example record', date: 'Yesterday, 2:05 PM' },
  { id: 'SW-2026', category: 'Missed collection', area: 'Dandi Road', locality: 'Dandi Road', latitude: 20.949788, longitude: 72.916765, address: 'Dandi Heritage Highway, Navsari, Gujarat 396445', detectionMethod: 'sample_reference', status: 'Resolved', details: 'Community report · example record', date: 'Nov 05, 11:20 AM' },
]

const nmcImages = {
  lake: 'https://navsaricity.in/media/image?docId=0fe64801abf769ff81e81f3c980c718f&fileName=Navsari_Gallery_20260109055713.jpg',
  clock: 'https://navsaricity.in/media/image?docId=0fe64801abf769ff81e81f3c980b217d&fileName=Navsari_Carousel_20260108051445.jpg',
}

function getInitialTheme(): Theme {
  try {
    const saved = localStorage.getItem(themeStorageKey)
    if (saved === 'light' || saved === 'dark') return saved
  } catch { /* ignore */ }
  if (typeof window !== 'undefined' && window.matchMedia?.('(prefers-color-scheme: dark)').matches) {
    return 'dark'
  }
  return 'light'
}

function nextDemoId() {
  return `SW-${Math.floor(3000 + Math.random() * 6999)}`
}

function readReports(): Report[] {
  try {
    const saved = localStorage.getItem(storageKey)
    return saved ? [...(JSON.parse(saved) as Report[]), ...initialReports] : initialReports
  } catch {
    return initialReports
  }
}

function readWorkflowMeta(): Record<string, WorkflowMeta> {
  try {
    const raw = localStorage.getItem(workflowStorageKey)
    return raw ? (JSON.parse(raw) as Record<string, WorkflowMeta>) : {}
  } catch {
    return {}
  }
}

function optimizePhoto(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const image = new Image()
    const source = URL.createObjectURL(file)
    image.onload = () => {
      const scale = Math.min(1, 1000 / Math.max(image.width, image.height))
      const canvas = document.createElement('canvas')
      canvas.width = Math.max(1, Math.round(image.width * scale))
      canvas.height = Math.max(1, Math.round(image.height * scale))
      const context = canvas.getContext('2d')
      if (!context) { URL.revokeObjectURL(source); reject(new Error('Image preview unavailable')); return }
      context.drawImage(image, 0, 0, canvas.width, canvas.height)
      URL.revokeObjectURL(source)
      resolve(canvas.toDataURL('image/jpeg', 0.72))
    }
    image.onerror = () => { URL.revokeObjectURL(source); reject(new Error('Could not read this image')) }
    image.src = source
  })
}

function readDataUrl(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader()
    reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Could not read file'))
    reader.onerror = () => reject(new Error('Could not read file'))
    reader.readAsDataURL(file)
  })
}

function inferDepartment(category: string): string {
  const c = category.toLowerCase()
  if (c.includes('drain')) return 'Water & Drainage Engineering'
  if (c.includes('road') || c.includes('sweep')) return 'Street Sweeping & Sanitation'
  if (c.includes('toilet')) return 'Public Health & Sanitation'
  return 'Solid Waste Management Dept.'
}

function formatDetectionLabel(method?: string | null): string {
  switch (method) {
    case 'gps_auto': return 'GPS Auto-Detected'
    case 'gps_pin_adjusted': return 'GPS + Pin Adjusted'
    case 'map_pin': return 'Map Pin Selected'
    case 'search_select': return 'Smart Area Search'
    case 'qr_tag': return 'QR Tag'
    case 'sample_reference': return 'Sample Record'
    default: return 'Manual Address'
  }
}

function Icon({ name }: { name: string }) {
  const common = { width: 18, height: 18, viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round' as const, strokeLinejoin: 'round' as const, 'aria-hidden': true as const }
  const paths: Record<string, React.ReactNode> = {
    home: <><path d="m3 10 9-7 9 7"/><path d="M5 9v12h14V9M9 21v-7h6v7"/></>,
    chart: <><path d="M4 19V5M4 19h17"/><path d="m7 15 4-4 3 2 6-7"/></>,
    map: <><path d="m3 6 6-3 6 3 6-3v15l-6 3-6-3-6 3z"/><path d="M9 3v15m6-12v15"/></>,
    report: <><path d="M12 3v12m-5-5 5 5 5-5"/><path d="M5 16v4h14v-4"/></>,
    clock: <><circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/></>,
    people: <><circle cx="9" cy="8" r="3"/><path d="M3 20c0-3 2.5-5 6-5s6 2 6 5M16 5.5a3 3 0 0 1 0 5.8M18 15c2 .6 3 2.2 3 4"/></>,
    pin: <><path d="M19 10c0 5-7 11-7 11S5 15 5 10a7 7 0 1 1 14 0Z"/><circle cx="12" cy="10" r="2"/></>,
    arrow: <><path d="M5 12h14M13 6l6 6-6 6"/></>,
    close: <><path d="m6 6 12 12M18 6 6 18"/></>,
    camera: <><path d="M4 7h3l2-3h6l2 3h3v13H4z"/><circle cx="12" cy="13" r="4"/></>,
    sun: <><circle cx="12" cy="12" r="4"/><path d="M12 2v2m0 16v2M4.9 4.9l1.4 1.4m11.4 11.4 1.4 1.4M2 12h2m16 0h2M4.9 19.1l1.4-1.4m11.4-11.4 1.4-1.4"/></>,
    moon: <><path d="M21 12.8A9 9 0 1 1 11.2 3a7 7 0 0 0 9.8 9.8Z"/></>,
  }
  return <svg {...common}>{paths[name] ?? paths.arrow}</svg>
}

function App() {
  const [theme, setTheme] = useState<Theme>(getInitialTheme)
  const [section, setSection] = useState('home')
  const [modal, setModal] = useState<Modal>(null)
  const [formVariant, setFormVariant] = useState<FormVariant>('garbage')
  const [reports, setReports] = useState<Report[]>(readReports)
  const [wards, setWards] = useState<WardRecord[]>(readStoredWards)
  const [localities, setLocalities] = useState<LocalityRecord[]>(readStoredLocalities)
  const [workflowMeta, setWorkflowMeta] = useState<Record<string, WorkflowMeta>>(readWorkflowMeta)

  const [role, setRole] = useState<DashboardRole>('Citizen')
  const [user, setUser] = useState('')
  const [message, setMessage] = useState('')
  const [query, setQuery] = useState('')
  const [area, setArea] = useState('Lunsikui')
  const [pickedLocation, setPickedLocation] = useState<DetectedLocation | null>(null)
  const [locationConfirmed, setLocationConfirmed] = useState(false)
  const [reportAddress, setReportAddress] = useState('')
  const [joined, setJoined] = useState<string[]>([])
  const [activeHotspot, setActiveHotspot] = useState('Lunsikui')
  const [selectedWardId, setSelectedWardId] = useState<number | 'all'>('all')
  const [mapStatusFilter, setMapStatusFilter] = useState<'All statuses' | 'Open' | 'Resolved'>('All statuses')
  const [activityName, setActivityName] = useState('')
  const [feedbackRating, setFeedbackRating] = useState(0)
  const [feedbackCategory, setFeedbackCategory] = useState('Cleaning Quality')
  const [feedbackNote, setFeedbackNote] = useState('')
  const [feedbackSaved, setFeedbackSaved] = useState(false)
  const [feedbackItems, setFeedbackItems] = useState<{ reportId: string; rating: number; note: string; createdAt: string }[]>([])
  const [voicePlayback, setVoicePlayback] = useState<Record<string, string>>({})
  const [qrSource, setQrSource] = useState(false)
  const [qrScanning, setQrScanning] = useState(false)
  const [qrScanMessage, setQrScanMessage] = useState('')
  const [proofPhotoNames, setProofPhotoNames] = useState<Record<string, string>>({})
  const [apiConnected, setApiConnected] = useState(false)
  const [videoLoaded, setVideoLoaded] = useState(false)
  const [mascotSignal, setMascotSignal] = useState<MascotSignal>(null)
  const qrVideoRef = useRef<HTMLVideoElement>(null)
  const qrStreamRef = useRef<MediaStream | null>(null)
  const qrTimerRef = useRef<number | undefined>(undefined)

  useEffect(() => {
    document.documentElement.dataset.theme = theme
    try { localStorage.setItem(themeStorageKey, theme) } catch { /* ignore */ }
  }, [theme])

  useEffect(() => {
    try {
      localStorage.setItem(
        storageKey,
        JSON.stringify(reports.filter((report) => !initialReports.some((seed) => seed.id === report.id))),
      )
    } catch {
      queueMicrotask(() => setMessage('Browser storage is full. Please use a smaller photo or clear old demo reports.'))
    }
  }, [reports])

  useEffect(() => {
    try { localStorage.setItem(workflowStorageKey, JSON.stringify(workflowMeta)) } catch { /* ignore */ }
  }, [workflowMeta])

  useEffect(() => {
    let active = true
    if (apiBase) {
      fetch(`${apiBase}/reports`)
        .then((response) => { if (!response.ok) throw new Error('Backend unavailable'); return response.json() as Promise<Report[]> })
        .then((serverReports) => {
          if (!active) return
          setApiConnected(true)
          const localReports = readReports().filter((report) => !initialReports.some((seed) => seed.id === report.id))
          const serverIds = new Set(serverReports.map((report) => report.id))
          setReports([...localReports.filter((report) => !serverIds.has(report.id)), ...serverReports])
        })
        .catch(() => { if (active) setApiConnected(false) })
    }
    void fetchWardsFromApi().then((w) => { if (active && w) setWards(w) })
    void fetchLocalitiesFromApi().then((l) => { if (active && l) setLocalities(l) })
    return () => { active = false }
  }, [])

  useEffect(() => {
    if ((role !== 'Municipal Admin' && role !== 'Officer') || !apiBase) return
    let active = true
    fetch(`${apiBase}/feedback`)
      .then((response) => { if (!response.ok) throw new Error('Feedback service unavailable'); return response.json() as Promise<{ reportId: string; rating: number; note: string; createdAt: string }[]> })
      .then((items) => { if (active) setFeedbackItems(items) })
      .catch(() => { if (active) setFeedbackItems([]) })
    return () => { active = false }
  }, [role])

  useEffect(() => () => {
    if (qrTimerRef.current !== undefined) window.clearInterval(qrTimerRef.current)
    qrStreamRef.current?.getTracks().forEach((track) => track.stop())
  }, [])

  const tracked = useMemo(() => reports.find((report) => report.id.toLowerCase() === query.trim().toLowerCase()), [reports, query])

  function openModal(next: Modal) { setMessage(''); if (next !== 'report') stopQrScan(); if (next === 'feedback') setFeedbackSaved(false); setModal(next) }
  function openReportVariant(variant: FormVariant) {
    setFormVariant(variant)
    setMascotSignal((prev) => ({ state: variant === 'garbage' ? 'cleaning' : 'greeting', seq: (prev?.seq ?? 0) + 1 }))
    openModal('report')
  }
  function closeModal() { stopQrScan(); setModal(null) }
  function stopQrScan() {
    if (qrTimerRef.current !== undefined) window.clearInterval(qrTimerRef.current)
    qrTimerRef.current = undefined
    qrStreamRef.current?.getTracks().forEach((track) => track.stop())
    qrStreamRef.current = null
    setQrScanning(false)
  }

  async function startQrScan() {
    const Detector = (window as Window & { BarcodeDetector?: QrDetectorConstructor }).BarcodeDetector
    if (!Detector) { setQrScanMessage('This browser does not support camera QR scanning. Choose the area manually.'); return }
    if (!navigator.mediaDevices?.getUserMedia) { setQrScanMessage('Camera access is unavailable. Choose the area manually.'); return }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: { facingMode: { ideal: 'environment' } }, audio: false })
      qrStreamRef.current = stream
      setQrScanning(true); setQrScanMessage('Point the camera at a QR code. Recognized Navsari localities will be preselected.')
      const video = qrVideoRef.current
      if (!video) { stopQrScan(); return }
      video.srcObject = stream
      await video.play()
      const detector = new Detector({ formats: ['qr_code'] })
      let checking = false
      qrTimerRef.current = window.setInterval(async () => {
        if (checking || !video.videoWidth) return
        checking = true
        try {
          const result = await detector.detect(video)
          const code = result[0]?.rawValue
          if (code) {
            const matchedLoc = localities.find((loc) => code.toLowerCase().includes(loc.name.toLowerCase()))
            if (matchedLoc) {
              setArea(matchedLoc.name)
              setReportAddress(`${matchedLoc.name}, Navsari, Gujarat ${matchedLoc.pincode ?? ''}`.trim())
              setQrScanMessage(`QR scanned. Locality selected: ${matchedLoc.name}.`)
            } else {
              setQrScanMessage('QR scanned. No matching locality found; please choose or search manually.')
            }
            setQrSource(true); stopQrScan()
          }
        } catch { setQrScanMessage('Could not read this QR code. Keep it in view or choose the area manually.') }
        finally { checking = false }
      }, 500)
    } catch { setQrScanMessage('Camera permission was not granted. You can still choose the area manually.') }
  }

  function goTo(id: string) { setSection(id); document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' }) }

  async function choosePhoto(file?: File): Promise<string> {
    if (!file) return ''
    if (!file.type.startsWith('image/')) { setMessage('Please choose an image file.'); setMascotSignal((prev) => ({ state: 'concerned', seq: (prev?.seq ?? 0) + 1 })); return '' }
    if (file.size > 8 * 1024 * 1024) { setMessage('Choose an image smaller than 8 MB.'); setMascotSignal((prev) => ({ state: 'concerned', seq: (prev?.seq ?? 0) + 1 })); return '' }
    try {
      const data = await optimizePhoto(file)
      setMessage('Photo ready. AI image verification is unavailable in this demo.')
      return data
    } catch {
      setMessage('Could not prepare that image. Please try another photo.')
      setMascotSignal((prev) => ({ state: 'concerned', seq: (prev?.seq ?? 0) + 1 }))
      return ''
    }
  }

  async function chooseVoiceNote(file?: File): Promise<{ name: string; data: string } | null> {
    if (!file) return null
    if (!file.type.startsWith('audio/')) { setMessage('Please choose an audio file.'); setMascotSignal((prev) => ({ state: 'concerned', seq: (prev?.seq ?? 0) + 1 })); return null }
    if (file.size > 1024 * 1024) { setMessage('Choose an audio file smaller than 1 MB for this local demo.'); setMascotSignal((prev) => ({ state: 'concerned', seq: (prev?.seq ?? 0) + 1 })); return null }
    try {
      const data = await readDataUrl(file)
      setMessage('Audio note attached to this demo report. Transcription is not connected.')
      return { name: file.name, data }
    } catch {
      setMessage('Could not read that audio file. Please try another one.')
      setMascotSignal((prev) => ({ state: 'concerned', seq: (prev?.seq ?? 0) + 1 }))
      return null
    }
  }

  async function submitSpecializedReport(sub: SpecializedSubmitPayload) {
    stopQrScan()
    const matchedLocality =
      sub.pickedLocation?.nearestLocality ??
      localities.find((l) => l.name.toLowerCase() === sub.area.toLowerCase()) ??
      null

    const finalLat = sub.pickedLocation?.latitude ?? matchedLocality?.latitude ?? null
    const finalLon = sub.pickedLocation?.longitude ?? matchedLocality?.longitude ?? null
    const finalLocality = sub.pickedLocation?.detectedArea || matchedLocality?.name || sub.area
    const finalWardId = sub.pickedLocation?.ward?.id ?? matchedLocality?.wardId ?? null
    const finalWardNumber = sub.pickedLocation?.ward?.wardNumber ?? matchedLocality?.wardNumber ?? null
    const finalWardName = sub.pickedLocation?.ward?.wardName ?? matchedLocality?.wardName ?? null
    const finalAddress = sub.address.trim() || sub.pickedLocation?.formattedAddress || `${finalLocality}, Navsari, Gujarat`
    const finalMethod = qrSource
      ? 'qr_tag'
      : sub.pickedLocation?.detectionMethod ?? (finalLat !== null ? 'search_select' : 'manual')
    const finalLocationLabel = finalLat !== null
      ? `${finalLocality} (${finalLat.toFixed(5)}, ${finalLon?.toFixed(5)})${finalWardName ? ` · ${finalWardName}` : ''}`
      : finalAddress

    const payload = {
      category: sub.category,
      area: finalLocality,
      details: sub.details,
      location: finalLocationLabel,
      image: sub.photo || null,
      source: qrSource ? 'QR tag (demo)' : `${sub.variant.toUpperCase()} form`,
      voiceNoteName: sub.voiceNoteName || null,
      voiceNoteData: sub.voiceNoteData || null,
      latitude: finalLat,
      longitude: finalLon,
      address: finalAddress,
      locality: finalLocality,
      localityId: matchedLocality?.id ?? null,
      wardId: finalWardId,
      wardNumber: finalWardNumber,
      detectionMethod: finalMethod,
      gpsAccuracy: sub.pickedLocation?.gpsAccuracy ?? null,
      pincode: sub.pickedLocation?.pincode ?? matchedLocality?.pincode ?? null,
    }

    let report: Report
    try {
      if (!apiBase) throw new Error('Online demo uses browser storage')
      const response = await fetch(`${apiBase}/reports`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(payload) })
      if (!response.ok) throw new Error('Could not save to local API')
      report = { ...await response.json() as Report, voiceNoteData: sub.voiceNoteData || undefined }
      setApiConnected(true)
      setMessage(`Saved in the local SQLite database. Reference: ${report.id}`)
    } catch {
      report = {
        id: nextDemoId(),
        ...payload,
        location: finalLocationLabel,
        image: payload.image ?? undefined,
        voiceNoteName: payload.voiceNoteName ?? undefined,
        voiceNoteData: payload.voiceNoteData ?? undefined,
        wardName: finalWardName,
        status: 'Received (demo)',
        date: 'Just now',
      }
      setApiConnected(false)
      setMessage(`Backend unavailable; saved in this browser only. Reference: ${report.id}`)
    }

    setWorkflowMeta((prev) => ({
      ...prev,
      [report.id]: {
        department: sub.department,
        priority: sub.priority,
        workerProgress: 'Pending Acceptance',
      },
    }))
    setReports((current) => [report, ...current.filter((item) => item.id !== report.id)])
    setActiveHotspot(finalLocality)
    setQuery(report.id)
    setModal('track')
    setMascotSignal((prev) => ({
      state: 'success',
      message: `Report ${report.id} logged for ${finalLocality}. Keep Navsari clean!`,
      seq: (prev?.seq ?? 0) + 1,
    }))
    setPickedLocation(null)
    setLocationConfirmed(false)
    setReportAddress('')
    setQrSource(false)
  }

  function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const data = new FormData(event.currentTarget)
    setUser(String(data.get('email')).split('@')[0] || role); setMessage(`Demo ${role.toLowerCase()} session started on this device.`)
    window.setTimeout(() => { setModal(null); setMessage(''); goTo('dashboard') }, 650)
  }

  async function updateReportStatus(id: string, status: string) {
    setReports((current) => current.map((report) => report.id === id ? { ...report, status } : report))
    if (!apiBase) { setApiConnected(false); setMessage(`${id} updated in this browser only.`); return }
    try {
      const response = await fetch(`${apiBase}/reports/${encodeURIComponent(id)}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status }) })
      if (!response.ok) throw new Error('Local API update failed')
      const updated = await response.json() as Report
      setReports((current) => current.map((report) => report.id === id ? updated : report))
      setApiConnected(true); setMessage(`${id} updated in the local SQLite database.`)
    } catch { setApiConnected(false); setMessage(`${id} updated in this browser only.`) }
  }

  async function addCompletionProof(id: string, file?: File) {
    if (!file) return
    if (!file.type.startsWith('image/')) { setMessage('Please choose an image for the completion proof.'); return }
    if (file.size > 8 * 1024 * 1024) { setMessage('Choose an image smaller than 8 MB.'); return }
    let afterImage: string
    try { afterImage = await optimizePhoto(file) } catch { setMessage('Could not read that completion photo.'); return }
    setProofPhotoNames((current) => ({ ...current, [id]: file.name }))
    setReports((current) => current.map((report) => report.id === id ? { ...report, status: 'Resolved', afterImage } : report))
    if (!apiBase) { setApiConnected(false); setMessage(`Completion photo saved in this browser only for ${id}.`); return }
    try {
      const response = await fetch(`${apiBase}/reports/${encodeURIComponent(id)}`, { method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ status: 'Resolved', afterImage }) })
      if (!response.ok) throw new Error('Local API update failed')
      const updated = await response.json() as Report
      setReports((current) => current.map((report) => report.id === id ? updated : report))
      setApiConnected(true); setMessage(`Completion photo saved for ${id} and submitted for Officer verification.`)
    } catch { setApiConnected(false); setMessage(`Completion photo saved locally for ${id}.`) }
  }

  async function saveFeedback(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!feedbackRating) { setMessage('Choose a rating from 1 to 5 stars first.'); setMascotSignal((prev) => ({ state: 'concerned', seq: (prev?.seq ?? 0) + 1 })); return }
    const taggedNote = `[${feedbackCategory}] ${feedbackNote.trim()}`.trim()
    try {
      const key = 'swach-navsari-demo-feedback'
      const saved = JSON.parse(localStorage.getItem(key) ?? '[]') as { report: string; rating: number; note: string }[]
      localStorage.setItem(key, JSON.stringify([{ report: query || 'General suggestion', rating: feedbackRating, note: taggedNote }, ...saved].slice(0, 30)))
      setMascotSignal((prev) => ({ state: 'success', message: 'Thank you for rating municipal sanitation!', seq: (prev?.seq ?? 0) + 1 }))
      if (!apiBase) { setFeedbackSaved(true); setApiConnected(false); setMessage('Thanks. Feedback saved in this browser.'); return }
      try {
        const response = await fetch(`${apiBase}/feedback`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ reportId: query || 'General suggestion', rating: feedbackRating, note: taggedNote }) })
        if (!response.ok) throw new Error('Local API unavailable')
        setApiConnected(true); setFeedbackSaved(true); setMessage('Thanks. Feedback saved in the local SQLite database.')
      } catch { setApiConnected(false); setFeedbackSaved(true); setMessage('Thanks. Feedback saved in this browser only.') }
    } catch { setMessage('Could not save feedback in this browser. Please try again.'); setMascotSignal((prev) => ({ state: 'concerned', seq: (prev?.seq ?? 0) + 1 })) }
  }

  async function loadVoiceNote(report: Report) {
    if (report.voiceNoteData) { setVoicePlayback((current) => ({ ...current, [report.id]: report.voiceNoteData as string })); return }
    if (!apiBase) { setMessage('No connected API for stored voice notes.'); return }
    try {
      const response = await fetch(`${apiBase}/reports/${encodeURIComponent(report.id)}/voice-note`)
      if (!response.ok) throw new Error('Voice note unavailable')
      const result = await response.json() as { dataUrl: string }
      setVoicePlayback((current) => ({ ...current, [report.id]: result.dataUrl }))
    } catch { setMessage('Could not load this audio note from the local API.') }
  }

  function handleAssistantAction(action: AssistantActionType) {
    if (action === 'garbage' || action === 'drainage' || action === 'road' || action === 'toilet') {
      openReportVariant(action)
    } else if (action === 'track') {
      openModal('track')
    } else if (action === 'map') {
      goTo('city-map')
    }
  }

  const hotspotReports = reports.filter((report) => {
    const locName = (report.locality || report.area).toLowerCase()
    const matchesArea = locName === activeHotspot.toLowerCase()
    const matchesWard = selectedWardId === 'all' || report.wardId === selectedWardId
    const matchesStatusFilter = mapStatusFilter === 'All statuses' || (mapStatusFilter === 'Resolved' ? report.status === 'Resolved' || report.status === 'Verified (demo)' : report.status !== 'Resolved' && report.status !== 'Verified (demo)')
    return matchesArea && matchesWard && matchesStatusFilter
  })

  const navItems = [
    { id: 'home', label: 'Home' },
    { id: 'dashboard', label: 'City Pulse' },
    { id: 'city-map', label: 'City Map' },
    { id: 'services', label: 'Report Services' },
    { id: 'track', label: 'Track ID' },
    { id: 'community', label: 'Community' },
  ]

  const trackedMeta = tracked ? workflowMeta[tracked.id] : undefined

  return (
    <main className="app-shell">
      <div className="page-glow glow-a" aria-hidden="true" />
      <div className="page-glow glow-b" aria-hidden="true" />

      {/* Floating Liquid Glass Navbar */}
      <header className="topbar glass">
        <button className="brand" onClick={() => goTo('home')} aria-label="S.W.A.C.H. Navsari home">
          <BrandLogo size="sm" />
        </button>

        <nav className="desktop-nav" aria-label="Main navigation">
          {navItems.map((item) => (
            <button
              key={item.id}
              className={section === item.id ? 'current' : ''}
              onClick={() => (item.id === 'track' ? openModal('track') : goTo(item.id))}
            >
              {item.label}
            </button>
          ))}
        </nav>

        <div className="top-actions">
          <span className="live-pill">
            <i /> {apiConnected ? 'SQLITE API' : 'LOCAL DEMO'}
          </span>

          <button
            type="button"
            className="theme-toggle"
            onClick={() => setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))}
            aria-label={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
            title={`Switch to ${theme === 'light' ? 'dark' : 'light'} mode`}
          >
            <Icon name={theme === 'light' ? 'moon' : 'sun'} />
            <span>{theme === 'light' ? 'Dark' : 'Light'}</span>
          </button>

          {user ? (
            <button
              className="user-chip"
              onClick={() => {
                setUser('')
                setMessage('Signed out of the local demo.')
              }}
            >
              {user} · {role.split(' ')[0]} <span>↗</span>
            </button>
          ) : (
            <button className="login-btn" onClick={() => openModal('login')}>
              Sign in <Icon name="arrow" />
            </button>
          )}

          <button
            className="mobile-menu"
            onClick={() => document.getElementById('mobile-nav')?.classList.toggle('is-open')}
            aria-label="Toggle menu"
          >
            ☰
          </button>
        </div>
      </header>

      <nav className="mobile-nav glass" id="mobile-nav" aria-label="Mobile navigation">
        {navItems.map((item) => (
          <button
            key={item.id}
            onClick={() => {
              document.getElementById('mobile-nav')?.classList.remove('is-open')
              if (item.id === 'track') openModal('track')
              else goTo(item.id)
            }}
          >
            {item.label}
          </button>
        ))}
        <button
          onClick={() => {
            document.getElementById('mobile-nav')?.classList.remove('is-open')
            openReportVariant('garbage')
          }}
        >
          Report Garbage
        </button>
        <button
          onClick={() => {
            document.getElementById('mobile-nav')?.classList.remove('is-open')
            setTheme((prev) => (prev === 'light' ? 'dark' : 'light'))
          }}
        >
          {theme === 'light' ? '🌙 Dark Mode' : '☀️ Light Mode'}
        </button>
      </nav>

      {/* Hero Video Showcase */}
      <section className="hero-section" id="home">
        <div
          className="hero-photo"
          style={{ backgroundImage: `url("${nmcImages.clock}")` }}
          role="img"
          aria-label="Aerial view of Navsari city"
        >
          <video
            className={`hero-video${videoLoaded ? ' is-ready' : ''}`}
            poster={nmcImages.clock}
            autoPlay
            muted
            playsInline
            preload="metadata"
            onCanPlay={() => setVideoLoaded(true)}
            onTimeUpdate={(event) => {
              if (event.currentTarget.currentTime >= 6.2) event.currentTarget.currentTime = 0
            }}
          >
            <source src="/navsari-drone-view.mp4" type="video/mp4" />
          </video>
        </div>
        <div className="hero-shade" />
        <div className="hero-badge-overlay glass">
          <BrandLogo size="md" subtitle="SYSTEMATIC WASTE ACTION & CLEANLINESS HUB" />
        </div>
      </section>

      {/* Hero Headline & Direct Action Launchers */}
      <section className="hero-message section-wrap">
        <div>
          <span className="section-label">NAVSARI MUNICIPAL CLEANLINESS PLATFORM</span>
          <h1>
            Let’s make Navsari <em>shine.</em>
          </h1>
          <p>
            Choose a dedicated civic service below, auto-detect your GPS ward and locality, and follow every response on a live city-wide map.
          </p>
        </div>
        <div className="hero-message-actions">
          <button className="button-primary" onClick={() => openReportVariant('garbage')}>
            <Icon name="report" /> Report Garbage <Icon name="arrow" />
          </button>
          <button className="button-glass" onClick={() => openReportVariant('drainage')}>
            Drainage Issue
          </button>
          <button className="button-glass" onClick={() => goTo('city-map')}>
            Explore Map <span>↓</span>
          </button>
        </div>
      </section>

      {/* City-Wide Pulse Metrics */}
      <section className="intro-strip" id="dashboard">
        <div>
          <span className="section-label">NAVSARI CITY-WIDE COVERAGE</span>
          <h2>One unified civic platform.</h2>
          <p>
            Supporting all 13 Navsari Municipal Corporation wards and verified localities across PINs 396445, 396450, 396427, and 396424.
          </p>
        </div>
        <div className="metric-card glass">
          <span className="metric-symbol">◉</span>
          <span>
            <small>Reports tracked</small>
            <strong>{reports.length.toString().padStart(2, '0')}</strong>
          </span>
          <i>SYNCED</i>
        </div>
        <div className="metric-card glass">
          <span className="metric-symbol orange">⌁</span>
          <span>
            <small>Verified localities</small>
            <strong>{localities.length.toString().padStart(2, '0')}</strong>
          </span>
          <i>NAVSARI</i>
        </div>
        <div className="metric-card glass">
          <span className="metric-symbol green">↗</span>
          <span>
            <small>Official NMC wards</small>
            <strong>{wards.length.toString().padStart(2, '0')}</strong>
          </span>
          <i>CITY</i>
        </div>
      </section>

      {/* Authenticated Role Dashboard (Citizen / Officer / Worker / Admin) */}
      {user && (
        <Suspense fallback={<section className="section-wrap"><div className="loc-status-banner">Loading {role} dashboard…</div></section>}>
          <RoleDashboards
            role={role}
            user={user}
            reports={reports}
            wards={wards}
            localities={localities}
            workflowMeta={workflowMeta}
            proofPhotoNames={proofPhotoNames}
            feedbackItems={feedbackItems}
            apiConnected={apiConnected}
            onOpenReportForm={openReportVariant}
            onOpenTrack={(id) => {
              if (id) setQuery(id)
              openModal('track')
            }}
            onOpenFeedback={() => openModal('feedback')}
            onGoToMap={(wardId, locName) => {
              if (wardId !== undefined) setSelectedWardId(wardId)
              if (locName) setActiveHotspot(locName)
              goTo('city-map')
            }}
            onUpdateStatus={updateReportStatus}
            onAddCompletionProof={addCompletionProof}
            onUpdateWorkflowMeta={(id, patch) => {
              setWorkflowMeta((prev) => ({
                ...prev,
                [id]: {
                  ...(prev[id] ?? { department: inferDepartment('Street litter'), priority: 'Normal' }),
                  ...patch,
                },
              }))
            }}
            onWardsChange={setWards}
            onLocalitiesChange={setLocalities}
            onReportsRefresh={() => {
              if (!apiBase) return
              void fetch(`${apiBase}/reports`)
                .then((r) => (r.ok ? (r.json() as Promise<Report[]>) : null))
                .then((rows) => { if (rows) setReports(rows) })
            }}
            onRefreshFeedback={() => {
              void fetch(`${apiBase}/feedback`)
                .then((r) => r.json() as Promise<{ reportId: string; rating: number; note: string; createdAt: string }[]>)
                .then((items) => setFeedbackItems(items))
                .catch(() => setMessage('Could not refresh feedback; local API is unavailable.'))
            }}
            onNotify={setMessage}
          />
        </Suspense>
      )}

      {/* Interactive Navsari Map Section */}
      <section className="dashboard-section section-wrap">
        <div className="section-heading">
          <div>
            <span className="section-label">CITY-WIDE LOCATION INTELLIGENCE</span>
            <h2>All of Navsari, one interactive map.</h2>
            <p>
              Default 2D Google Maps-style view with optional 3D buildings, live GPS detection, smart PIN/street search, and click-to-pin reporting.
            </p>
          </div>
          <span className="sample-badge">
            <i /> {localities.length} VERIFIED LOCALITIES
          </span>
        </div>

        <div className="dashboard-grid">
          <article className="map-card glass" id="city-map">
            <div className="card-heading">
              <div>
                <span className="micro-label">INTERACTIVE NAVSARI MAP · 2D DEFAULT / 3D VIEW</span>
                <h3>Navsari Municipal Area ({wards.length} wards)</h3>
              </div>
              <a
                className="icon-button map-open"
                href="https://www.openstreetmap.org/?mlat=20.9467&mlon=72.9270#map=13"
                target="_blank"
                rel="noreferrer"
                aria-label="Open Navsari in OpenStreetMap"
              >
                ↗
              </a>
            </div>
            <div className="map-canvas real-map maplibre-host">
              <Suspense fallback={<div className="loc-status-banner">Loading interactive Navsari map…</div>}>
                <MapView
                  reports={reports}
                  wards={wards}
                  localities={localities}
                  activeHotspot={activeHotspot}
                  selectedWardId={selectedWardId}
                  onWardSelect={setSelectedWardId}
                  onHotspotSelect={setActiveHotspot}
                  mapStatusFilter={mapStatusFilter}
                  onMarkerSelect={(id) => setQuery(id)}
                  onTrackReport={(id) => {
                    setQuery(id)
                    openModal('track')
                  }}
                  onUseDetectedLocation={(loc) => {
                    setPickedLocation(loc)
                    setLocationConfirmed(true)
                    setArea(loc.nearestLocality?.name || loc.detectedArea)
                    setReportAddress(loc.formattedAddress)
                    openReportVariant('garbage')
                  }}
                />
              </Suspense>
            </div>
            <div className="map-footer">
              <span>
                <i className="legend-dot mint" /> Toggle 2D/3D · search roads/PIN · click Pick Pin or Use My Location
              </span>
              <a
                className="map-full-link"
                href="https://www.openstreetmap.org/?mlat=20.9467&mlon=72.9270#map=13"
                target="_blank"
                rel="noreferrer"
              >
                OpenStreetMap <Icon name="arrow" />
              </a>
            </div>
          </article>

          <article className="hotspot-card glass">
            <div className="card-heading">
              <div>
                <span className="micro-label">LOCALITY SNAPSHOT · {activeHotspot.toUpperCase()}</span>
                <h3>{activeHotspot}</h3>
              </div>
              <span className="status-chip">
                <i /> {selectedWardId === 'all' ? 'ALL WARDS' : wards.find((w) => w.id === selectedWardId)?.wardName.toUpperCase()}
              </span>
            </div>
            <p className="hotspot-copy">
              Select any locality chip on the map or search by street, landmark, or PIN code (396445, 396450, 396427, 396424).
            </p>
            <div className="map-status-filters">
              <span>STATUS FILTER</span>
              {(['All statuses', 'Open', 'Resolved'] as const).map((filter) => (
                <button
                  key={filter}
                  className={mapStatusFilter === filter ? 'active' : ''}
                  aria-pressed={mapStatusFilter === filter}
                  onClick={() => setMapStatusFilter(filter)}
                >
                  {filter}
                </button>
              ))}
            </div>
            <div className="hotspot-count">
              <span className="count-ring">{hotspotReports.length.toString().padStart(2, '0')}</span>
              <span>
                <b>Matching reports in {activeHotspot}</b>
                <small>Status · {mapStatusFilter.toLowerCase()}</small>
              </span>
            </div>
            <div className="divider" />
            <div className="mini-list">
              {hotspotReports.slice(0, 4).map((report) => (
                <button
                  key={report.id}
                  onClick={() => {
                    setQuery(report.id)
                    openModal('track')
                  }}
                >
                  <span className="mini-bullet" />
                  <span>
                    <b>{report.category}</b>
                    <small>
                      {report.id} · {report.status}
                      {report.wardName ? ` · ${report.wardName}` : ''}
                    </small>
                  </span>
                  <Icon name="arrow" />
                </button>
              ))}
              {!hotspotReports.length && (
                <p className="empty-note">
                  No reports match {activeHotspot} for this filter yet.
                </p>
              )}
            </div>
          </article>
        </div>
      </section>

      {/* Purpose-Built Report Services Grid (4 Separate Dedicated Forms) */}
      <section className="deck-features section-wrap" id="services">
        <div className="section-heading">
          <div>
            <span className="section-label">PURPOSE-BUILT CIVIC FORMS</span>
            <h2>Separate workflows for every civic issue.</h2>
            <p>Each service opens its own specialized intake form with tailored fields, validation, photo upload, and GPS ward detection.</p>
          </div>
          <span className="sample-badge">
            <i /> 4 DEDICATED FORMS
          </span>
        </div>

        <div className="deck-feature-grid">
          <article className="deck-feature-card glass">
            <span className="deck-feature-icon">01</span>
            <span className="micro-label">SOLID WASTE MANAGEMENT</span>
            <h3>Garbage Complaint</h3>
            <p>Overflowing community bins, missed door-to-door collection, waste volume estimate, and GPS pin.</p>
            <button onClick={() => openReportVariant('garbage')}>
              Open Garbage Form <Icon name="arrow" />
            </button>
          </article>

          <article className="deck-feature-card glass">
            <span className="deck-feature-icon cyan">02</span>
            <span className="micro-label">WATER &amp; DRAINAGE ENG.</span>
            <h3>Drainage Problem</h3>
            <p>Blocked storm drains, sewage overflow, waterlogging, or open manhole covers with urgency triage.</p>
            <button onClick={() => openReportVariant('drainage')}>
              Open Drainage Form <Icon name="arrow" />
            </button>
          </article>

          <article className="deck-feature-card glass">
            <span className="deck-feature-icon violet">03</span>
            <span className="micro-label">STREET SWEEPING DEPT.</span>
            <h3>Road Cleaning Issue</h3>
            <p>Street dust, fallen leaves, post-market sweeping, or road stretch debris with exact ward mapping.</p>
            <button onClick={() => openReportVariant('road')}>
              Open Road Cleaning Form <Icon name="arrow" />
            </button>
          </article>

          <article className="deck-feature-card glass">
            <span className="deck-feature-icon amber">04</span>
            <span className="micro-label">PUBLIC HEALTH &amp; SANITATION</span>
            <h3>Public Toilet Issue</h3>
            <p>Facility hygiene, water supply failure, broken plumbing, or lighting complaints at city complexes.</p>
            <button onClick={() => openReportVariant('toilet')}>
              Open Public Toilet Form <Icon name="arrow" />
            </button>
          </article>
        </div>

        <div className="integration-note glass">
          <span>ROLE PORTALS &amp; QR</span>
          <p>
            Explore dedicated dashboards for Citizen, Officer (dispatch &amp; resolution approval), Sanitation Worker (field progress &amp; after-photos), and Municipal Admin (wards, localities &amp; GeoJSON boundaries).
          </p>
          <button onClick={() => openModal('login')}>
            Switch Role / Sign In <Icon name="arrow" />
          </button>
        </div>
      </section>

      {/* Feature Photo Band */}
      <section className="feature-band">
        <div className="section-wrap feature-inner">
          <div className="feature-copy">
            <span className="section-label">A CLEARER PICTURE</span>
            <h2>
              From a street photo
              <br />
              to a shared response.
            </h2>
            <p>
              Detect your GPS coordinates, refine the pin on the Navsari map if needed, attach a photo, and track department remarks and timeline updates.
            </p>
            <button className="button-primary" onClick={() => openReportVariant('garbage')}>
              Start a report <Icon name="arrow" />
            </button>
          </div>
          <div className="feature-photo-card glass">
            <img src={nmcImages.clock} alt="Navsari Clock Tower and surrounding street" loading="lazy" />
            <div className="feature-photo-overlay">
              <span>NAVSARI LANDMARK</span>
              <b>Our city, seen by the people who live here.</b>
            </div>
            <div className="glass-scan">
              <span className="scan-icon">
                <Icon name="camera" />
              </span>
              <span>
                <b>Photo &amp; QR intake</b>
                <small>File validation active · AI check preview</small>
              </span>
              <i>LOCAL</i>
            </div>
          </div>
          <div className="photo-credit-small">
            CLOCK TOWER · NAVSARI <span>PHOTO: NAVSARI MUNICIPAL CORPORATION</span>
          </div>
        </div>
      </section>

      {/* Three Simple Steps */}
      <section className="workflow-section section-wrap" id="report">
        <div className="section-heading centered">
          <div>
            <span className="section-label">THREE SIMPLE STEPS</span>
            <h2>Civic action, simplified.</h2>
          </div>
        </div>
        <div className="workflow-grid">
          <button className="workflow-card glass" onClick={() => openReportVariant('garbage')}>
            <span className="step-no">01</span>
            <span className="workflow-icon"><Icon name="camera" /></span>
            <strong>Report with GPS &amp; Photo</strong>
            <small>Choose the dedicated form for your issue and pin the exact Navsari location.</small>
            <span className="workflow-go">Choose report form <Icon name="arrow" /></span>
          </button>
          <button className="workflow-card glass" onClick={() => openModal('track')}>
            <span className="step-no">02</span>
            <span className="workflow-icon amber"><Icon name="clock" /></span>
            <strong>Track Department Progress</strong>
            <small>Check assigned department, official remarks, and before/after proof by ID.</small>
            <span className="workflow-go">Track a report <Icon name="arrow" /></span>
          </button>
          <button className="workflow-card glass" onClick={() => openModal('feedback')}>
            <span className="step-no">03</span>
            <span className="workflow-icon blue"><Icon name="people" /></span>
            <strong>Rate &amp; Share Feedback</strong>
            <small>Score cleaning quality and response speed to help improve ward services.</small>
            <span className="workflow-go">Give feedback <Icon name="arrow" /></span>
          </button>
        </div>
      </section>

      {/* Reference Tracking Strip */}
      <section className="tracking-section" id="track">
        <div className="section-wrap track-inner">
          <div>
            <span className="section-label">YOUR REPORT, YOUR REFERENCE</span>
            <h2>Track any complaint status.</h2>
            <p>Enter a reference ID to inspect assigned department, latest official update, and timeline.</p>
          </div>
          <form
            className="track-search glass"
            onSubmit={(event) => {
              event.preventDefault()
              openModal('track')
            }}
          >
            <Icon name="clock" />
            <input
              aria-label="Report reference"
              placeholder="Enter reference ID, e.g. SW-2048"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <button className="button-primary" type="submit">
              Find report <Icon name="arrow" />
            </button>
          </form>
          <div className="track-hint">
            <span>EXAMPLE REFERENCES</span>
            {initialReports.map((report) => (
              <button
                key={report.id}
                onClick={() => {
                  setQuery(report.id)
                  openModal('track')
                }}
              >
                {report.id}
              </button>
            ))}
          </div>
        </div>
      </section>

      {/* Community Section */}
      <section className="community-section section-wrap" id="community">
        <div className="section-heading">
          <div>
            <span className="section-label">GOOD THINGS HAPPEN TOGETHER</span>
            <h2>Meet the neighbourhood.</h2>
            <p>Sample community activities across Navsari neighbourhoods.</p>
          </div>
          <button className="subtle-button" onClick={() => openModal('activity')}>
            Suggest an activity <Icon name="arrow" />
          </button>
        </div>
        <div className="community-grid">
          <article className="community-photo glass">
            <img src={nmcImages.lake} alt="Doli Talav public promenade in Navsari" loading="lazy" />
            <div className="community-photo-shade" />
            <div className="community-photo-caption">
              <span>OUR SHARED SPACES</span>
              <h3>
                Every corner
                <br />
                can feel cared for.
              </h3>
              <button onClick={() => openReportVariant('road')}>
                Report a street issue <Icon name="arrow" />
              </button>
            </div>
          </article>
          <article className="activity-card glass">
            <div className="activity-head">
              <span className="activity-icon">✳</span>
              <span className="status-chip">SAMPLE ACTIVITY</span>
            </div>
            <span className="activity-date">SATURDAY · 8:00 AM</span>
            <h3>Neighbourhood clean-up</h3>
            <p>A friendly morning walk to spot litter and share ideas for keeping the lane tidy.</p>
            <div className="activity-meta">
              <span><Icon name="pin" /> Lunsikui · example</span>
              <span>{joined.includes('cleanup') ? 'You’re interested' : 'Community preview'}</span>
            </div>
            <button
              className={joined.includes('cleanup') ? 'join-button joined' : 'join-button'}
              onClick={() => setJoined((items) => (items.includes('cleanup') ? items.filter((item) => item !== 'cleanup') : [...items, 'cleanup']))}
            >
              {joined.includes('cleanup') ? '✓ Interested · undo' : 'I’m interested'} <Icon name="arrow" />
            </button>
          </article>
          <article className="activity-card glass alternate">
            <div className="activity-head">
              <span className="activity-icon amber">⌁</span>
              <span className="status-chip">SAMPLE ACTIVITY</span>
            </div>
            <span className="activity-date">SUNDAY · 5:30 PM</span>
            <h3>Ideas for a greener street</h3>
            <p>Meet neighbours, trade small ideas, and imagine a more welcoming public space.</p>
            <div className="activity-meta">
              <span><Icon name="pin" /> Dandi Road · example</span>
              <span>{joined.includes('ideas') ? 'You’re interested' : 'Community preview'}</span>
            </div>
            <button
              className={joined.includes('ideas') ? 'join-button joined' : 'join-button'}
              onClick={() => setJoined((items) => (items.includes('ideas') ? items.filter((item) => item !== 'ideas') : [...items, 'ideas']))}
            >
              {joined.includes('ideas') ? '✓ Interested · undo' : 'I’m interested'} <Icon name="arrow" />
            </button>
          </article>
        </div>
      </section>

      {/* Closing CTA */}
      <section className="closing-cta">
        <div className="closing-backdrop" style={{ backgroundImage: `url("${nmcImages.clock}")` }} />
        <div className="closing-content">
          <span className="section-label">ONE CITY. MANY SMALL ACTS.</span>
          <h2>
            There’s a place for
            <br />
            <em>you in this story.</em>
          </h2>
          <p>Start with a report, an inspection update, or a community walk.</p>
          <button className="button-primary" onClick={() => openReportVariant('garbage')}>
            Take your first step <Icon name="arrow" />
          </button>
        </div>
      </section>

      {/* Footer */}
      <footer className="footer">
        <button className="brand footer-brand" onClick={() => goTo('home')}>
          <BrandLogo size="sm" subtitle="SYSTEMATIC WASTE ACTION & CLEANLINESS HUB" />
        </button>
        <p>Civic experience prototype · Sample &amp; local SQLite data · Not connected to live municipal servers.</p>
        <div>
          <button onClick={() => openModal('login')}>Sign in</button>
          <button onClick={() => openModal('feedback')}>Feedback</button>
          <button onClick={() => goTo('home')}>Back to top ↑</button>
        </div>
      </footer>

      {/* Modals */}
      {modal && (
        <div className="modal-layer" onMouseDown={(event) => { if (event.target === event.currentTarget) closeModal() }}>
          <section
            className="dialog glass"
            role="dialog"
            aria-modal="true"
            aria-label={
              modal === 'report' ? 'Report Form'
              : modal === 'track' ? 'Track Complaint'
              : modal === 'login' ? 'Sign In'
              : modal === 'feedback' ? 'Citizen Feedback'
              : 'Suggest Activity'
            }
          >
            <button className="dialog-close" onClick={closeModal} aria-label="Close modal">
              <Icon name="close" />
            </button>

            {modal === 'login' && (
              <>
                <div className="dialog-heading">
                  <div style={{ marginBottom: 12 }}>
                    <BrandLogo size="sm" />
                  </div>
                  <span className="section-label">PORTAL ACCESS · DEMO</span>
                  <h2>{user ? 'Switch Demo Role.' : 'Sign in to S.W.A.C.H. Navsari.'}</h2>
                  <p>Choose Citizen, Officer, Sanitation Worker, or Municipal Admin to open that portal.</p>
                </div>
                <div className="role-picker">
                  <span className="field-caption">CHOOSE YOUR PORTAL ROLE</span>
                  {roleOptions.map((option) => (
                    <button key={option} className={role === option ? 'chosen' : ''} onClick={() => setRole(option)}>
                      {option}
                    </button>
                  ))}
                </div>
                <form className="dialog-form" onSubmit={signIn}>
                  <label className="field-caption" htmlFor="signin-email">EMAIL</label>
                  <input id="signin-email" name="email" type="email" placeholder="you@example.com" required />
                  <label className="field-caption" htmlFor="signin-password">PASSWORD</label>
                  <input id="signin-password" name="password" type="password" minLength={8} placeholder="At least 8 characters" required />
                  <button className="button-primary full" type="submit">
                    Continue as {role} <Icon name="arrow" />
                  </button>
                </form>
                {message && <p className="inline-success">{message}</p>}
              </>
            )}

            {modal === 'report' && (
              <SpecializedComplaintForm
                variant={formVariant}
                onSwitchVariant={setFormVariant}
                wards={wards}
                localities={localities}
                pickedLocation={pickedLocation}
                locationConfirmed={locationConfirmed}
                addressText={reportAddress}
                selectedArea={area}
                onSelectLocation={(loc, isConf) => {
                  setPickedLocation(loc)
                  setLocationConfirmed(isConf)
                }}
                onAddressChange={setReportAddress}
                onAreaChange={setArea}
                onChoosePhoto={choosePhoto}
                onChooseVoiceNote={chooseVoiceNote}
                onSubmitReport={submitSpecializedReport}
                inlineMessage={message}
                qrContent={
                  qrSource ? (
                    <div className="qr-preview">
                      <b>QR-tag reporting · prototype</b>
                      <small>Scan a QR code to preselect any Navsari locality.</small>
                      <button type="button" className="location-button" onClick={qrScanning ? stopQrScan : startQrScan}>
                        {qrScanning ? 'Stop camera scan' : 'Scan QR with camera'}
                      </button>
                      <video className="qr-camera-preview" ref={qrVideoRef} autoPlay playsInline muted hidden={!qrScanning} />
                      {qrScanMessage && <small className="voice-ready">{qrScanMessage}</small>}
                    </div>
                  ) : undefined
                }
              />
            )}

            {modal === 'track' && (
              <>
                <div className="dialog-heading">
                  <span className="section-label">COMPLAINT TRACKER · TIMELINE</span>
                  <h2>Track a complaint.</h2>
                  <p>Try SW-2048, SW-2039, SW-2026, or a complaint ID submitted in this session.</p>
                </div>
                <form className="track-dialog-form" onSubmit={(event) => event.preventDefault()}>
                  <input
                    aria-label="Complaint ID"
                    placeholder="Enter Complaint ID, e.g. SW-2048"
                    value={query}
                    onChange={(event) => setQuery(event.target.value)}
                  />
                  <button className="button-primary" type="submit">
                    Search <Icon name="arrow" />
                  </button>
                </form>
                {tracked ? (
                  <div className="report-result">
                    <div className="result-top">
                      <span>{tracked.id}</span>
                      <span className="status-chip"><i />{tracked.status}</span>
                    </div>
                    <h3>{tracked.category}</h3>
                    <p>
                      {tracked.locality || tracked.area} · {tracked.wardName || (tracked.wardNumber ? `Ward ${tracked.wardNumber}` : 'Pending ward mapping')} · {tracked.date}
                    </p>
                    <p className="track-location-note">
                      <b>Assigned Department:</b> {trackedMeta?.department || inferDepartment(tracked.category)}
                    </p>
                    {trackedMeta?.assignedWorker && (
                      <p className="track-location-note"><b>Assigned Crew:</b> {trackedMeta.assignedWorker}</p>
                    )}
                    {trackedMeta?.officialRemarks && (
                      <p className="track-location-note"><b>Latest Update:</b> {trackedMeta.officialRemarks}</p>
                    )}
                    {tracked.address && <p className="track-location-note"><b>Address:</b> {tracked.address}</p>}
                    {typeof tracked.latitude === 'number' && typeof tracked.longitude === 'number' && (
                      <p className="track-location-note">
                        <b>GPS:</b> {tracked.latitude.toFixed(5)}, {tracked.longitude.toFixed(5)}
                        {tracked.gpsAccuracy ? ` (±${tracked.gpsAccuracy}m)` : ''} · {formatDetectionLabel(tracked.detectionMethod)}
                      </p>
                    )}
                    {(tracked.image || tracked.afterImage) && (
                      <div className="evidence-pair">
                        {tracked.image && (
                          <figure>
                            <img className="tracked-photo" src={tracked.image} alt="Before photo attached to complaint" />
                            <figcaption>BEFORE · CITIZEN PHOTO</figcaption>
                          </figure>
                        )}
                        {tracked.afterImage && (
                          <figure>
                            <img className="tracked-photo" src={tracked.afterImage} alt="After photo attached as completion proof" />
                            <figcaption>AFTER · WORKER PROOF</figcaption>
                          </figure>
                        )}
                      </div>
                    )}
                    <div className="progress-line">
                      <i className="done" />
                      <i className={tracked.status !== 'Received (demo)' ? 'done' : ''} />
                      <i className={tracked.status === 'In progress' || tracked.status === 'Resolved' || tracked.status === 'Verified (demo)' ? 'done' : ''} />
                      <i className={tracked.status === 'Resolved' || tracked.status === 'Verified (demo)' ? 'done' : ''} />
                    </div>
                    <div className="progress-labels">
                      <span>Received</span>
                      <span>Assigned</span>
                      <span>In progress</span>
                      <span>Resolved</span>
                    </div>
                    {(tracked.status === 'Resolved' || tracked.status === 'Verified (demo)') && (
                      <button className="feedback-cta" onClick={() => openModal('feedback')}>
                        Rate this resolution <Icon name="arrow" />
                      </button>
                    )}
                  </div>
                ) : (
                  <div className="not-found">
                    <span>⌕</span>
                    <b>{query ? 'No complaint found with that ID.' : 'Enter a complaint ID to begin.'}</b>
                    <small>{query ? 'Check the ID or choose one of the sample references.' : 'Newly submitted complaints appear here immediately.'}</small>
                  </div>
                )}
                {tracked?.voiceNoteName && (
                  <div className="voice-track">
                    <span>
                      <b>Voice note attached</b>
                      <small>{tracked.voiceNoteName} · transcription unavailable</small>
                    </span>
                    <button type="button" className="location-button" onClick={() => tracked && void loadVoiceNote(tracked)}>
                      Load audio
                    </button>
                    {voicePlayback[tracked.id] && <audio controls src={voicePlayback[tracked.id]} />}
                  </div>
                )}
                {message && <p className="inline-success">{message}</p>}
              </>
            )}

            {modal === 'activity' && (
              <>
                <div className="dialog-heading">
                  <span className="section-label">COMMUNITY IDEAS · DEMO</span>
                  <h2>Suggest an activity.</h2>
                  <p>Share a sample neighbourhood cleanup or street-greening idea.</p>
                </div>
                <form
                  className="dialog-form"
                  onSubmit={(event) => {
                    event.preventDefault()
                    setMessage(`“${activityName}” is saved as a local demo suggestion.`)
                  }}
                >
                  <label className="field-caption" htmlFor="activity-name">ACTIVITY IDEA</label>
                  <input id="activity-name" value={activityName} onChange={(event) => setActivityName(event.target.value)} placeholder="e.g. A cleaner lane together" required />
                  <label className="field-caption" htmlFor="activity-area">NAVSARI LOCALITY</label>
                  <select id="activity-area">
                    {localities.map((loc) => <option key={loc.id} value={loc.name}>{loc.name}</option>)}
                  </select>
                  <button className="button-primary full" type="submit">
                    Save sample idea <Icon name="arrow" />
                  </button>
                </form>
                {message && <p className="inline-success">{message}</p>}
              </>
            )}

            {modal === 'feedback' && (
              <>
                <div className="dialog-heading">
                  <span className="section-label">CITIZEN FEEDBACK</span>
                  <h2>Share your feedback.</h2>
                  <p>Rate a resolved complaint or submit suggestions for Navsari civic services.</p>
                </div>
                <form className="dialog-form" onSubmit={saveFeedback}>
                  <label className="field-caption" htmlFor="feedback-report">COMPLAINT REFERENCE</label>
                  <select id="feedback-report" value={query} onChange={(event) => setQuery(event.target.value)}>
                    <option value="">General Civic Suggestion</option>
                    {reports.map((report) => <option key={report.id} value={report.id}>{report.id} · {report.category}</option>)}
                  </select>
                  <label className="field-caption" htmlFor="feedback-cat">FEEDBACK CATEGORY</label>
                  <select id="feedback-cat" value={feedbackCategory} onChange={(event) => setFeedbackCategory(event.target.value)}>
                    <option>Cleaning Quality</option>
                    <option>Response Speed</option>
                    <option>Staff &amp; Crew Behaviour</option>
                    <option>GPS &amp; Map Experience</option>
                    <option>General Civic Suggestion</option>
                  </select>
                  <span className="field-caption">SATISFACTION RATING</span>
                  <div className="rating-stars" role="group" aria-label="Select a rating from one to five">
                    {[1, 2, 3, 4, 5].map((star) => (
                      <button
                        type="button"
                        key={star}
                        aria-label={`${star} star${star > 1 ? 's' : ''}`}
                        aria-pressed={feedbackRating === star}
                        className={feedbackRating >= star ? 'selected' : ''}
                        onClick={() => setFeedbackRating(star)}
                      >
                        ★
                      </button>
                    ))}
                  </div>
                  <label className="field-caption" htmlFor="feedback-note">COMMENTS</label>
                  <textarea id="feedback-note" value={feedbackNote} onChange={(event) => setFeedbackNote(event.target.value)} rows={3} placeholder="Tell us what worked well or what should improve…" />
                  <button className="button-primary full" type="submit">
                    Submit Feedback <Icon name="arrow" />
                  </button>
                </form>
                {feedbackSaved && <p className="inline-success">Feedback recorded in local storage / SQLite demo.</p>}
                {message && <p className="inline-success">{message}</p>}
              </>
            )}
          </section>
        </div>
      )}

      {message && !modal && (
        <button className="toast" onClick={() => setMessage('')}>
          {message}
          <Icon name="close" />
        </button>
      )}

      <Suspense fallback={null}>
        <SwachAssistant onTriggerAction={handleAssistantAction} externalSignal={mascotSignal} />
      </Suspense>
    </main>
  )
}

export default App
