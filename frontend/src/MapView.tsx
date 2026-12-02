import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react'
import {
  NAVSARI_CENTER,
  type DetectedLocation,
  type LocalityRecord,
  type WardRecord,
} from './data/navsariLocations'
import {
  reverseGeocodeAndDetect,
  searchNavsariStreetsOnline,
  type GeocodeCandidate,
} from './utils/locationService'
import './MapView.css'

type MapLibreMarker = {
  setLngLat: (lngLat: [number, number]) => MapLibreMarker
  addTo: (map: MapLibreMap) => MapLibreMarker
  remove: () => void
}

type MapLibreStyle = {
  sources?: Record<string, { type?: string }>
  layers?: { id: string; type?: string; layout?: Record<string, unknown> }[]
}

type MapLibreMap = {
  addControl: (control: unknown, position?: string) => void
  on: (event: string, handler: (ev?: { lngLat?: { lng: number; lat: number } }) => void) => void
  off: (event: string, handler: (ev?: { lngLat?: { lng: number; lat: number } }) => void) => void
  remove: () => void
  easeTo: (opts: { center?: [number, number]; zoom?: number; pitch?: number; bearing?: number; duration?: number }) => void
  flyTo: (opts: { center: [number, number]; zoom?: number; duration?: number }) => void
  zoomIn: (opts?: { duration?: number }) => void
  zoomOut: (opts?: { duration?: number }) => void
  getBearing: () => number
  getPitch: () => number
  getStyle: () => MapLibreStyle | undefined
  getSource: (id: string) => { setData: (data: unknown) => void } | undefined
  addSource: (id: string, source: Record<string, unknown>) => void
  removeSource: (id: string) => void
  getLayer: (id: string) => unknown
  addLayer: (layer: Record<string, unknown>, beforeId?: string) => void
  removeLayer: (id: string) => void
  getCanvas: () => HTMLCanvasElement
}

type MapLibreNamespace = {
  Map: new (opts: Record<string, unknown>) => MapLibreMap
  Marker: new (opts: { element: HTMLElement; anchor?: string }) => MapLibreMarker
  AttributionControl: new (opts?: { compact?: boolean }) => unknown
}

declare global {
  interface Window {
    maplibregl?: MapLibreNamespace
  }
}

export type MapReport = {
  id: string
  category: string
  area: string
  status: string
  date: string
  image?: string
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

export type MapViewProps = {
  reports: MapReport[]
  wards: WardRecord[]
  localities: LocalityRecord[]
  activeHotspot: string
  selectedWardId: number | 'all'
  onWardSelect: (wardId: number | 'all') => void
  onHotspotSelect: (area: string) => void
  mapStatusFilter: 'All statuses' | 'Open' | 'Resolved'
  onMarkerSelect?: (reportId: string) => void
  onTrackReport: (reportId: string) => void
  onUseDetectedLocation?: (loc: DetectedLocation) => void
}

const DEFAULT_ZOOM = 13.4
const PRIMARY_STYLE = import.meta.env.VITE_MAP_STYLE_URL || 'https://tiles.openfreemap.org/styles/bright'

const OSM_RASTER_FALLBACK_STYLE = {
  version: 8,
  sources: {
    osm: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      attribution: '© OpenStreetMap contributors',
    },
  },
  layers: [{ id: 'osm-tiles', type: 'raster', source: 'osm', minzoom: 0, maxzoom: 19 }],
}

const CATEGORY_COLORS: Record<string, string> = {
  'Street litter': '#f59e0b',
  'Overflowing bin': '#ef4444',
  'Missed collection': '#3b82f6',
  'Illegal dumping': '#8b5cf6',
  'Other cleanliness concern': '#64748b',
}

function categoryColor(cat: string): string {
  return CATEGORY_COLORS[cat] ?? '#64748b'
}

function isResolved(status: string): boolean {
  return status === 'Resolved' || status === 'Verified (demo)'
}

function matchesStatus(report: MapReport, filter: 'All statuses' | 'Open' | 'Resolved'): boolean {
  if (filter === 'All statuses') return true
  if (filter === 'Resolved') return isResolved(report.status)
  return !isResolved(report.status)
}

function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

function jitterForId(id: string, axis: 'lng' | 'lat'): number {
  let h = 0
  for (let i = 0; i < id.length; i++) h = (h * 31 + id.charCodeAt(i)) & 0xffff
  const v = ((h * (axis === 'lng' ? 1 : 7)) & 0xffff) / 0xffff
  return (v - 0.5) * 0.0014
}

type SearchChoice = {
  key: string
  name: string
  subtitle: string
  latitude: number
  longitude: number
  pincode?: string | null
  wardLabel?: string
  localityName?: string
}

type PopupReport = MapReport & { lngLat: [number, number] }

export default function MapView({
  reports,
  wards,
  localities,
  activeHotspot,
  selectedWardId,
  onWardSelect,
  onHotspotSelect,
  mapStatusFilter,
  onMarkerSelect,
  onTrackReport,
  onUseDetectedLocation,
}: MapViewProps) {
  const containerRef = useRef<HTMLDivElement>(null)
  const mapRef = useRef<MapLibreMap | null>(null)
  const markersRef = useRef<MapLibreMarker[]>([])
  const localityMarkersRef = useRef<MapLibreMarker[]>([])
  const pinMarkerRef = useRef<MapLibreMarker | null>(null)
  const mapReadyRef = useRef(false)
  const fallbackAttemptedRef = useRef(false)

  const callbacksRef = useRef({ onHotspotSelect, onMarkerSelect })
  useEffect(() => {
    callbacksRef.current = { onHotspotSelect, onMarkerSelect }
  }, [onHotspotSelect, onMarkerSelect])

  const [is3D, setIs3D] = useState(false)
  const [showLocalities, setShowLocalities] = useState(true)
  const [pickMode, setPickMode] = useState(false)
  const [categoryFilter, setCategoryFilter] = useState<string>('All')
  const [showLegend, setShowLegend] = useState(true)
  const [popup, setPopup] = useState<PopupReport | null>(null)
  const [mapReady, setMapReady] = useState(false)
  const [mapError, setMapError] = useState(() => typeof window !== 'undefined' && !window.maplibregl)
  const [locating, setLocating] = useState(false)
  const [detectedCard, setDetectedCard] = useState<DetectedLocation | null>(null)
  const [toastMsg, setToastMsg] = useState('')

  // Smart search state
  const [searchQuery, setSearchQuery] = useState('')
  const [remoteResults, setRemoteResults] = useState<GeocodeCandidate[] | null>(null)
  const [searchOpen, setSearchOpen] = useState(false)
  const [searching, setSearching] = useState(false)

  const wardsRef = useRef(wards)
  const localitiesRef = useRef(localities)
  useEffect(() => {
    wardsRef.current = wards
    localitiesRef.current = localities
  }, [wards, localities])

  const showToast = useCallback((msg: string) => {
    setToastMsg(msg)
    window.setTimeout(() => {
      setToastMsg((prev) => (prev === msg ? '' : prev))
    }, 3600)
  }, [])

  function animDuration(ms: number): number {
    return prefersReducedMotion() ? 0 : ms
  }

  const placePin = useCallback((lng: number, lat: number, label: string) => {
    const ml = window.maplibregl
    const map = mapRef.current
    if (!ml || !map) return
    pinMarkerRef.current?.remove()
    const el = document.createElement('div')
    el.className = 'swach-search-pin'
    el.title = label
    pinMarkerRef.current = new ml.Marker({ element: el, anchor: 'bottom' }).setLngLat([lng, lat]).addTo(map)
  }, [])

  const inspectCoordinates = useCallback(
    async (
      lat: number,
      lon: number,
      method: DetectedLocation['detectionMethod'],
      accuracy?: number | null,
    ) => {
      placePin(lon, lat, 'Selected location')
      const result = await reverseGeocodeAndDetect(
        lat,
        lon,
        wardsRef.current,
        localitiesRef.current,
        method,
        accuracy,
      )
      setDetectedCard(result)
      if (result.nearestLocality) {
        callbacksRef.current.onHotspotSelect(result.nearestLocality.name)
      }
      return result
    },
    [placePin],
  )

  // ── Init MapLibre GL JS (2D Google Maps-style default, automatic OSM fallback) ──
  useEffect(() => {
    if (typeof window === 'undefined') return
    const ml = window.maplibregl
    if (!ml || !containerRef.current || mapRef.current) return

    const createMap = (styleObj: string | Record<string, unknown>) => {
      if (!containerRef.current) return
      const map = new ml.Map({
        container: containerRef.current,
        style: styleObj,
        center: NAVSARI_CENTER,
        zoom: DEFAULT_ZOOM,
        pitch: 0,
        bearing: 0,
        maxPitch: 65,
        attributionControl: false,
      })

      map.addControl(new ml.AttributionControl({ compact: true }), 'bottom-right')

      map.on('load', () => {
        mapReadyRef.current = true
        setMapReady(true)
      })

      map.on('error', () => {
        if (!mapReadyRef.current && !fallbackAttemptedRef.current) {
          fallbackAttemptedRef.current = true
          map.remove()
          mapRef.current = null
          createMap(OSM_RASTER_FALLBACK_STYLE)
        } else if (!mapReadyRef.current) {
          setMapError(true)
        }
      })

      mapRef.current = map
    }

    createMap(PRIMARY_STYLE)

    return () => {
      pinMarkerRef.current?.remove()
      pinMarkerRef.current = null
      markersRef.current.forEach((m) => m.remove())
      markersRef.current = []
      localityMarkersRef.current.forEach((m) => m.remove())
      localityMarkersRef.current = []
      mapRef.current?.remove()
      mapRef.current = null
      mapReadyRef.current = false
      setMapReady(false)
    }
  }, [])

  // ── Click-on-map pin selection ──────────────────────────────────────────
  useEffect(() => {
    const map = mapRef.current
    if (!mapReady || !map) return

    const canvas = map.getCanvas?.()
    if (canvas) {
      canvas.style.cursor = pickMode ? 'crosshair' : ''
    }

    const handleMapClick = (ev?: { lngLat?: { lng: number; lat: number } }) => {
      setSearchOpen(false)
      if (!pickMode || !ev?.lngLat) return
      const { lng, lat } = ev.lngLat
      void inspectCoordinates(lat, lng, 'map_pin', null)
      setPickMode(false)
    }

    map.on('click', handleMapClick)
    return () => {
      map.off('click', handleMapClick)
      if (canvas) canvas.style.cursor = ''
    }
  }, [mapReady, pickMode, inspectCoordinates])

  // ── Verified Ward GeoJSON Boundaries Layer ──────────────────────────────
  useEffect(() => {
    const map = mapRef.current
    if (!mapReady || !map) return

    const verifiedFeatures = wards
      .filter((w) => w.boundaryGeojson)
      .map((w) => ({
        type: 'Feature',
        properties: {
          wardId: w.id,
          wardNumber: w.wardNumber,
          wardName: w.wardName,
          selected: selectedWardId === w.id,
        },
        geometry: w.boundaryGeojson,
      }))

    const fc = { type: 'FeatureCollection', features: verifiedFeatures }
    try {
      const existing = map.getSource('ward-boundaries')
      if (existing) {
        existing.setData(fc)
      } else if (verifiedFeatures.length > 0) {
        map.addSource('ward-boundaries', { type: 'geojson', data: fc })
        map.addLayer({
          id: 'ward-boundaries-fill',
          type: 'fill',
          source: 'ward-boundaries',
          paint: {
            'fill-color': ['case', ['==', ['get', 'selected'], true], '#0F9D6E', '#22D3EE'],
            'fill-opacity': ['case', ['==', ['get', 'selected'], true], 0.22, 0.08],
          },
        })
        map.addLayer({
          id: 'ward-boundaries-line',
          type: 'line',
          source: 'ward-boundaries',
          paint: {
            'line-color': ['case', ['==', ['get', 'selected'], true], '#0B1F3A', '#0F9D6E'],
            'line-width': ['case', ['==', ['get', 'selected'], true], 2.5, 1.5],
          },
        })
      }
    } catch {
      /* ignore if style doesn't support vector overlays */
    }
  }, [mapReady, wards, selectedWardId])

  // ── Verified Navsari Localities Layer ───────────────────────────────────
  useEffect(() => {
    const map = mapRef.current
    if (!mapReady || !map) return
    const ml = window.maplibregl
    if (!ml) return

    localityMarkersRef.current.forEach((m) => m.remove())
    localityMarkersRef.current = []
    if (!showLocalities) return

    const visibleLocalities =
      selectedWardId === 'all'
        ? localities
        : localities.filter((loc) => loc.wardId === selectedWardId)

    visibleLocalities.forEach((loc) => {
      const el = document.createElement('button')
      el.type = 'button'
      const isSelected = loc.name.toLowerCase() === activeHotspot.toLowerCase()
      el.className = `swach-locality-chip${isSelected ? ' active' : ''}`
      el.textContent = loc.name
      el.title = `${loc.name} (${loc.localityType}${loc.pincode ? ` · ${loc.pincode}` : ''})${loc.wardName ? ` · ${loc.wardName}` : ''}`
      el.addEventListener('click', (e) => {
        e.stopPropagation()
        callbacksRef.current.onHotspotSelect(loc.name)
        map.flyTo({ center: [loc.longitude, loc.latitude], zoom: 15.2, duration: animDuration(750) })
      })

      const marker = new ml.Marker({ element: el, anchor: 'center' })
        .setLngLat([loc.longitude, loc.latitude])
        .addTo(map)
      localityMarkersRef.current.push(marker)
    })
  }, [mapReady, localities, showLocalities, selectedWardId, activeHotspot])

  // ── Filtered Complaint Reports ──────────────────────────────────────────
  const visibleReports = useMemo(
    () =>
      reports.filter((r) => {
        if (!matchesStatus(r, mapStatusFilter)) return false
        if (categoryFilter !== 'All' && r.category !== categoryFilter) return false
        if (selectedWardId !== 'all' && r.wardId !== selectedWardId) return false
        return true
      }),
    [reports, mapStatusFilter, categoryFilter, selectedWardId],
  )

  const localityLookup = useMemo(() => {
    const byName = new Map<string, LocalityRecord>()
    localities.forEach((l) => byName.set(l.name.toLowerCase(), l))
    return byName
  }, [localities])

  // ── Render Complaint Markers (2D & 3D) ──────────────────────────────────
  useEffect(() => {
    const map = mapRef.current
    if (!mapReady || !map) return
    const ml = window.maplibregl
    if (!ml) return

    markersRef.current.forEach((m) => m.remove())
    markersRef.current = []

    visibleReports.forEach((report) => {
      const matchedLoc = localityLookup.get((report.locality || report.area).toLowerCase())
      const lat =
        typeof report.latitude === 'number'
          ? report.latitude
          : (matchedLoc?.latitude ?? NAVSARI_CENTER[1]) + jitterForId(report.id, 'lat')
      const lon =
        typeof report.longitude === 'number'
          ? report.longitude
          : (matchedLoc?.longitude ?? NAVSARI_CENTER[0]) + jitterForId(report.id, 'lng')

      const lngLat: [number, number] = [lon, lat]
      const color = categoryColor(report.category)
      const resolved = isResolved(report.status)

      const el = document.createElement('button')
      el.type = 'button'
      el.className = 'swach-marker'
      el.style.background = resolved ? '#0F9D6E' : color
      el.setAttribute('title', `${report.id} · ${report.category} (${report.locality || report.area})`)
      el.setAttribute('aria-label', `Complaint ${report.id}: ${report.category} in ${report.locality || report.area}`)
      el.textContent = resolved ? '✓' : '!'

      el.addEventListener('click', (e) => {
        e.stopPropagation()
        setPopup({ ...report, lngLat })
        callbacksRef.current.onHotspotSelect(report.locality || report.area)
        callbacksRef.current.onMarkerSelect?.(report.id)
      })

      const marker = new ml.Marker({ element: el, anchor: 'center' }).setLngLat(lngLat).addTo(map)
      markersRef.current.push(marker)
    })
  }, [mapReady, visibleReports, localityLookup])

  // ── 2D <-> 3D Toggle & Extruded Buildings ───────────────────────────────
  useEffect(() => {
    const map = mapRef.current
    if (!mapReady || !map) return

    if (is3D) {
      const currentBearing = map.getBearing?.() ?? 0
      map.easeTo({
        pitch: 54,
        bearing: Math.abs(currentBearing) < 1 ? -18 : currentBearing,
        duration: animDuration(800),
      })
      try {
        if (!map.getLayer('3d-buildings')) {
          const style = map.getStyle?.()
          const sources = style?.sources ?? {}
          const vectorSourceKey = sources.openmaptiles
            ? 'openmaptiles'
            : Object.keys(sources).find((k) => sources[k]?.type === 'vector')
          if (!vectorSourceKey) throw new Error('No vector building source')

          const layers = style?.layers ?? []
          const labelLayer = layers.find((l) => l.type === 'symbol' && l.layout && l.layout['text-field'])

          map.addLayer(
            {
              id: '3d-buildings',
              source: vectorSourceKey,
              'source-layer': 'building',
              type: 'fill-extrusion',
              minzoom: 14.5,
              paint: {
                'fill-extrusion-color': [
                  'interpolate',
                  ['linear'],
                  ['coalesce', ['get', 'render_height'], ['get', 'height'], 8],
                  0,
                  '#e2ece8',
                  20,
                  '#c4e3d7',
                  50,
                  '#99d5bf',
                ],
                'fill-extrusion-height': ['coalesce', ['get', 'render_height'], ['get', 'height'], 10],
                'fill-extrusion-base': ['coalesce', ['get', 'render_min_height'], ['get', 'min_height'], 0],
                'fill-extrusion-opacity': 0.78,
              },
            },
            labelLayer?.id,
          )
        }
      } catch {
        showToast('3D buildings unavailable for current tiles — tilted 3D view remains active.')
      }
    } else {
      map.easeTo({ pitch: 0, bearing: 0, duration: animDuration(650) })
      try {
        if (map.getLayer('3d-buildings')) map.removeLayer('3d-buildings')
      } catch {
        /* ignore */
      }
    }
  }, [is3D, mapReady, showToast])

  // ── Controls ────────────────────────────────────────────────────────────
  function zoomIn() {
    mapRef.current?.zoomIn({ duration: animDuration(260) })
  }
  function zoomOut() {
    mapRef.current?.zoomOut({ duration: animDuration(260) })
  }
  function rotateLeft() {
    if (!mapRef.current) return
    mapRef.current.easeTo({ bearing: (mapRef.current.getBearing() ?? 0) - 30, duration: animDuration(280) })
  }
  function rotateRight() {
    if (!mapRef.current) return
    mapRef.current.easeTo({ bearing: (mapRef.current.getBearing() ?? 0) + 30, duration: animDuration(280) })
  }
  function toggleTilt() {
    if (!mapRef.current) return
    const p = mapRef.current.getPitch() ?? 0
    mapRef.current.easeTo({ pitch: p > 40 ? 32 : 58, duration: animDuration(320) })
  }
  function resetCamera() {
    mapRef.current?.easeTo({
      center: NAVSARI_CENTER,
      zoom: DEFAULT_ZOOM,
      pitch: 0,
      bearing: 0,
      duration: animDuration(600),
    })
    setIs3D(false)
    setPickMode(false)
    setDetectedCard(null)
    pinMarkerRef.current?.remove()
    pinMarkerRef.current = null
  }

  function locateMe() {
    if (!navigator.geolocation) {
      showToast('Browser geolocation is unavailable. Use Smart Search or Pick on Map.')
      return
    }
    setLocating(true)
    navigator.geolocation.getCurrentPosition(
      async (pos) => {
        const { latitude, longitude, accuracy } = pos.coords
        mapRef.current?.flyTo({ center: [longitude, latitude], zoom: 15.8, duration: animDuration(950) })
        await inspectCoordinates(latitude, longitude, 'gps_auto', Math.round(accuracy))
        setLocating(false)
      },
      (err) => {
        setLocating(false)
        if (err.code === err.PERMISSION_DENIED) {
          showToast('GPS permission denied. Click "Pick Pin" on map or search a Navsari area.')
        } else {
          showToast('Unable to lock GPS right now. Pick a location on the map or search manually.')
        }
      },
      { enableHighAccuracy: true, timeout: 10000, maximumAge: 30000 },
    )
  }

  // ── Smart Search (DB localities + PIN codes + OSM street fallback) ──────
  const localMatches: SearchChoice[] = useMemo(() => {
    const q = searchQuery.trim().toLowerCase()
    const filtered = q
      ? localities.filter(
          (l) =>
            l.name.toLowerCase().includes(q) ||
            l.aliases.toLowerCase().includes(q) ||
            l.localityType.toLowerCase().includes(q) ||
            (l.pincode ?? '').includes(q),
        )
      : localities.slice(0, 8)

    return filtered.slice(0, 12).map((l) => ({
      key: `loc-${l.id}`,
      name: l.name,
      subtitle: `${l.localityType}${l.pincode ? ` · PIN ${l.pincode}` : ''}${l.wardName ? ` · ${l.wardName}` : ''}`,
      latitude: l.latitude,
      longitude: l.longitude,
      pincode: l.pincode,
      wardLabel: l.wardName ?? undefined,
      localityName: l.name,
    }))
  }, [searchQuery, localities])

  const searchChoices: SearchChoice[] = useMemo(() => {
    if (!remoteResults) return localMatches
    const existingNames = new Set(localMatches.map((m) => m.name.toLowerCase()))
    const extra = remoteResults
      .filter((r) => !existingNames.has(r.name.toLowerCase()))
      .map((r, i) => ({
        key: `osm-${i}-${r.latitude}`,
        name: r.name,
        subtitle: r.subtitle + (r.pincode ? ` · PIN ${r.pincode}` : ''),
        latitude: r.latitude,
        longitude: r.longitude,
        pincode: r.pincode,
      }))
    return [...localMatches, ...extra]
  }, [localMatches, remoteResults])

  async function selectChoice(choice: SearchChoice) {
    setSearchQuery(choice.name)
    setSearchOpen(false)
    mapRef.current?.flyTo({
      center: [choice.longitude, choice.latitude],
      zoom: 15.6,
      duration: animDuration(850),
    })
    await inspectCoordinates(choice.latitude, choice.longitude, 'search_select', null)
    if (choice.localityName) callbacksRef.current.onHotspotSelect(choice.localityName)
  }

  async function handleSearchSubmit(event: FormEvent) {
    event.preventDefault()
    const q = searchQuery.trim()
    if (!q) {
      setRemoteResults(null)
      setSearchOpen(true)
      return
    }
    if (localMatches.length === 1) {
      await selectChoice(localMatches[0])
      return
    }
    setSearching(true)
    const osmHits = await searchNavsariStreetsOnline(q)
    setSearching(false)
    if (osmHits.length) {
      setRemoteResults(osmHits)
      setSearchOpen(true)
      if (!localMatches.length) {
        await selectChoice({
          key: `osm-top-${osmHits[0].latitude}`,
          name: osmHits[0].name,
          subtitle: osmHits[0].subtitle,
          latitude: osmHits[0].latitude,
          longitude: osmHits[0].longitude,
          pincode: osmHits[0].pincode,
        })
      }
    } else if (!localMatches.length) {
      showToast(`No locality, road, or PIN found for “${q}” in Navsari.`)
    } else {
      setSearchOpen(true)
    }
  }

  const verifiedBoundariesCount = useMemo(
    () => wards.filter((w) => w.boundaryGeojson).length,
    [wards],
  )

  if (mapError) {
    return (
      <div className="map-fallback-wrap">
        <iframe
          title="OpenStreetMap view of Navsari"
          src="https://www.openstreetmap.org/export/embed.html?bbox=72.890%2C20.915%2C72.965%2C20.970&layer=mapnik&marker=20.9467%2C72.9270"
          className="map-fallback-iframe"
          loading="lazy"
        />
        <a
          className="map-watermark"
          href="https://www.openstreetmap.org/?mlat=20.9467&mlon=72.9270#map=13/20.9467/72.9270"
          target="_blank"
          rel="noreferrer"
        >
          © OpenStreetMap contributors
        </a>
      </div>
    )
  }

  const statusColor = (s: string) =>
    isResolved(s) ? '#0F9D6E' : s === 'In progress' || s === 'Crew assigned' ? '#d97706' : '#0B1F3A'

  return (
    <div className="mapview-wrap">
      <div ref={containerRef} className="mapview-canvas" aria-label="Interactive Navsari city map" />

      {toastMsg && (
        <div className="map-ctrl-toast" role="status" aria-live="polite">
          {toastMsg}
        </div>
      )}

      {/* Top Row: Smart Search + 2D/3D Toggle + Pick Pin + Locate Me */}
      <div className="map-top-bar">
        <div className="map-search-box">
          <form onSubmit={handleSearchSubmit} className="map-search-form" role="search">
            <span className="map-search-icon" aria-hidden="true">⌕</span>
            <input
              type="search"
              value={searchQuery}
              onFocus={() => setSearchOpen(true)}
              onChange={(e) => {
                setRemoteResults(null)
                setSearchQuery(e.target.value)
                setSearchOpen(true)
              }}
              placeholder="Search locality, road, landmark, or PIN (e.g. 396450)…"
              aria-label="Search Navsari locality, road, landmark, or PIN code"
            />
            {searchQuery && (
              <button
                type="button"
                className="map-search-clear"
                onClick={() => {
                  setRemoteResults(null)
                  setSearchQuery('')
                  setSearchOpen(false)
                }}
                aria-label="Clear search"
              >
                ×
              </button>
            )}
            <button type="submit" className="map-search-go" disabled={searching}>
              {searching ? '…' : 'Go'}
            </button>
          </form>

          {searchOpen && searchChoices.length > 0 && (
            <div className="map-search-dropdown" role="listbox" aria-label="Navsari location suggestions">
              {searchChoices.map((choice) => (
                <button
                  key={choice.key}
                  type="button"
                  role="option"
                  aria-selected={false}
                  onClick={() => void selectChoice(choice)}
                >
                  <b>{choice.name}</b>
                  <small>{choice.subtitle}</small>
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="map-top-actions">
          <button
            type="button"
            className={`map-action-pill${locating ? ' is-busy' : ''}`}
            onClick={locateMe}
            disabled={locating}
            title="Use browser GPS to detect your current Navsari location"
          >
            <span className="gps-dot" aria-hidden="true" />
            {locating ? 'Detecting GPS…' : 'Use My Location'}
          </button>

          <button
            type="button"
            className={`map-action-pill${pickMode ? ' active' : ''}`}
            onClick={() => {
              setPickMode((v) => !v)
              if (!pickMode) showToast('Click anywhere on the Navsari map to drop a location pin.')
            }}
            aria-pressed={pickMode}
            title="Click on the map to select exact complaint coordinates"
          >
            {pickMode ? 'Click Map…' : 'Pick Pin'}
          </button>

          <div className="map-ctrl-group map-ctrl-toggle" role="group" aria-label="Map view mode">
            <button
              type="button"
              className={`map-toggle-btn${!is3D ? ' active' : ''}`}
              onClick={() => setIs3D(false)}
              aria-pressed={!is3D}
            >
              2D Map
            </button>
            <button
              type="button"
              className={`map-toggle-btn${is3D ? ' active' : ''}`}
              onClick={() => setIs3D(true)}
              aria-pressed={is3D}
            >
              3D View
            </button>
          </div>
        </div>
      </div>

      {/* Left Camera Controls */}
      <div className="map-controls-overlay" aria-label="Map navigation controls">
        <div className="map-ctrl-group map-ctrl-buttons" role="group" aria-label="Zoom and camera controls">
          <button type="button" className="map-icon-btn" onClick={zoomIn} aria-label="Zoom in" title="Zoom in">+</button>
          <button type="button" className="map-icon-btn" onClick={zoomOut} aria-label="Zoom out" title="Zoom out">−</button>
          <button type="button" className="map-icon-btn" onClick={resetCamera} aria-label="Reset camera to Navsari" title="Reset camera">⌖</button>
        </div>

        {is3D && (
          <div className="map-ctrl-group map-ctrl-buttons" role="group" aria-label="3D camera pitch and rotation">
            <button type="button" className="map-icon-btn" onClick={rotateLeft} aria-label="Rotate left" title="Rotate left">↺</button>
            <button type="button" className="map-icon-btn" onClick={rotateRight} aria-label="Rotate right" title="Rotate right">↻</button>
            <button type="button" className="map-icon-btn" onClick={toggleTilt} aria-label="Adjust 3D tilt angle" title="Adjust tilt">◿</button>
          </div>
        )}
      </div>

      {/* Top-Right Controls: Ward Selector + Localities Toggle + Legend */}
      <div className="map-legend-wrap">
        <div className="map-right-pills">
          <select
            className="map-ward-select"
            aria-label="Filter map by municipal ward"
            value={selectedWardId === 'all' ? 'all' : String(selectedWardId)}
            onChange={(e) => {
              const val = e.target.value
              onWardSelect(val === 'all' ? 'all' : Number(val))
            }}
          >
            <option value="all">All 13 NMC Wards</option>
            {wards.map((w) => (
              <option key={w.id} value={w.id}>
                {w.wardName}
                {w.boundaryGeojson ? ' ✓' : ''}
              </option>
            ))}
          </select>

          <button
            type="button"
            className={`map-legend-toggle${showLocalities ? ' active' : ''}`}
            onClick={() => setShowLocalities((v) => !v)}
            aria-pressed={showLocalities}
            title="Show or hide verified Navsari localities on the map"
          >
            Localities ({localities.length})
          </button>

          <button
            type="button"
            className="map-legend-toggle"
            onClick={() => setShowLegend((v) => !v)}
            aria-expanded={showLegend}
            aria-controls="map-legend-panel"
          >
            <span className="legend-dot-mini" />
            {categoryFilter === 'All' ? 'Legend' : categoryFilter}
            <span aria-hidden="true">{showLegend ? '▾' : '▸'}</span>
          </button>
        </div>

        {showLegend && (
          <div id="map-legend-panel" className="map-ctrl-legend" aria-label="Filter complaints by category">
            <button
              type="button"
              className={`legend-filter-row${categoryFilter === 'All' ? ' active' : ''}`}
              onClick={() => setCategoryFilter('All')}
              aria-pressed={categoryFilter === 'All'}
            >
              <span className="legend-swatch legend-all" />
              <span className="legend-label">All categories ({reports.filter((r) => matchesStatus(r, mapStatusFilter)).length})</span>
            </button>
            {Object.entries(CATEGORY_COLORS).map(([cat, color]) => (
              <button
                key={cat}
                type="button"
                className={`legend-filter-row${categoryFilter === cat ? ' active' : ''}`}
                onClick={() => setCategoryFilter((prev) => (prev === cat ? 'All' : cat))}
                aria-pressed={categoryFilter === cat}
              >
                <span className="legend-swatch" style={{ background: color }} />
                <span className="legend-label">{cat}</span>
              </button>
            ))}
            <div className="legend-row">
              <span className="legend-swatch" style={{ background: '#0F9D6E' }} />
              <span className="legend-label">Resolved ✓</span>
            </div>
            <div className="legend-row legend-boundary-note">
              <span>{verifiedBoundariesCount}/13 ward GeoJSON boundaries loaded</span>
            </div>
          </div>
        )}
      </div>

      {/* Detected / Picked Location Card */}
      {detectedCard && (
        <div className="map-detected-card" role="region" aria-label="Detected location details">
          <button
            type="button"
            className="map-popup-close"
            onClick={() => setDetectedCard(null)}
            aria-label="Dismiss detected location"
          >
            ×
          </button>
          <div className="detected-eyebrow">
            {detectedCard.detectionMethod === 'gps_auto'
              ? '📍 YOUR CURRENT LOCATION'
              : detectedCard.detectionMethod === 'map_pin'
                ? '📍 PINNED MAP LOCATION'
                : '📍 SELECTED NAVSARI AREA'}
          </div>
          <div className="detected-grid">
            <div>
              <small>Detected Area</small>
              <b>{detectedCard.detectedArea}</b>
            </div>
            <div>
              <small>Ward</small>
              <b>
                {detectedCard.ward
                  ? `${detectedCard.ward.wardName} (${detectedCard.ward.detectionSource === 'geojson_boundary' ? 'GeoJSON' : 'Mapped'})`
                  : 'Pending official boundary'}
              </b>
            </div>
            <div>
              <small>Coordinates</small>
              <b>
                {detectedCard.latitude.toFixed(5)}, {detectedCard.longitude.toFixed(5)}
                {detectedCard.gpsAccuracy ? ` (±${detectedCard.gpsAccuracy}m)` : ''}
              </b>
            </div>
          </div>
          <p className="detected-address">{detectedCard.formattedAddress}</p>
          <div className="detected-actions">
            {onUseDetectedLocation && (
              <button
                type="button"
                className="detected-confirm-btn"
                onClick={() => onUseDetectedLocation(detectedCard)}
              >
                Confirm &amp; Report Here →
              </button>
            )}
            <button
              type="button"
              className="detected-change-btn"
              onClick={() => {
                setPickMode(true)
                showToast('Click anywhere on the map to adjust this location pin.')
              }}
            >
              Change Location
            </button>
          </div>
        </div>
      )}

      {/* Floating Complaint Info Card on Marker Click */}
      {popup && (
        <div className="map-popup-card" role="dialog" aria-modal="false" aria-label={`Complaint ${popup.id}`}>
          <button type="button" className="map-popup-close" onClick={() => setPopup(null)} aria-label="Close">×</button>
          <div className="map-popup-top">
            <span className="map-popup-id">{popup.id}</span>
            <span
              className="map-popup-status-badge"
              style={{
                background: `${statusColor(popup.status)}18`,
                color: statusColor(popup.status),
                border: `1px solid ${statusColor(popup.status)}44`,
              }}
            >
              {popup.status}
            </span>
          </div>
          <div className="map-popup-category" style={{ color: categoryColor(popup.category) }}>
            ● {popup.category}
          </div>
          <div className="map-popup-meta">
            <span>Locality: <b>{popup.locality || popup.area}</b></span>
            <span>Ward: <b>{popup.wardName || (popup.wardNumber ? `Ward ${popup.wardNumber}` : 'Pending mapping')}</b></span>
            <span>Reported: {popup.date}</span>
          </div>
          {popup.image && <img src={popup.image} alt={`Photo for ${popup.id}`} className="map-popup-photo" />}
          <button
            type="button"
            className="map-popup-track"
            onClick={() => {
              const id = popup.id
              setPopup(null)
              onTrackReport(id)
            }}
          >
            Track full timeline →
          </button>
        </div>
      )}
    </div>
  )
}
