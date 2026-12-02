import { useMemo, useState, type FormEvent } from 'react'
import { type LocalityRecord, type WardRecord } from './data/navsariLocations'
import { apiBase, parseWardGeoJsonInput, saveStoredLocalities, saveStoredWards } from './utils/locationService'

export type AdminReportItem = {
  id: string
  category: string
  area: string
  status: string
  date: string
  locality?: string | null
  wardId?: number | null
  wardNumber?: number | null
  wardName?: string | null
  latitude?: number | null
  longitude?: number | null
  address?: string | null
  detectionMethod?: string | null
  gpsAccuracy?: number | null
}

type AdminLocationManagerProps = {
  wards: WardRecord[]
  localities: LocalityRecord[]
  reports: AdminReportItem[]
  onWardsChange: (next: WardRecord[]) => void
  onLocalitiesChange: (next: LocalityRecord[]) => void
  onReportsRefresh?: () => void
  onNotify: (msg: string) => void
  onViewOnMap: (wardId: number | 'all', localityName?: string) => void
}

export default function AdminLocationManager({
  wards,
  localities,
  reports,
  onWardsChange,
  onLocalitiesChange,
  onReportsRefresh,
  onNotify,
  onViewOnMap,
}: AdminLocationManagerProps) {
  const [tab, setTab] = useState<'wards' | 'localities' | 'boundaries' | 'analytics'>('wards')
  const [filterWardId, setFilterWardId] = useState<string>('all')
  const [locSearch, setLocSearch] = useState('')

  // Add locality form
  const [newName, setNewName] = useState('')
  const [newType, setNewType] = useState('Locality')
  const [newPin, setNewPin] = useState('396445')
  const [newLat, setNewLat] = useState('20.9467')
  const [newLon, setNewLon] = useState('72.9270')
  const [newWardId, setNewWardId] = useState<string>('')
  const [newAliases, setNewAliases] = useState('')

  // Edit locality inline
  const [editingId, setEditingId] = useState<number | null>(null)
  const [editName, setEditName] = useState('')
  const [editType, setEditType] = useState('Locality')
  const [editPin, setEditPin] = useState('')
  const [editLat, setEditLat] = useState('')
  const [editLon, setEditLon] = useState('')
  const [editWardId, setEditWardId] = useState<string>('')

  // Boundary GeoJSON editor
  const [boundaryWardId, setBoundaryWardId] = useState<number>(wards[0]?.id ?? 1)
  const [boundaryText, setBoundaryText] = useState('')
  const [boundarySourceNote, setBoundarySourceNote] = useState('')
  const [boundaryVerified, setBoundaryVerified] = useState(true)

  const selectedBoundaryWard = wards.find((w) => w.id === boundaryWardId) ?? wards[0]

  function loadWardIntoEditor(ward: WardRecord) {
    setBoundaryWardId(ward.id)
    setBoundaryText(ward.boundaryGeojson ? JSON.stringify(ward.boundaryGeojson, null, 2) : '')
    setBoundarySourceNote(ward.sourceNote || '')
    setBoundaryVerified(ward.boundaryVerified)
  }

  async function assignLocalityWard(loc: LocalityRecord, nextWardIdStr: string) {
    const nextWardId = nextWardIdStr ? Number(nextWardIdStr) : null
    const wardObj = nextWardId ? wards.find((w) => w.id === nextWardId) : null
    const nextStatus = nextWardId ? 'admin_assigned' : 'pending_official_mapping'

    const optimistic = localities.map((item) =>
      item.id === loc.id
        ? {
            ...item,
            wardId: nextWardId,
            wardNumber: wardObj?.wardNumber ?? null,
            wardName: wardObj?.wardName ?? null,
            mappingStatus: nextStatus as LocalityRecord['mappingStatus'],
          }
        : item,
    )
    onLocalitiesChange(optimistic)
    saveStoredLocalities(optimistic)

    if (apiBase) {
      try {
        const res = await fetch(`${apiBase}/localities/${loc.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(
            nextWardId ? { wardId: nextWardId, mappingStatus: 'admin_assigned' } : { clearWard: true },
          ),
        })
        if (!res.ok) throw new Error('API failed')
        onReportsRefresh?.()
        onNotify(`${loc.name} mapped to ${wardObj ? wardObj.wardName : 'Pending verification'}.`)
        return
      } catch {
        /* saved locally */
      }
    }
    onNotify(`${loc.name} mapping updated in local storage.`)
  }

  async function handleAddLocality(e: FormEvent) {
    e.preventDefault()
    const lat = parseFloat(newLat)
    const lon = parseFloat(newLon)
    if (!newName.trim() || Number.isNaN(lat) || Number.isNaN(lon)) {
      onNotify('Enter a locality name and valid numeric latitude/longitude.')
      return
    }
    const wardIdNum = newWardId ? Number(newWardId) : null
    const wardObj = wardIdNum ? wards.find((w) => w.id === wardIdNum) : null

    if (apiBase) {
      try {
        const res = await fetch(`${apiBase}/localities`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: newName.trim(),
            localityType: newType,
            pincode: newPin.trim() || null,
            latitude: lat,
            longitude: lon,
            wardId: wardIdNum,
            aliases: newAliases.trim(),
          }),
        })
        if (res.ok) {
          const created = (await res.json()) as LocalityRecord
          const updated = [...localities, created]
          onLocalitiesChange(updated)
          saveStoredLocalities(updated)
          setNewName('')
          setNewAliases('')
          onNotify(`Added locality “${created.name}” to database.`)
          return
        }
      } catch {
        /* fallback to local */
      }
    }

    const localCreated: LocalityRecord = {
      id: Math.max(0, ...localities.map((l) => l.id)) + 1,
      name: newName.trim(),
      localityType: newType,
      pincode: newPin.trim() || null,
      latitude: lat,
      longitude: lon,
      wardId: wardIdNum,
      wardNumber: wardObj?.wardNumber ?? null,
      wardName: wardObj?.wardName ?? null,
      mappingStatus: wardIdNum ? 'admin_assigned' : 'pending_official_mapping',
      aliases: newAliases.trim(),
    }
    const updated = [...localities, localCreated]
    onLocalitiesChange(updated)
    saveStoredLocalities(updated)
    setNewName('')
    setNewAliases('')
    onNotify(`Added locality “${localCreated.name}” locally.`)
  }

  function startEdit(loc: LocalityRecord) {
    setEditingId(loc.id)
    setEditName(loc.name)
    setEditType(loc.localityType)
    setEditPin(loc.pincode ?? '')
    setEditLat(String(loc.latitude))
    setEditLon(String(loc.longitude))
    setEditWardId(loc.wardId ? String(loc.wardId) : '')
  }

  async function saveEdit(loc: LocalityRecord) {
    const lat = parseFloat(editLat)
    const lon = parseFloat(editLon)
    if (!editName.trim() || Number.isNaN(lat) || Number.isNaN(lon)) {
      onNotify('Provide valid name and coordinates.')
      return
    }
    const wardIdNum = editWardId ? Number(editWardId) : null
    const wardObj = wardIdNum ? wards.find((w) => w.id === wardIdNum) : null

    const next = localities.map((item) =>
      item.id === loc.id
        ? {
            ...item,
            name: editName.trim(),
            localityType: editType,
            pincode: editPin.trim() || null,
            latitude: lat,
            longitude: lon,
            wardId: wardIdNum,
            wardNumber: wardObj?.wardNumber ?? null,
            wardName: wardObj?.wardName ?? null,
            mappingStatus: (wardIdNum ? 'admin_assigned' : 'pending_official_mapping') as LocalityRecord['mappingStatus'],
          }
        : item,
    )
    onLocalitiesChange(next)
    saveStoredLocalities(next)
    setEditingId(null)

    if (apiBase) {
      try {
        await fetch(`${apiBase}/localities/${loc.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            name: editName.trim(),
            localityType: editType,
            pincode: editPin.trim() || null,
            latitude: lat,
            longitude: lon,
            wardId: wardIdNum,
            clearWard: wardIdNum === null,
          }),
        })
        onReportsRefresh?.()
      } catch {
        /* local saved */
      }
    }
    onNotify(`Updated “${editName.trim()}”.`)
  }

  async function saveBoundary(e: FormEvent) {
    e.preventDefault()
    if (!selectedBoundaryWard) return
    const { geojson, error } = parseWardGeoJsonInput(boundaryText)
    if (error) {
      onNotify(error)
      return
    }
    const nextWards = wards.map((w) =>
      w.id === selectedBoundaryWard.id
        ? {
            ...w,
            boundaryGeojson: geojson,
            boundaryVerified: Boolean(geojson && boundaryVerified),
            sourceNote: boundarySourceNote.trim() || w.sourceNote,
          }
        : w,
    )
    onWardsChange(nextWards)
    saveStoredWards(nextWards)

    if (apiBase) {
      try {
        const res = await fetch(`${apiBase}/wards/${selectedBoundaryWard.id}`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            boundaryGeojson: geojson ?? '',
            boundaryVerified: Boolean(geojson && boundaryVerified),
            sourceNote: boundarySourceNote.trim(),
          }),
        })
        if (res.ok) {
          onNotify(`Saved boundary GeoJSON for ${selectedBoundaryWard.wardName}.`)
          return
        }
      } catch {
        /* fallback */
      }
    }
    onNotify(`Updated ${selectedBoundaryWard.wardName} boundary locally.`)
  }

  const filteredLocalities = useMemo(() => {
    const q = locSearch.trim().toLowerCase()
    return localities.filter((loc) => {
      if (filterWardId === 'unassigned' && loc.wardId !== null) return false
      if (filterWardId !== 'all' && filterWardId !== 'unassigned' && loc.wardId !== Number(filterWardId)) {
        return false
      }
      if (!q) return true
      return (
        loc.name.toLowerCase().includes(q) ||
        loc.aliases.toLowerCase().includes(q) ||
        (loc.pincode ?? '').includes(q) ||
        loc.localityType.toLowerCase().includes(q)
      )
    })
  }, [localities, filterWardId, locSearch])

  const wardStats = useMemo(() => {
    return wards.map((w) => {
      const wardLocalities = localities.filter((l) => l.wardId === w.id)
      const wardReports = reports.filter((r) => r.wardId === w.id)
      const openReports = wardReports.filter(
        (r) => r.status !== 'Resolved' && r.status !== 'Verified (demo)',
      )
      return {
        ward: w,
        localityCount: wardLocalities.length,
        totalReports: wardReports.length,
        openReports: openReports.length,
      }
    })
  }, [wards, localities, reports])

  const hotspotCounts = useMemo(() => {
    const map = new Map<string, { area: string; total: number; open: number; wardName: string }>()
    reports.forEach((r) => {
      const key = (r.locality || r.area).trim()
      const entry = map.get(key) ?? {
        area: key,
        total: 0,
        open: 0,
        wardName: r.wardName || (r.wardNumber ? `Ward ${r.wardNumber}` : 'Pending ward mapping'),
      }
      entry.total += 1
      if (r.status !== 'Resolved' && r.status !== 'Verified (demo)') entry.open += 1
      map.set(key, entry)
    })
    return [...map.values()].sort((a, b) => b.total - a.total)
  }, [reports])

  return (
    <div className="admin-loc-panel">
      <div className="card-heading" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div>
          <span className="micro-label">CITY-WIDE LOCATION INTELLIGENCE · NAVSARI</span>
          <h3>Wards, Localities &amp; Boundary Management</h3>
        </div>
        <div className="admin-tabs" role="tablist" aria-label="Admin location tabs">
          {(
            [
              ['wards', `Wards (${wards.length})`],
              ['localities', `Localities (${localities.length})`],
              ['boundaries', 'Ward GeoJSON'],
              ['analytics', 'Hotspots & Analytics'],
            ] as const
          ).map(([id, label]) => (
            <button
              key={id}
              type="button"
              role="tab"
              aria-selected={tab === id}
              className={`admin-tab-btn${tab === id ? ' active' : ''}`}
              onClick={() => setTab(id)}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {tab === 'wards' && (
        <div className="admin-ward-grid">
          {wardStats.map(({ ward, localityCount, totalReports, openReports }) => (
            <article key={ward.id} className="admin-ward-card">
              <div className="admin-ward-head">
                <b>{ward.wardName}</b>
                <span className={`ward-badge${ward.boundaryVerified ? ' verified' : ''}`}>
                  {ward.boundaryVerified ? 'GeoJSON Verified' : 'Boundary Pending'}
                </span>
              </div>
              <small className="admin-ward-meta">
                {localityCount} mapped localities · {totalReports} reports ({openReports} open)
              </small>
              <div className="admin-ward-actions">
                <button
                  type="button"
                  onClick={() => {
                    setFilterWardId(String(ward.id))
                    setTab('localities')
                  }}
                >
                  Localities
                </button>
                <button
                  type="button"
                  onClick={() => {
                    loadWardIntoEditor(ward)
                    setTab('boundaries')
                  }}
                >
                  Edit Boundary
                </button>
                <button type="button" onClick={() => onViewOnMap(ward.id)}>
                  Map ↗
                </button>
              </div>
            </article>
          ))}
        </div>
      )}

      {tab === 'localities' && (
        <div className="admin-loc-content">
          <div className="admin-loc-filters">
            <input
              type="search"
              placeholder="Search locality, PIN, alias…"
              value={locSearch}
              onChange={(e) => setLocSearch(e.target.value)}
            />
            <select value={filterWardId} onChange={(e) => setFilterWardId(e.target.value)}>
              <option value="all">All Wards ({localities.length})</option>
              <option value="unassigned">
                Pending Ward Mapping ({localities.filter((l) => l.wardId === null).length})
              </option>
              {wards.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.wardName} ({localities.filter((l) => l.wardId === w.id).length})
                </option>
              ))}
            </select>
          </div>

          <form className="admin-add-loc-form" onSubmit={handleAddLocality}>
            <input
              placeholder="New locality / society / road"
              value={newName}
              onChange={(e) => setNewName(e.target.value)}
              required
            />
            <select value={newType} onChange={(e) => setNewType(e.target.value)}>
              <option>Locality</option>
              <option>Residential</option>
              <option>Road</option>
              <option>Commercial / Market</option>
              <option>Public Place</option>
              <option>Landmark</option>
              <option>Urban Zone</option>
              <option>Merged Zone</option>
            </select>
            <input placeholder="PIN (396445)" value={newPin} onChange={(e) => setNewPin(e.target.value)} />
            <input placeholder="Latitude" value={newLat} onChange={(e) => setNewLat(e.target.value)} required />
            <input placeholder="Longitude" value={newLon} onChange={(e) => setNewLon(e.target.value)} required />
            <select value={newWardId} onChange={(e) => setNewWardId(e.target.value)}>
              <option value="">Pending ward mapping</option>
              {wards.map((w) => (
                <option key={w.id} value={w.id}>{w.wardName}</option>
              ))}
            </select>
            <input placeholder="Aliases / landmarks" value={newAliases} onChange={(e) => setNewAliases(e.target.value)} />
            <button type="submit" className="button-primary" style={{ padding: '8px 12px' }}>
              + Add Locality
            </button>
          </form>

          <div className="admin-loc-list">
            {filteredLocalities.map((loc) => (
              <div key={loc.id} className="admin-loc-row">
                {editingId === loc.id ? (
                  <div className="admin-loc-edit-grid">
                    <input value={editName} onChange={(e) => setEditName(e.target.value)} />
                    <select value={editType} onChange={(e) => setEditType(e.target.value)}>
                      <option>Locality</option>
                      <option>Residential</option>
                      <option>Road</option>
                      <option>Commercial / Market</option>
                      <option>Public Place</option>
                      <option>Landmark</option>
                      <option>Urban Zone</option>
                      <option>Merged Zone</option>
                    </select>
                    <input value={editPin} onChange={(e) => setEditPin(e.target.value)} placeholder="PIN" />
                    <input value={editLat} onChange={(e) => setEditLat(e.target.value)} placeholder="Lat" />
                    <input value={editLon} onChange={(e) => setEditLon(e.target.value)} placeholder="Lon" />
                    <select value={editWardId} onChange={(e) => setEditWardId(e.target.value)}>
                      <option value="">Pending ward mapping</option>
                      {wards.map((w) => (
                        <option key={w.id} value={w.id}>{w.wardName}</option>
                      ))}
                    </select>
                    <button type="button" className="admin-mini-save" onClick={() => void saveEdit(loc)}>Save</button>
                    <button type="button" className="admin-mini-cancel" onClick={() => setEditingId(null)}>Cancel</button>
                  </div>
                ) : (
                  <>
                    <div className="admin-loc-info">
                      <b>{loc.name}</b>
                      <small>
                        {loc.localityType} · PIN {loc.pincode || '—'} · {loc.latitude.toFixed(4)}, {loc.longitude.toFixed(4)}
                      </small>
                    </div>
                    <select
                      aria-label={`Assign ward for ${loc.name}`}
                      value={loc.wardId ? String(loc.wardId) : ''}
                      onChange={(e) => void assignLocalityWard(loc, e.target.value)}
                    >
                      <option value="">Pending official mapping</option>
                      {wards.map((w) => (
                        <option key={w.id} value={w.id}>{w.wardName}</option>
                      ))}
                    </select>
                    <button type="button" className="admin-mini-btn" onClick={() => startEdit(loc)}>Edit</button>
                    <button type="button" className="admin-mini-btn" onClick={() => onViewOnMap(loc.wardId ?? 'all', loc.name)}>Map</button>
                  </>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'boundaries' && (
        <form className="admin-boundary-form" onSubmit={saveBoundary}>
          <div className="admin-loc-filters">
            <select
              value={boundaryWardId}
              onChange={(e) => {
                const w = wards.find((item) => item.id === Number(e.target.value))
                if (w) loadWardIntoEditor(w)
              }}
            >
              {wards.map((w) => (
                <option key={w.id} value={w.id}>
                  {w.wardName} {w.boundaryGeojson ? '✓ (GeoJSON loaded)' : '(No boundary yet)'}
                </option>
              ))}
            </select>
            <label className="admin-checkbox">
              <input
                type="checkbox"
                checked={boundaryVerified}
                onChange={(e) => setBoundaryVerified(e.target.checked)}
              />
              Mark as official verified boundary
            </label>
          </div>
          <input
            type="text"
            placeholder="Verification source note (e.g. NMC Gazette Delimitation Map)"
            value={boundarySourceNote}
            onChange={(e) => setBoundarySourceNote(e.target.value)}
          />
          <textarea
            rows={5}
            placeholder='Paste verified GeoJSON Polygon or MultiPolygon here, e.g. {"type":"Polygon","coordinates":[[[72.91,20.94],...]]}'
            value={boundaryText}
            onChange={(e) => setBoundaryText(e.target.value)}
          />
          <div style={{ display: 'flex', gap: 8 }}>
            <button type="submit" className="button-primary" style={{ padding: '9px 14px' }}>
              Save Ward Boundary
            </button>
            <button
              type="button"
              className="loc-secondary-btn"
              onClick={() => {
                setBoundaryText('')
                setBoundaryVerified(false)
              }}
            >
              Clear GeoJSON
            </button>
          </div>
        </form>
      )}

      {tab === 'analytics' && (
        <div className="admin-analytics-grid">
          <div className="ward-board" style={{ marginTop: 0 }}>
            <div>
              <span className="micro-label">HIGH-VOLUME LOCALITIES · CITY-WIDE</span>
              <small>Ranked by total complaint reports across all supported Navsari localities.</small>
            </div>
            {hotspotCounts.map((item, idx) => (
              <div className="ward-row" key={item.area}>
                <b>{String(idx + 1).padStart(2, '0')}</b>
                <span>
                  {item.area} <em style={{ fontStyle: 'normal', color: '#64748b' }}>({item.wardName} · {item.open} open)</em>
                  <i style={{ width: `${Math.max(8, Math.min(100, item.total * 18))}%` }} />
                </span>
                <strong>{item.total}</strong>
              </div>
            ))}
          </div>
        </div>
      )}
    </div>
  )
}
