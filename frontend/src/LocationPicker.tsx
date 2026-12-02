import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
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

type MiniMap = {
  on: (ev: string, fn: (e?: { lngLat?: { lng: number; lat: number } }) => void) => void
  remove: () => void
  flyTo: (opts: { center: [number, number]; zoom?: number; duration?: number }) => void
}

type MiniMarker = {
  setLngLat: (coords: [number, number]) => MiniMarker
  addTo: (map: MiniMap) => MiniMarker
  remove: () => void
}

type LocationPickerProps = {
  wards: WardRecord[]
  localities: LocalityRecord[]
  value: DetectedLocation | null
  confirmed: boolean
  addressText: string
  selectedLocalityName: string
  onSelectLocation: (loc: DetectedLocation, isConfirmed: boolean) => void
  onAddressChange: (addr: string) => void
  onLocalityNameChange: (name: string) => void
  gpsLabel: string
}

const MINI_OSM_STYLE = {
  version: 8,
  sources: {
    osm: {
      type: 'raster',
      tiles: ['https://tile.openstreetmap.org/{z}/{x}/{y}.png'],
      tileSize: 256,
      attribution: '© OpenStreetMap',
    },
  },
  layers: [{ id: 'osm', type: 'raster', source: 'osm', minzoom: 0, maxzoom: 19 }],
}

export default function LocationPicker({
  wards,
  localities,
  value,
  confirmed,
  addressText,
  selectedLocalityName,
  onSelectLocation,
  onAddressChange,
  onLocalityNameChange,
  gpsLabel,
}: LocationPickerProps) {
  const [detecting, setDetecting] = useState(false)
  const [gpsError, setGpsError] = useState('')
  const [showMap, setShowMap] = useState(false)
  const [areaQuery, setAreaQuery] = useState('')
  const [streetHits, setStreetHits] = useState<GeocodeCandidate[]>([])
  const [searchingStreets, setSearchingStreets] = useState(false)

  const miniContainerRef = useRef<HTMLDivElement>(null)
  const miniMapRef = useRef<MiniMap | null>(null)
  const miniPinRef = useRef<MiniMarker | null>(null)
  const autoTriedRef = useRef(false)

  const wardsRef = useRef(wards)
  const localitiesRef = useRef(localities)
  useEffect(() => {
    wardsRef.current = wards
    localitiesRef.current = localities
  }, [wards, localities])

  const applyCoordinates = useCallback(
    async (
      lat: number,
      lon: number,
      method: DetectedLocation['detectionMethod'],
      accuracy: number | null,
      markConfirmed: boolean,
    ) => {
      const detected = await reverseGeocodeAndDetect(
        lat,
        lon,
        wardsRef.current,
        localitiesRef.current,
        method,
        accuracy,
      )
      onSelectLocation(detected, markConfirmed)
      onAddressChange(detected.formattedAddress)
      onLocalityNameChange(detected.nearestLocality?.name || detected.detectedArea)
    },
    [onAddressChange, onLocalityNameChange, onSelectLocation],
  )

  const requestGpsLocation = useCallback(
    (silentIfDenied: boolean) => {
      if (!navigator.geolocation) {
        if (!silentIfDenied) {
          setGpsError('Browser GPS is unavailable. Search a locality, enter address, or pick a pin on the map.')
          setShowMap(true)
        }
        return
      }
      setDetecting(true)
      setGpsError('')
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const { latitude, longitude, accuracy } = pos.coords
          await applyCoordinates(latitude, longitude, 'gps_auto', Math.round(accuracy), false)
          setDetecting(false)
          setShowMap(true)
        },
        (err) => {
          setDetecting(false)
          if (!silentIfDenied) {
            if (err.code === err.PERMISSION_DENIED) {
              setGpsError('Location permission denied. Select an area below, enter an address, or click on the map.')
            } else {
              setGpsError('Could not lock GPS signal. Please search your area or pick your location on the map.')
            }
            setShowMap(true)
          }
        },
        { enableHighAccuracy: true, timeout: 10000, maximumAge: 20000 },
      )
    },
    [applyCoordinates],
  )

  // Automatically fetch GPS ONLY if browser permission is already granted (no unsolicited prompt)
  useEffect(() => {
    if (autoTriedRef.current || value) return
    autoTriedRef.current = true
    if (navigator.permissions?.query) {
      navigator.permissions
        .query({ name: 'geolocation' })
        .then((status) => {
          if (status.state === 'granted') {
            requestGpsLocation(true)
          }
        })
        .catch(() => {
          /* ignore unsupported permissions API */
        })
    }
  }, [requestGpsLocation, value])

  // Mini MapLibre pin adjuster
  useEffect(() => {
    if (!showMap || !miniContainerRef.current || miniMapRef.current) return
    const ml = window.maplibregl
    if (!ml) return

    const startCenter: [number, number] = value
      ? [value.longitude, value.latitude]
      : NAVSARI_CENTER

    const map = new ml.Map({
      container: miniContainerRef.current,
      style: MINI_OSM_STYLE,
      center: startCenter,
      zoom: value ? 15.5 : 13.3,
      attributionControl: false,
    }) as unknown as MiniMap

    const pinEl = document.createElement('div')
    pinEl.className = 'swach-search-pin'
    const marker = new ml.Marker({ element: pinEl, anchor: 'bottom' })
      .setLngLat(startCenter)
      .addTo(map as never) as unknown as MiniMarker

    map.on('click', (ev) => {
      if (!ev?.lngLat) return
      const { lng, lat } = ev.lngLat
      marker.setLngLat([lng, lat])
      const nextMethod: DetectedLocation['detectionMethod'] =
        value?.detectionMethod === 'gps_auto' || value?.detectionMethod === 'gps_pin_adjusted'
          ? 'gps_pin_adjusted'
          : 'map_pin'
      void applyCoordinates(lat, lng, nextMethod, value?.gpsAccuracy ?? null, true)
    })

    miniMapRef.current = map
    miniPinRef.current = marker

    return () => {
      marker.remove()
      map.remove()
      miniPinRef.current = null
      miniMapRef.current = null
    }
  }, [showMap, applyCoordinates, value])

  // Keep mini map pin synced when value changes via search/GPS
  useEffect(() => {
    if (!value || !miniMapRef.current || !miniPinRef.current) return
    const coords: [number, number] = [value.longitude, value.latitude]
    miniPinRef.current.setLngLat(coords)
    miniMapRef.current.flyTo({ center: coords, zoom: 15.6, duration: 600 })
  }, [value])

  const filteredLocalities = useMemo(() => {
    const q = areaQuery.trim().toLowerCase()
    if (!q) return localities
    return localities.filter(
      (l) =>
        l.name.toLowerCase().includes(q) ||
        l.aliases.toLowerCase().includes(q) ||
        l.localityType.toLowerCase().includes(q) ||
        (l.pincode ?? '').includes(q),
    )
  }, [areaQuery, localities])

  async function searchOnlineStreets() {
    if (areaQuery.trim().length < 2) return
    setSearchingStreets(true)
    const hits = await searchNavsariStreetsOnline(areaQuery)
    setStreetHits(hits)
    setSearchingStreets(false)
  }

  return (
    <div className="loc-picker-box">
      <div className="loc-picker-actions">
        <button
          type="button"
          className="loc-gps-btn"
          onClick={() => requestGpsLocation(false)}
          disabled={detecting}
        >
          {detecting ? 'Detecting GPS & ward…' : `📍 ${gpsLabel}`}
        </button>
        <button
          type="button"
          className={`loc-secondary-btn${showMap ? ' active' : ''}`}
          onClick={() => setShowMap((v) => !v)}
        >
          {showMap ? 'Hide Map Pin' : 'Pick / Adjust on Map'}
        </button>
      </div>

      {detecting && (
        <div className="loc-status-banner" role="status">
          Requesting GPS coordinates and reverse-geocoding your Navsari ward…
        </div>
      )}

      {gpsError && (
        <div className="loc-status-banner error" role="alert">
          {gpsError}
        </div>
      )}

      {value && (
        <div className="loc-detected-summary" aria-live="polite">
          <strong>
            {value.detectionMethod === 'gps_auto'
              ? '📍 Your Current Location'
              : value.detectionMethod === 'gps_pin_adjusted'
                ? '📍 GPS + Adjusted Map Pin'
                : '📍 Selected Location'}
            {confirmed ? ' · Confirmed' : ' · Review & Confirm'}
          </strong>
          <div className="loc-detected-meta">
            <span>
              <small>Detected Area</small>
              {value.detectedArea}
            </span>
            <span>
              <small>Ward</small>
              {value.ward
                ? `${value.ward.wardName}`
                : 'Pending official boundary mapping'}
            </span>
            <span>
              <small>Coordinates</small>
              {value.latitude.toFixed(5)}, {value.longitude.toFixed(5)}
              {value.gpsAccuracy ? ` (±${value.gpsAccuracy}m)` : ''}
            </span>
            <span>
              <small>PIN Code</small>
              {value.pincode || 'Navsari'}
            </span>
          </div>
          {!value.inNavsariBounds && (
            <small style={{ color: '#b45309', fontSize: 7 }}>
              Note: Coordinates appear outside Navsari municipal range — adjust pin on map if needed.
            </small>
          )}
          <div className="loc-detected-buttons">
            {!confirmed && (
              <button
                type="button"
                className="loc-gps-btn"
                onClick={() => onSelectLocation(value, true)}
              >
                Confirm Location
              </button>
            )}
            <button
              type="button"
              className="loc-secondary-btn"
              onClick={() => setShowMap(true)}
            >
              Change / Adjust Pin
            </button>
          </div>
        </div>
      )}

      {showMap && (
        <div className="loc-mini-map">
          <span className="loc-mini-hint">Click anywhere on Navsari map to place or adjust pin</span>
          <div ref={miniContainerRef} style={{ width: '100%', height: '100%' }} />
        </div>
      )}

      {/* Smart Area & PIN Search */}
      <label className="field-caption" htmlFor="smart-area-search" style={{ marginTop: 4 }}>
        SMART AREA SEARCH <small>Search any Navsari locality, road, landmark, or PIN code</small>
      </label>
      <div style={{ display: 'flex', gap: 5 }}>
        <input
          id="smart-area-search"
          type="search"
          value={areaQuery}
          onChange={(e) => {
            setAreaQuery(e.target.value)
            setStreetHits([])
          }}
          placeholder="e.g. Vijalpur, Sayaji Road, Kabilpore, 396450…"
        />
        <button type="button" className="loc-secondary-btn" onClick={() => void searchOnlineStreets()} disabled={searchingStreets}>
          {searchingStreets ? '…' : 'Find Street'}
        </button>
      </div>

      <select
        aria-label="Select Navsari locality"
        value={selectedLocalityName}
        onChange={(e) => {
          const picked = localities.find((l) => l.name === e.target.value)
          if (picked) {
            void applyCoordinates(picked.latitude, picked.longitude, 'search_select', null, true)
          } else {
            onLocalityNameChange(e.target.value)
          }
        }}
      >
        {filteredLocalities.map((loc) => (
          <option key={loc.id} value={loc.name}>
            {loc.name} · {loc.localityType}
            {loc.pincode ? ` (${loc.pincode})` : ''}
            {loc.wardName ? ` — ${loc.wardName}` : ''}
          </option>
        ))}
        {!filteredLocalities.length && <option value={selectedLocalityName}>{selectedLocalityName}</option>}
      </select>

      {streetHits.length > 0 && (
        <div style={{ display: 'grid', gap: 4 }}>
          {streetHits.map((hit, idx) => (
            <button
              key={`${hit.name}-${idx}`}
              type="button"
              className="loc-secondary-btn"
              style={{ textAlign: 'left' }}
              onClick={() => void applyCoordinates(hit.latitude, hit.longitude, 'search_select', null, true)}
            >
              📍 {hit.name} <small style={{ color: '#64748b' }}>({hit.subtitle})</small>
            </button>
          ))}
        </div>
      )}

      <label className="field-caption" htmlFor="manual-address" style={{ marginTop: 2 }}>
        STREET / ADDRESS DETAILS <small>Auto-filled from GPS or enter manually</small>
      </label>
      <input
        id="manual-address"
        type="text"
        value={addressText}
        onChange={(e) => onAddressChange(e.target.value)}
        placeholder="House/society, street, or nearby landmark in Navsari"
      />
    </div>
  )
}
