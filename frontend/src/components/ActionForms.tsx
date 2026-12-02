import { lazy, Suspense, useState, type FormEvent } from 'react'
import type { DetectedLocation, LocalityRecord, WardRecord } from '../data/navsariLocations'

const LocationPicker = lazy(() => import('../LocationPicker'))

export type FormVariant = 'garbage' | 'drainage' | 'road' | 'toilet'

export type WorkflowMeta = {
  department: string
  priority: 'Normal' | 'High' | 'Urgent'
  assignedWorker?: string
  officialRemarks?: string
  workerProgress?: 'Pending Acceptance' | 'Accepted' | 'On Site' | 'In Progress' | 'Submitted for Verification'
  verificationDecision?: 'Pending' | 'Approved' | 'Rejected'
}

export type SpecializedSubmitPayload = {
  variant: FormVariant
  category: string
  department: string
  priority: 'Normal' | 'High' | 'Urgent'
  details: string
  photo: string
  voiceNoteName: string
  voiceNoteData: string
  area: string
  address: string
  pickedLocation: DetectedLocation | null
}

type SpecializedFormsProps = {
  variant: FormVariant
  onSwitchVariant: (next: FormVariant) => void
  wards: WardRecord[]
  localities: LocalityRecord[]
  pickedLocation: DetectedLocation | null
  locationConfirmed: boolean
  addressText: string
  selectedArea: string
  onSelectLocation: (loc: DetectedLocation, confirmed: boolean) => void
  onAddressChange: (addr: string) => void
  onAreaChange: (name: string) => void
  qrContent?: React.ReactNode
  onChoosePhoto: (file?: File) => Promise<string>
  onChooseVoiceNote: (file?: File) => Promise<{ name: string; data: string } | null>
  onSubmitReport: (payload: SpecializedSubmitPayload) => Promise<void>
  inlineMessage: string
}

const VARIANT_META: Record<
  FormVariant,
  { title: string; subtitle: string; department: string; badge: string }
> = {
  garbage: {
    title: 'Report Garbage Complaint',
    subtitle: 'Overflowing bins, uncollected waste, roadside litter piles, or illegal dumping.',
    department: 'Solid Waste Management Dept.',
    badge: 'SOLID WASTE',
  },
  drainage: {
    title: 'Report Drainage Problem',
    subtitle: 'Blocked storm drains, sewage overflow, street waterlogging, or open manholes.',
    department: 'Water & Drainage Engineering',
    badge: 'DRAINAGE & SEWER',
  },
  road: {
    title: 'Report Road Cleaning Issue',
    subtitle: 'Dust accumulation, market sweeping, fallen leaves, or street debris clearance.',
    department: 'Street Sweeping & Sanitation',
    badge: 'ROAD SANITATION',
  },
  toilet: {
    title: 'Report Public Toilet Issue',
    subtitle: 'Sanitation, water supply, plumbing, or lighting complaints at public facilities.',
    department: 'Public Health & Sanitation',
    badge: 'PUBLIC SANITATION',
  },
}

export function SpecializedComplaintForm({
  variant,
  onSwitchVariant,
  wards,
  localities,
  pickedLocation,
  locationConfirmed,
  addressText,
  selectedArea,
  onSelectLocation,
  onAddressChange,
  onAreaChange,
  qrContent,
  onChoosePhoto,
  onChooseVoiceNote,
  onSubmitReport,
  inlineMessage,
}: SpecializedFormsProps) {
  const meta = VARIANT_META[variant]
  const [submitting, setSubmitting] = useState(false)
  const [errorMsg, setErrorMsg] = useState('')
  const [photo, setPhoto] = useState('')
  const [voiceName, setVoiceName] = useState('')
  const [voiceData, setVoiceData] = useState('')

  // A. Garbage-specific fields
  const [garbageType, setGarbageType] = useState('Overflowing bin')
  const [wasteVolume, setWasteVolume] = useState('Medium (cart / 3–5 bags)')
  const [garbageDesc, setGarbageDesc] = useState('')

  // B. Drainage-specific fields
  const [drainageType, setDrainageType] = useState('Blocked stormwater drain')
  const [urgency, setUrgency] = useState<'Normal' | 'High' | 'Urgent'>('High')
  const [drainageDesc, setDrainageDesc] = useState('')

  // C. Road cleaning-specific fields
  const [roadIssueType, setRoadIssueType] = useState('Street sweeping needed')
  const [roadStretch, setRoadStretch] = useState('')
  const [roadDesc, setRoadDesc] = useState('')

  // D. Public toilet-specific fields
  const [facilityLocation, setFacilityLocation] = useState('Dudhia Talav Public Toilet')
  const [toiletProblem, setToiletProblem] = useState('Sanitation & cleaning required')
  const [toiletDesc, setToiletDesc] = useState('')

  async function handlePhotoInput(file?: File) {
    setErrorMsg('')
    const dataUrl = await onChoosePhoto(file)
    if (dataUrl) setPhoto(dataUrl)
  }

  async function handleVoiceInput(file?: File) {
    const res = await onChooseVoiceNote(file)
    if (res) {
      setVoiceName(res.name)
      setVoiceData(res.data)
    }
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault()
    setErrorMsg('')

    let category: string
    let priority: 'Normal' | 'High' | 'Urgent'
    let details: string

    if (variant === 'garbage') {
      if (garbageDesc.trim().length < 5) {
        setErrorMsg('Please describe the garbage issue (at least 5 characters).')
        return
      }
      category = garbageType
      priority = wasteVolume.startsWith('Large') ? 'High' : 'Normal'
      details = `[Garbage · ${wasteVolume}] ${garbageDesc.trim()}`
    } else if (variant === 'drainage') {
      if (drainageDesc.trim().length < 5) {
        setErrorMsg('Please describe the drainage problem (at least 5 characters).')
        return
      }
      category = `Drainage: ${drainageType}`
      priority = urgency
      details = `[Drainage · Urgency: ${urgency}] ${drainageDesc.trim()}`
    } else if (variant === 'road') {
      if (roadStretch.trim().length < 3) {
        setErrorMsg('Please specify the road name or public stretch.')
        return
      }
      category = `Road cleaning: ${roadIssueType}`
      priority = roadIssueType.includes('Bio-waste') ? 'High' : 'Normal'
      details = `[Road: ${roadStretch.trim()}] ${roadDesc.trim() || roadIssueType}`
    } else {
      if (toiletDesc.trim().length < 5) {
        setErrorMsg('Please describe the public toilet issue (at least 5 characters).')
        return
      }
      category = `Public toilet: ${toiletProblem}`
      priority = toiletProblem.includes('Water') || toiletProblem.includes('Sanitation') ? 'High' : 'Normal'
      details = `[Facility: ${facilityLocation}] ${toiletDesc.trim()}`
    }

    setSubmitting(true)
    try {
      await onSubmitReport({
        variant,
        category,
        department: meta.department,
        priority,
        details,
        photo,
        voiceNoteName: voiceName,
        voiceNoteData: voiceData,
        area: selectedArea,
        address: addressText,
        pickedLocation,
      })
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="specialized-form-wrap">
      <div className="dialog-heading">
        <span className="section-label">{meta.badge} · {meta.department}</span>
        <h2>{meta.title}</h2>
        <p>{meta.subtitle}</p>
      </div>

      {/* Dedicated Form Switcher */}
      <div className="form-variant-tabs" role="tablist" aria-label="Choose complaint form">
        {(
          [
            ['garbage', 'Garbage'],
            ['drainage', 'Drainage'],
            ['road', 'Road Cleaning'],
            ['toilet', 'Public Toilet'],
          ] as const
        ).map(([id, label]) => (
          <button
            key={id}
            type="button"
            role="tab"
            aria-selected={variant === id}
            className={`form-variant-tab${variant === id ? ' active' : ''}`}
            onClick={() => {
              setErrorMsg('')
              onSwitchVariant(id)
            }}
          >
            {label}
          </button>
        ))}
      </div>

      {qrContent}

      <form className="dialog-form report-form" onSubmit={handleSubmit} noValidate>
        {variant === 'garbage' && (
          <>
            <label className="field-caption" htmlFor="garbage-cat">GARBAGE COMPLAINT CATEGORY</label>
            <select id="garbage-cat" value={garbageType} onChange={(e) => setGarbageType(e.target.value)}>
              <option>Overflowing bin</option>
              <option>Street litter</option>
              <option>Missed collection</option>
              <option>Illegal dumping</option>
              <option>Other cleanliness concern</option>
            </select>

            <label className="field-caption" htmlFor="garbage-vol">ESTIMATED WASTE VOLUME</label>
            <select id="garbage-vol" value={wasteVolume} onChange={(e) => setWasteVolume(e.target.value)}>
              <option>Small (1–2 bags)</option>
              <option>Medium (cart / 3–5 bags)</option>
              <option>Large (truck / tipper required)</option>
            </select>

            <label className="field-caption" htmlFor="garbage-desc">DESCRIPTION</label>
            <textarea
              id="garbage-desc"
              rows={3}
              value={garbageDesc}
              onChange={(e) => setGarbageDesc(e.target.value)}
              placeholder="Describe the waste pile, bin overflow, or missed pickup…"
              required
            />
          </>
        )}

        {variant === 'drainage' && (
          <>
            <label className="field-caption" htmlFor="drain-type">DRAINAGE ISSUE TYPE</label>
            <select id="drain-type" value={drainageType} onChange={(e) => setDrainageType(e.target.value)}>
              <option>Blocked stormwater drain</option>
              <option>Sewage overflow</option>
              <option>Street waterlogging</option>
              <option>Broken / open manhole cover</option>
            </select>

            <label className="field-caption" htmlFor="drain-urgency">URGENCY LEVEL</label>
            <select
              id="drain-urgency"
              value={urgency}
              onChange={(e) => setUrgency(e.target.value as 'Normal' | 'High' | 'Urgent')}
            >
              <option value="Normal">Normal — Minor blockage</option>
              <option value="High">High — Overflow affecting traffic / homes</option>
              <option value="Urgent">Urgent — Open manhole or severe health hazard</option>
            </select>

            <label className="field-caption" htmlFor="drain-desc">DRAINAGE DESCRIPTION</label>
            <textarea
              id="drain-desc"
              rows={3}
              value={drainageDesc}
              onChange={(e) => setDrainageDesc(e.target.value)}
              placeholder="Describe water flow blockage, odor, or safety hazard…"
              required
            />
          </>
        )}

        {variant === 'road' && (
          <>
            <label className="field-caption" htmlFor="road-type">CLEANING ISSUE TYPE</label>
            <select id="road-type" value={roadIssueType} onChange={(e) => setRoadIssueType(e.target.value)}>
              <option>Street sweeping needed</option>
              <option>Dust / sand accumulation</option>
              <option>Fallen leaves &amp; garden debris</option>
              <option>Bio-waste / dead animal clearance</option>
            </select>

            <label className="field-caption" htmlFor="road-stretch">ROAD OR PUBLIC AREA DETAILS</label>
            <input
              id="road-stretch"
              type="text"
              value={roadStretch}
              onChange={(e) => setRoadStretch(e.target.value)}
              placeholder="e.g. Near Clock Tower Circle, Sayaji Road stretch"
              required
            />

            <label className="field-caption" htmlFor="road-desc">ADDITIONAL NOTES (OPTIONAL)</label>
            <textarea
              id="road-desc"
              rows={2}
              value={roadDesc}
              onChange={(e) => setRoadDesc(e.target.value)}
              placeholder="Traffic timing, market stretch, or side-lane landmark…"
            />
          </>
        )}

        {variant === 'toilet' && (
          <>
            <label className="field-caption" htmlFor="toilet-facility">PUBLIC FACILITY LOCATION</label>
            <select
              id="toilet-facility"
              value={facilityLocation}
              onChange={(e) => setFacilityLocation(e.target.value)}
            >
              <option>Dudhia Talav Public Toilet</option>
              <option>Navsari Railway Station Complex</option>
              <option>Navsari Central Bus Stand Facility</option>
              <option>Lunsikui Market Public Toilet</option>
              <option>Vijalpur Main Road Facility</option>
              <option>Other Public Toilet Facility</option>
            </select>

            <label className="field-caption" htmlFor="toilet-prob">PROBLEM CATEGORY</label>
            <select id="toilet-prob" value={toiletProblem} onChange={(e) => setToiletProblem(e.target.value)}>
              <option>Sanitation &amp; cleaning required</option>
              <option>Water supply failure</option>
              <option>Broken door / plumbing / tap</option>
              <option>Lighting or lock safety issue</option>
            </select>

            <label className="field-caption" htmlFor="toilet-desc">FACILITY ISSUE DETAILS</label>
            <textarea
              id="toilet-desc"
              rows={3}
              value={toiletDesc}
              onChange={(e) => setToiletDesc(e.target.value)}
              placeholder="Describe the facility block, floor, or specific maintenance issue…"
              required
            />
          </>
        )}

        <span className="field-caption">GPS LOCATION, WARD &amp; MAP PIN</span>
        <Suspense fallback={<div className="loc-status-banner">Loading Navsari location tools…</div>}>
          <LocationPicker
            wards={wards}
            localities={localities}
            value={pickedLocation}
            confirmed={locationConfirmed}
            addressText={addressText}
            selectedLocalityName={selectedArea}
            onSelectLocation={onSelectLocation}
            onAddressChange={onAddressChange}
            onLocalityNameChange={onAreaChange}
            gpsLabel="Use My Current Location"
          />
        </Suspense>

        <label className="field-caption" htmlFor={`photo-${variant}`}>
          PHOTO EVIDENCE <small>Optional · image up to 8 MB</small>
        </label>
        <label className="upload-box" htmlFor={`photo-${variant}`}>
          {photo ? (
            <img src={photo} alt="Uploaded complaint preview" />
          ) : (
            <span>📷</span>
          )}
          <div>
            <b>{photo ? 'Photo attached — click to replace' : 'Upload or capture photo'}</b>
            <small>Image preview &amp; size validation active; AI check unavailable.</small>
          </div>
          <input
            id={`photo-${variant}`}
            type="file"
            accept="image/*"
            onChange={(e) => void handlePhotoInput(e.target.files?.[0])}
          />
        </label>

        {variant === 'garbage' && (
          <>
            <label className="field-caption" htmlFor="voice-note-garbage">
              VOICE NOTE <small>Optional · audio up to 1 MB</small>
            </label>
            <input
              id="voice-note-garbage"
              className="audio-input"
              type="file"
              accept="audio/*"
              onChange={(e) => void handleVoiceInput(e.target.files?.[0])}
            />
            {voiceName && <small className="voice-ready">Audio attached: {voiceName}</small>}
          </>
        )}

        {errorMsg && <p className="inline-error" role="alert">{errorMsg}</p>}
        {inlineMessage && <p className="inline-success">{inlineMessage}</p>}

        <button className="button-primary full" type="submit" disabled={submitting}>
          {submitting ? 'Submitting complaint…' : `Submit ${meta.title.replace('Report ', '')} →`}
        </button>
      </form>
    </div>
  )
}
