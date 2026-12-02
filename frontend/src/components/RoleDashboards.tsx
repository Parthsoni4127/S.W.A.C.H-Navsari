import { lazy, Suspense, useMemo, useState, type FormEvent } from 'react'
import BrandLogo from './BrandLogo'
import type { FormVariant, WorkflowMeta } from './ActionForms'
import type { LocalityRecord, WardRecord } from '../data/navsariLocations'

const AdminLocationManager = lazy(() => import('../AdminLocationManager'))

export type DashboardRole = 'Citizen' | 'Officer' | 'Sanitation Worker' | 'Municipal Admin'

export type DashboardReport = {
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
  latitude?: number | null
  longitude?: number | null
  address?: string | null
  locality?: string | null
  wardId?: number | null
  wardNumber?: number | null
  wardName?: string | null
  detectionMethod?: string | null
  gpsAccuracy?: number | null
}

type RoleDashboardsProps = {
  role: DashboardRole
  user: string
  reports: DashboardReport[]
  wards: WardRecord[]
  localities: LocalityRecord[]
  workflowMeta: Record<string, WorkflowMeta>
  proofPhotoNames: Record<string, string>
  feedbackItems: { reportId: string; rating: number; note: string; createdAt: string }[]
  apiConnected: boolean
  onOpenReportForm: (variant: FormVariant) => void
  onOpenTrack: (reportId: string) => void
  onOpenFeedback: () => void
  onGoToMap: (wardId?: number | 'all', locality?: string) => void
  onUpdateStatus: (id: string, status: string) => Promise<void>
  onAddCompletionProof: (id: string, file?: File) => Promise<void>
  onUpdateWorkflowMeta: (id: string, patch: Partial<WorkflowMeta>) => void
  onWardsChange: (next: WardRecord[]) => void
  onLocalitiesChange: (next: LocalityRecord[]) => void
  onReportsRefresh: () => void
  onRefreshFeedback: () => void
  onNotify: (msg: string) => void
}

const CREW_OPTIONS = [
  'Crew A · Central Navsari',
  'Crew B · Vijalpur & Eru',
  'Crew C · Kabilpore & East',
  'Drainage Rapid Unit 1',
  'Public Sanitation Team 2',
]

function inferDepartment(category: string): string {
  const c = category.toLowerCase()
  if (c.includes('drain')) return 'Water & Drainage Engineering'
  if (c.includes('road') || c.includes('sweep')) return 'Street Sweeping & Sanitation'
  if (c.includes('toilet')) return 'Public Health & Sanitation'
  return 'Solid Waste Management Dept.'
}

export default function RoleDashboards({
  role,
  user,
  reports,
  wards,
  localities,
  workflowMeta,
  proofPhotoNames,
  feedbackItems,
  apiConnected,
  onOpenReportForm,
  onOpenTrack,
  onOpenFeedback,
  onGoToMap,
  onUpdateStatus,
  onAddCompletionProof,
  onUpdateWorkflowMeta,
  onWardsChange,
  onLocalitiesChange,
  onReportsRefresh,
  onRefreshFeedback,
  onNotify,
}: RoleDashboardsProps) {
  const [adminWardFilter, setAdminWardFilter] = useState('all')
  const [adminLocalityFilter, setAdminLocalityFilter] = useState('all')
  const [officerTargetId, setOfficerTargetId] = useState<string | null>(null)
  const [officerWorker, setOfficerWorker] = useState(CREW_OPTIONS[0])
  const [officerPriority, setOfficerPriority] = useState<'Normal' | 'High' | 'Urgent'>('High')
  const [officerRemark, setOfficerRemark] = useState('')

  const openReports = useMemo(
    () => reports.filter((r) => r.status !== 'Resolved' && r.status !== 'Verified (demo)'),
    [reports],
  )
  const resolvedReports = useMemo(
    () => reports.filter((r) => r.status === 'Resolved' || r.status === 'Verified (demo)'),
    [reports],
  )
  const resolutionRate = reports.length ? Math.round((resolvedReports.length / reports.length) * 100) : 0

  const filteredAdminReports = useMemo(() => {
    return reports.filter((r) => {
      if (adminWardFilter === 'unassigned' && r.wardId != null) return false
      if (adminWardFilter !== 'all' && adminWardFilter !== 'unassigned' && r.wardId !== Number(adminWardFilter)) return false
      if (adminLocalityFilter !== 'all' && (r.locality || r.area).toLowerCase() !== adminLocalityFilter.toLowerCase()) return false
      return true
    })
  }, [reports, adminWardFilter, adminLocalityFilter])

  const categoryBreakdown = useMemo(() => {
    const counts = new Map<string, number>()
    reports.forEach((r) => {
      const label = r.category.split(':')[0]
      counts.set(label, (counts.get(label) ?? 0) + 1)
    })
    return [...counts.entries()].sort((a, b) => b[1] - a[1])
  }, [reports])

  const officerTarget = reports.find((r) => r.id === officerTargetId) ?? null

  function openOfficerModal(report: DashboardReport) {
    const existing = workflowMeta[report.id]
    setOfficerTargetId(report.id)
    setOfficerWorker(existing?.assignedWorker || CREW_OPTIONS[0])
    setOfficerPriority(existing?.priority || 'Normal')
    setOfficerRemark(existing?.officialRemarks || '')
  }

  async function saveOfficerDispatch(e: FormEvent) {
    e.preventDefault()
    if (!officerTarget) return
    onUpdateWorkflowMeta(officerTarget.id, {
      department: workflowMeta[officerTarget.id]?.department || inferDepartment(officerTarget.category),
      assignedWorker: officerWorker,
      priority: officerPriority,
      officialRemarks: officerRemark.trim() || 'Assigned by Municipal Officer for field inspection.',
    })
    if (officerTarget.status === 'Received (demo)') {
      await onUpdateStatus(officerTarget.id, 'Crew assigned')
    }
    onNotify(`Officer action saved for ${officerTarget.id}: assigned to ${officerWorker} (${officerPriority} priority).`)
    setOfficerTargetId(null)
  }

  async function verifyOfficerResolution(report: DashboardReport, approve: boolean) {
    if (approve && !report.afterImage) {
      onNotify(`Cannot approve ${report.id}: waiting for Sanitation Worker completion photo.`)
      return
    }
    onUpdateWorkflowMeta(report.id, {
      verificationDecision: approve ? 'Approved' : 'Rejected',
      officialRemarks:
        officerRemark.trim() ||
        (approve ? 'Completion verified and approved by Officer.' : 'Reopened by Officer — additional cleanup needed.'),
    })
    await onUpdateStatus(report.id, approve ? 'Verified (demo)' : 'In progress')
    setOfficerTargetId(null)
  }

  return (
    <section className="role-dashboard section-wrap reveal-in" aria-label={`${role} dashboard`}>
      <div className="section-heading dashboard-top-head">
        <div className="dashboard-brand-row">
          <BrandLogo size="sm" subtitle={`${role.toUpperCase()} PORTAL`} />
          <div>
            <span className="section-label">SIGNED IN AS {role.toUpperCase()}</span>
            <h2>
              {role === 'Citizen'
                ? `Welcome, ${user}.`
                : role === 'Officer'
                  ? 'Officer Dispatch & Verification Desk.'
                  : role === 'Sanitation Worker'
                    ? 'Field Worker Task Queue.'
                    : 'Municipal Admin Operations Overview.'}
            </h2>
            <p>
              Unified location &amp; complaint workflow · {apiConnected ? 'Synced with local SQLite API' : 'Local browser preview'}.
            </p>
          </div>
        </div>
        <span className="sample-badge">
          <i /> {apiConnected ? 'SQLITE CONNECTED' : 'LOCAL DEMO'}
        </span>
      </div>

      {/* KPI Summary Cards */}
      <div className="role-summary-grid">
        <article className="role-summary glass">
          <small>{role === 'Citizen' ? 'TOTAL REPORTS' : 'PENDING COMPLAINTS'}</small>
          <strong>{role === 'Citizen' ? reports.length : openReports.length}</strong>
          <span>{role === 'Citizen' ? 'Tracked across Navsari wards' : 'Requiring crew or officer action'}</span>
        </article>
        <article className="role-summary glass">
          <small>RESOLUTION PROGRESS</small>
          <strong>{resolutionRate}%</strong>
          <span>{resolvedReports.length} resolved or verified in preview</span>
        </article>
        <article className="role-summary glass role-action">
          <small>{role === 'Citizen' ? 'QUICK REPORT ACTIONS' : 'CITY MAP & DISPATCH'}</small>
          <div className="role-quick-btns">
            {role === 'Citizen' ? (
              <>
                <button type="button" className="button-primary" onClick={() => onOpenReportForm('garbage')}>
                  Garbage
                </button>
                <button type="button" className="button-glass" onClick={() => onOpenReportForm('drainage')}>
                  Drainage
                </button>
                <button type="button" className="button-glass" onClick={() => onOpenReportForm('road')}>
                  Road
                </button>
                <button type="button" className="button-glass" onClick={() => onOpenReportForm('toilet')}>
                  Toilet
                </button>
              </>
            ) : (
              <button type="button" className="button-primary" onClick={() => onGoToMap('all')}>
                Open Interactive City Map →
              </button>
            )}
          </div>
        </article>
      </div>

      {/* Role-specific Worklist */}
      <div className="role-worklist glass">
        <div className="card-heading" style={{ flexWrap: 'wrap', gap: 12 }}>
          <div>
            <span className="micro-label">
              {role === 'Citizen'
                ? 'RECENT COMPLAINTS & TIMELINES'
                : role === 'Officer'
                  ? 'WARD DISPATCH & WORK VERIFICATION'
                  : role === 'Sanitation Worker'
                    ? 'FIELD TASK EXECUTION'
                    : 'CITY COMPLAINT & LOCATION QUEUE'}
            </span>
            <h3>
              {role === 'Citizen'
                ? 'Your community complaint activity'
                : role === 'Officer'
                  ? 'Assign crews, set priority & verify resolutions'
                  : role === 'Sanitation Worker'
                    ? 'Accept assignments & upload completion proof'
                    : 'All Navsari reports by ward & locality'}
            </h3>
          </div>

          {(role === 'Municipal Admin' || role === 'Officer') && (
            <div className="admin-queue-filters">
              <select aria-label="Filter by ward" value={adminWardFilter} onChange={(e) => setAdminWardFilter(e.target.value)}>
                <option value="all">All 13 Wards</option>
                <option value="unassigned">Pending Ward Mapping</option>
                {wards.map((w) => (
                  <option key={w.id} value={w.id}>{w.wardName}</option>
                ))}
              </select>
              <select aria-label="Filter by locality" value={adminLocalityFilter} onChange={(e) => setAdminLocalityFilter(e.target.value)}>
                <option value="all">All Localities</option>
                {localities.map((l) => (
                  <option key={l.id} value={l.name}>{l.name}</option>
                ))}
              </select>
            </div>
          )}

          <button type="button" className="subtle-button" onClick={() => onOpenTrack('')}>
            Track by ID →
          </button>
        </div>

        <div className="role-report-list">
          {(role === 'Citizen'
            ? reports.slice(0, 6)
            : role === 'Sanitation Worker'
              ? openReports.slice(0, 8)
              : filteredAdminReports.slice(0, 10)
          ).map((report) => {
            const meta = workflowMeta[report.id]
            const dept = meta?.department || inferDepartment(report.category)
            const locName = report.locality || report.area
            return (
              <article className="role-report-row" key={report.id}>
                <span className="role-report-mark" aria-hidden="true">📍</span>
                <span className="role-report-main">
                  <b>
                    {report.category} · {locName}
                    {meta?.priority && meta.priority !== 'Normal' ? ` · [${meta.priority}]` : ''}
                  </b>
                  <small>
                    {report.id} · {dept} · {report.wardName || (report.wardNumber ? `Ward ${report.wardNumber}` : 'Pending ward mapping')} · {report.date}
                    {typeof report.latitude === 'number' && typeof report.longitude === 'number'
                      ? ` · (${report.latitude.toFixed(4)}, ${report.longitude.toFixed(4)})`
                      : ''}
                    {meta?.assignedWorker ? ` · Assigned: ${meta.assignedWorker}` : ''}
                    {proofPhotoNames[report.id] ? ` · Proof: ${proofPhotoNames[report.id]}` : ''}
                  </small>
                </span>

                <span className="role-report-status">
                  {report.status}
                  {meta?.workerProgress && role === 'Sanitation Worker' ? ` (${meta.workerProgress})` : ''}
                </span>

                <div className="role-row-controls">
                  {role === 'Citizen' && (
                    <button type="button" className="row-action" onClick={() => onOpenTrack(report.id)}>
                      Timeline →
                    </button>
                  )}

                  {role === 'Officer' && (
                    <>
                      <button type="button" className="row-action" onClick={() => openOfficerModal(report)}>
                        Assign / Verify
                      </button>
                      <button type="button" className="row-action" onClick={() => onGoToMap(report.wardId ?? 'all', locName)}>
                        Map
                      </button>
                    </>
                  )}

                  {role === 'Sanitation Worker' && (
                    <>
                      <select
                        aria-label={`Work progress for ${report.id}`}
                        value={meta?.workerProgress || 'Pending Acceptance'}
                        onChange={(e) => {
                          const nextProg = e.target.value as WorkflowMeta['workerProgress']
                          onUpdateWorkflowMeta(report.id, { workerProgress: nextProg })
                          if (nextProg === 'Accepted' || nextProg === 'On Site' || nextProg === 'In Progress') {
                            void onUpdateStatus(report.id, 'In progress')
                          }
                        }}
                      >
                        <option>Pending Acceptance</option>
                        <option>Accepted</option>
                        <option>On Site</option>
                        <option>In Progress</option>
                        <option>Submitted for Verification</option>
                      </select>
                      <label className="proof-upload">
                        {proofPhotoNames[report.id] || report.afterImage ? 'Proof added ✓' : 'Upload after-photo'}
                        <input
                          type="file"
                          accept="image/*"
                          onChange={(e) => {
                            onUpdateWorkflowMeta(report.id, { workerProgress: 'Submitted for Verification' })
                            void onAddCompletionProof(report.id, e.target.files?.[0])
                          }}
                        />
                      </label>
                    </>
                  )}

                  {role === 'Municipal Admin' && (
                    <select
                      aria-label={`Update status for ${report.id}`}
                      value={report.status}
                      onChange={(e) => void onUpdateStatus(report.id, e.target.value)}
                    >
                      <option>Received (demo)</option>
                      <option>Crew assigned</option>
                      <option>In progress</option>
                      <option>Resolved</option>
                      <option value="Verified (demo)" disabled={!report.afterImage}>
                        Verified (demo) · needs after-photo
                      </option>
                    </select>
                  )}
                </div>
              </article>
            )
          })}
        </div>

        {/* Officer Dispatch & Verification Inline Modal */}
        {role === 'Officer' && officerTarget && (
          <form className="officer-action-card" onSubmit={saveOfficerDispatch}>
            <div className="card-heading">
              <div>
                <span className="micro-label">OFFICER ACTION PANEL · {officerTarget.id}</span>
                <h4>{officerTarget.category} — {officerTarget.locality || officerTarget.area}</h4>
              </div>
              <button type="button" className="subtle-button" onClick={() => setOfficerTargetId(null)}>Close</button>
            </div>
            {(officerTarget.image || officerTarget.afterImage) && (
              <div className="evidence-pair">
                {officerTarget.image && (
                  <figure>
                    <img className="tracked-photo" src={officerTarget.image} alt="Citizen before evidence" />
                    <figcaption>BEFORE PHOTO</figcaption>
                  </figure>
                )}
                {officerTarget.afterImage && (
                  <figure>
                    <img className="tracked-photo" src={officerTarget.afterImage} alt="Worker completion proof" />
                    <figcaption>WORKER COMPLETION PROOF</figcaption>
                  </figure>
                )}
              </div>
            )}
            <div className="officer-form-grid">
              <div>
                <label className="field-caption" htmlFor="officer-worker">ASSIGN WORKER / CREW</label>
                <select id="officer-worker" value={officerWorker} onChange={(e) => setOfficerWorker(e.target.value)}>
                  {CREW_OPTIONS.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </div>
              <div>
                <label className="field-caption" htmlFor="officer-prio">PRIORITY</label>
                <select id="officer-prio" value={officerPriority} onChange={(e) => setOfficerPriority(e.target.value as 'Normal' | 'High' | 'Urgent')}>
                  <option value="Normal">Normal</option>
                  <option value="High">High</option>
                  <option value="Urgent">Urgent</option>
                </select>
              </div>
            </div>
            <label className="field-caption" htmlFor="officer-remarks">OFFICIAL REMARKS</label>
            <textarea
              id="officer-remarks"
              rows={2}
              value={officerRemark}
              onChange={(e) => setOfficerRemark(e.target.value)}
              placeholder="Inspection instructions or verification notes…"
            />
            <div className="officer-action-btns">
              <button type="submit" className="button-primary">Save Assignment &amp; Remarks</button>
              <button type="button" className="loc-gps-btn" onClick={() => void verifyOfficerResolution(officerTarget, true)}>
                Approve Resolution ✓
              </button>
              <button type="button" className="loc-secondary-btn" onClick={() => void verifyOfficerResolution(officerTarget, false)}>
                Reject / Reopen
              </button>
            </div>
          </form>
        )}

        {/* Admin Analytics, Distribution, Demo Role Directory & Location Manager */}
        {role === 'Municipal Admin' && (
          <>
            <div className="ward-board">
              <div>
                <span className="micro-label">COMPLAINT DISTRIBUTION BY CATEGORY</span>
                <small>Live breakdown across all active and resolved Navsari records.</small>
              </div>
              {categoryBreakdown.map(([cat, count], idx) => (
                <div className="ward-row" key={cat}>
                  <b>{String(idx + 1).padStart(2, '0')}</b>
                  <span>
                    {cat}
                    <i style={{ width: `${Math.max(8, Math.min(100, (count / Math.max(1, reports.length)) * 100))}%` }} />
                  </span>
                  <strong>{count}</strong>
                </div>
              ))}
            </div>

            <div className="admin-users-box">
              <span className="micro-label">ROLE ACCESS PREVIEW · DEMO DIRECTORY</span>
              <div className="admin-role-pills">
                <span><b>Citizen</b> — Submit 4 specialized forms, GPS detect &amp; track</span>
                <span><b>Officer</b> — Ward analytics, crew assignment &amp; verification</span>
                <span><b>Sanitation Worker</b> — Task queue, progress &amp; after-photo proof</span>
                <span><b>Municipal Admin</b> — Wards, GeoJSON boundaries &amp; localities</span>
              </div>
            </div>

            <Suspense fallback={<div className="loc-status-banner">Loading Ward &amp; Locality Manager…</div>}>
              <AdminLocationManager
                wards={wards}
                localities={localities}
                reports={reports}
                onWardsChange={onWardsChange}
                onLocalitiesChange={onLocalitiesChange}
                onReportsRefresh={onReportsRefresh}
                onNotify={onNotify}
                onViewOnMap={(wardId, locName) => onGoToMap(wardId, locName)}
              />
            </Suspense>

            <div className="feedback-review">
              <div className="card-heading">
                <div>
                  <span className="micro-label">SUGGESTIONS DESK · LOCAL API</span>
                  <h3>Recent citizen feedback</h3>
                </div>
                <button type="button" className="subtle-button" onClick={onRefreshFeedback}>Refresh →</button>
              </div>
              {feedbackItems.filter((item) => item.note.trim()).length ? (
                feedbackItems
                  .filter((item) => item.note.trim())
                  .slice(0, 5)
                  .map((item, index) => (
                    <div className="feedback-row" key={`${item.reportId}-${item.createdAt}-${index}`}>
                      <span>{'★'.repeat(item.rating)}<small>{item.reportId}</small></span>
                      <p>{item.note}</p>
                    </div>
                  ))
              ) : (
                <p className="empty-note">No sample suggestions received yet.</p>
              )}
            </div>
          </>
        )}

        {role === 'Citizen' && (
          <button type="button" className="feedback-cta" onClick={onOpenFeedback}>
            Rate a resolved report or share civic feedback →
          </button>
        )}
      </div>
    </section>
  )
}
