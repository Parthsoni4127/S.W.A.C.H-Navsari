import {
  DEFAULT_LOCALITIES,
  DEFAULT_WARDS,
  detectLocationLocal,
  type DetectedLocation,
  type LocalityRecord,
  type WardBoundaryGeoJson,
  type WardRecord,
} from '../data/navsariLocations'

export const apiBase =
  import.meta.env.VITE_API_BASE_URL ||
  (import.meta.env.DEV ? 'http://127.0.0.1:8000/api' : '')

const WARDS_STORAGE_KEY = 'swach-navsari-wards-v2'
const LOCALITIES_STORAGE_KEY = 'swach-navsari-localities-v2'

export function readStoredWards(): WardRecord[] {
  try {
    const raw = localStorage.getItem(WARDS_STORAGE_KEY)
    return raw ? (JSON.parse(raw) as WardRecord[]) : DEFAULT_WARDS
  } catch {
    return DEFAULT_WARDS
  }
}

export function saveStoredWards(wards: WardRecord[]): void {
  try {
    localStorage.setItem(WARDS_STORAGE_KEY, JSON.stringify(wards))
  } catch {
    /* ignore storage quota */
  }
}

export function readStoredLocalities(): LocalityRecord[] {
  try {
    const raw = localStorage.getItem(LOCALITIES_STORAGE_KEY)
    return raw ? (JSON.parse(raw) as LocalityRecord[]) : DEFAULT_LOCALITIES
  } catch {
    return DEFAULT_LOCALITIES
  }
}

export function saveStoredLocalities(localities: LocalityRecord[]): void {
  try {
    localStorage.setItem(LOCALITIES_STORAGE_KEY, JSON.stringify(localities))
  } catch {
    /* ignore storage quota */
  }
}

export async function fetchWardsFromApi(): Promise<WardRecord[] | null> {
  if (!apiBase) return null
  try {
    const res = await fetch(`${apiBase}/wards`)
    if (!res.ok) return null
    const data = (await res.json()) as WardRecord[]
    saveStoredWards(data)
    return data
  } catch {
    return null
  }
}

export async function fetchLocalitiesFromApi(q?: string): Promise<LocalityRecord[] | null> {
  if (!apiBase) return null
  try {
    const url = q ? `${apiBase}/localities?q=${encodeURIComponent(q)}` : `${apiBase}/localities`
    const res = await fetch(url)
    if (!res.ok) return null
    const data = (await res.json()) as LocalityRecord[]
    if (!q) saveStoredLocalities(data)
    return data
  } catch {
    return null
  }
}

export async function reverseGeocodeAndDetect(
  lat: number,
  lon: number,
  wards: WardRecord[],
  localities: LocalityRecord[],
  method: DetectedLocation['detectionMethod'] = 'gps_auto',
  accuracy?: number | null,
): Promise<DetectedLocation> {
  // 1. Try backend reverse-geocode + spatial detection first (avoids browser User-Agent restrictions)
  if (apiBase) {
    try {
      const res = await fetch(`${apiBase}/reverse-geocode?lat=${lat}&lon=${lon}`)
      if (res.ok) {
        const data = (await res.json()) as Omit<DetectedLocation, 'detectionMethod' | 'gpsAccuracy'>
        return {
          ...data,
          detectionMethod: method,
          gpsAccuracy: accuracy ?? null,
        }
      }
    } catch {
      /* fall through to browser Nominatim + local spatial match */
    }
  }

  // 2. Fallback: local spatial match + direct browser Nominatim reverse geocode
  const local = detectLocationLocal(lat, lon, wards, localities, method, accuracy)
  try {
    const res = await fetch(
      `https://nominatim.openstreetmap.org/reverse?format=json&lat=${lat.toFixed(6)}&lon=${lon.toFixed(6)}&addressdetails=1&zoom=18`,
      { headers: { Accept: 'application/json' } },
    )
    if (res.ok) {
      const payload = (await res.json()) as {
        display_name?: string
        address?: Record<string, string | undefined>
      }
      const addr = payload.address ?? {}
      const road = addr.road || addr.pedestrian || addr.neighbourhood || null
      const areaName =
        addr.suburb ||
        addr.neighbourhood ||
        addr.quarter ||
        addr.town ||
        addr.village ||
        road ||
        addr.city ||
        local.detectedArea

      return {
        ...local,
        detectedArea: areaName,
        road,
        pincode: addr.postcode ?? local.pincode,
        formattedAddress: payload.display_name || local.formattedAddress,
        reverseGeocoded: Boolean(payload.display_name),
      }
    }
  } catch {
    /* keep local spatial result */
  }
  return local
}

export type GeocodeCandidate = {
  name: string
  subtitle: string
  latitude: number
  longitude: number
  pincode?: string
}

export async function searchNavsariStreetsOnline(query: string): Promise<GeocodeCandidate[]> {
  const q = query.trim()
  if (q.length < 2) return []
  try {
    const url = `https://nominatim.openstreetmap.org/search?format=json&limit=5&addressdetails=1&q=${encodeURIComponent(`${q}, Navsari, Gujarat`)}`
    const res = await fetch(url, { headers: { Accept: 'application/json' } })
    if (!res.ok) return []
    const rows = (await res.json()) as {
      display_name: string
      lat: string
      lon: string
      address?: { postcode?: string }
    }[]
    return rows
      .map((item) => ({
        name: item.display_name.split(',')[0],
        subtitle: item.display_name.split(',').slice(1, 3).join(',').trim() || 'Navsari, Gujarat',
        latitude: parseFloat(item.lat),
        longitude: parseFloat(item.lon),
        pincode: item.address?.postcode,
      }))
      .filter((r) => r.latitude >= 20.85 && r.latitude <= 21.02 && r.longitude >= 72.83 && r.longitude <= 73.03)
  } catch {
    return []
  }
}

export function parseWardGeoJsonInput(raw: string): { geojson: WardBoundaryGeoJson | null; error?: string } {
  const trimmed = raw.trim()
  if (!trimmed) return { geojson: null }
  try {
    const parsed = JSON.parse(trimmed) as {
      type?: string
      geometry?: { type?: string; coordinates?: unknown }
      coordinates?: unknown
    }
    const geom = parsed.type === 'Feature' ? parsed.geometry : parsed
    if (!geom || (geom.type !== 'Polygon' && geom.type !== 'MultiPolygon') || !Array.isArray(geom.coordinates)) {
      return { geojson: null, error: 'Provide a valid GeoJSON Polygon, MultiPolygon, or Feature.' }
    }
    return { geojson: { type: geom.type, coordinates: geom.coordinates } }
  } catch {
    return { geojson: null, error: 'Invalid JSON format.' }
  }
}
