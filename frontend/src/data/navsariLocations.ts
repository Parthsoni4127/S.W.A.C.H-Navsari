export type WardBoundaryGeoJson = {
  type: 'Polygon' | 'MultiPolygon'
  coordinates: unknown
}

export type WardRecord = {
  id: number
  wardNumber: number
  wardName: string
  zone: string
  boundaryGeojson: WardBoundaryGeoJson | null
  boundaryVerified: boolean
  sourceNote: string
  localityCount?: number
  complaintCount?: number
  openCount?: number
  updatedAt?: string
}

export type LocalityMappingStatus = 'official_verified' | 'admin_assigned' | 'pending_official_mapping'

export type LocalityRecord = {
  id: number
  name: string
  localityType: string
  pincode: string | null
  latitude: number
  longitude: number
  wardId: number | null
  wardNumber?: number | null
  wardName?: string | null
  mappingStatus: LocalityMappingStatus
  aliases: string
  isActive?: boolean
  complaintCount?: number
}

export type DetectedLocation = {
  latitude: number
  longitude: number
  inNavsariBounds: boolean
  detectedArea: string
  road?: string | null
  pincode?: string | null
  formattedAddress: string
  reverseGeocoded: boolean
  gpsAccuracy?: number | null
  detectionMethod: 'gps_auto' | 'gps_pin_adjusted' | 'map_pin' | 'search_select' | 'manual' | 'qr_tag'
  nearestLocality: (LocalityRecord & { distanceMeters: number }) | null
  nearbyLocalities: (LocalityRecord & { distanceMeters: number })[]
  ward: {
    id: number
    wardNumber: number
    wardName: string
    boundaryVerified: boolean
    detectionSource: 'geojson_boundary' | 'locality_mapping' | 'unverified'
  } | null
}

export const NAVSARI_CENTER: [number, number] = [72.9270, 20.9467]

export const DEFAULT_WARDS: WardRecord[] = Array.from({ length: 13 }, (_, idx) => ({
  id: idx + 1,
  wardNumber: idx + 1,
  wardName: `Ward ${idx + 1}`,
  zone: 'Navsari Municipal Corporation',
  boundaryGeojson: null,
  boundaryVerified: false,
  sourceNote: 'Official NMC 13-ward structure (Ward 1–13); awaiting verified boundary GeoJSON from NMC/SEC delimitation.',
}))

export const DEFAULT_LOCALITIES: LocalityRecord[] = [
  { id: 1, name: 'Lunsikui', localityType: 'Locality', pincode: '396445', latitude: 20.9458, longitude: 72.9185, wardId: null, wardNumber: null, wardName: null, mappingStatus: 'pending_official_mapping', aliases: 'Lunsikui, Maneklal Road, Charpul-Lunsikui' },
  { id: 2, name: 'Grid Road', localityType: 'Road', pincode: '396445', latitude: 20.9382, longitude: 72.9262, wardId: null, wardNumber: null, wardName: null, mappingStatus: 'pending_official_mapping', aliases: 'Grid Road, Navsari Central' },
  { id: 3, name: 'Dandi Road', localityType: 'Road', pincode: '396445', latitude: 20.949788, longitude: 72.916765, wardId: null, wardNumber: null, wardName: null, mappingStatus: 'pending_official_mapping', aliases: 'Dandi Heritage Highway, Dandi Road' },
  { id: 4, name: 'Station Road', localityType: 'Road', pincode: '396445', latitude: 20.949544, longitude: 72.936248, wardId: null, wardNumber: null, wardName: null, mappingStatus: 'pending_official_mapping', aliases: 'Station Road, Navsari Bus Station' },
  { id: 5, name: 'M.G. Road', localityType: 'Road', pincode: '396445', latitude: 20.949999, longitude: 72.933037, wardId: null, wardNumber: null, wardName: null, mappingStatus: 'pending_official_mapping', aliases: 'Mahatma Gandhi Road, Tata Hall, Dudhia Talav' },
  { id: 6, name: 'Sayaji Road', localityType: 'Road', pincode: '396445', latitude: 20.952168, longitude: 72.933032, wardId: null, wardNumber: null, wardName: null, mappingStatus: 'pending_official_mapping', aliases: 'Sayaji Road, Central Navsari' },
  { id: 7, name: 'Shantadevi Road', localityType: 'Road', pincode: '396445', latitude: 20.951694, longitude: 72.917484, wardId: null, wardNumber: null, wardName: null, mappingStatus: 'pending_official_mapping', aliases: 'Shantadevi Road, Santadevi Road' },
  { id: 8, name: 'Tata Hall / Dudhia Talav Core', localityType: 'Commercial / Market', pincode: '396445', latitude: 20.9504, longitude: 72.926, wardId: null, wardNumber: null, wardName: null, mappingStatus: 'pending_official_mapping', aliases: 'Tata Hall, Dudhia Talav, Sakbhaji Market, NMC Office' },
  { id: 9, name: 'Navsari Railway Station', localityType: 'Landmark', pincode: '396450', latitude: 20.948131, longitude: 72.913097, wardId: null, wardNumber: null, wardName: null, mappingStatus: 'pending_official_mapping', aliases: 'Navsari Junction, Railway Station, Vijalpur East' },
  { id: 10, name: 'Vijalpur (Vejalpore)', localityType: 'Urban Zone', pincode: '396450', latitude: 20.93396, longitude: 72.91315, wardId: null, wardNumber: null, wardName: null, mappingStatus: 'pending_official_mapping', aliases: 'Vijalpur, Vejalpore, Vijalpor' },
  { id: 11, name: 'Vijalpur West', localityType: 'Residential', pincode: '396450', latitude: 20.9445, longitude: 72.909, wardId: null, wardNumber: null, wardName: null, mappingStatus: 'pending_official_mapping', aliases: 'Vijalpur, Jalalpore Road' },
  { id: 12, name: 'Kabilpore', localityType: 'Locality', pincode: '396445', latitude: 20.952286, longitude: 72.954702, wardId: null, wardNumber: null, wardName: null, mappingStatus: 'pending_official_mapping', aliases: 'Kabilpore, East Navsari, NH48' },
  { id: 13, name: 'Kabilpore Central', localityType: 'Residential', pincode: '396445', latitude: 20.943, longitude: 72.946, wardId: null, wardNumber: null, wardName: null, mappingStatus: 'pending_official_mapping', aliases: 'Kabilpore, Kaliawadi Border' },
  { id: 14, name: 'Chhapra', localityType: 'Locality', pincode: '396445', latitude: 20.92355, longitude: 72.93048, wardId: null, wardNumber: null, wardName: null, mappingStatus: 'pending_official_mapping', aliases: 'Chhapra Gam, Chhapra Road' },
  { id: 15, name: 'Eru', localityType: 'Merged Zone', pincode: '396450', latitude: 20.922319, longitude: 72.910229, wardId: null, wardNumber: null, wardName: null, mappingStatus: 'pending_official_mapping', aliases: 'Eru, Eru Char Rasta' },
  { id: 16, name: 'Dharagiri', localityType: 'Merged Zone', pincode: '396445', latitude: 20.960757, longitude: 72.96179, wardId: null, wardNumber: null, wardName: null, mappingStatus: 'pending_official_mapping', aliases: 'Dharagiri, NH48 Corridor' },
  { id: 17, name: 'Dantej', localityType: 'Merged Zone', pincode: '396445', latitude: 20.920723, longitude: 72.934283, wardId: null, wardNumber: null, wardName: null, mappingStatus: 'pending_official_mapping', aliases: 'Dantej, South Navsari' },
  { id: 18, name: 'Chovisi', localityType: 'Locality', pincode: '396427', latitude: 20.9528, longitude: 72.954986, wardId: null, wardNumber: null, wardName: null, mappingStatus: 'pending_official_mapping', aliases: 'Chovisi, SH88' },
  { id: 19, name: 'Viraval', localityType: 'Locality', pincode: '396445', latitude: 20.962484, longitude: 72.930309, wardId: null, wardNumber: null, wardName: null, mappingStatus: 'pending_official_mapping', aliases: 'Viraval, Viraval Talav' },
  { id: 20, name: 'Italva', localityType: 'Locality', pincode: '396445', latitude: 20.921354, longitude: 72.95293, wardId: null, wardNumber: null, wardName: null, mappingStatus: 'pending_official_mapping', aliases: 'Italva, SH180' },
  { id: 21, name: 'Amadpore', localityType: 'Locality', pincode: '396427', latitude: 20.974087, longitude: 72.96277, wardId: null, wardNumber: null, wardName: null, mappingStatus: 'pending_official_mapping', aliases: 'Amadpore, North-East Navsari' },
  { id: 22, name: 'Adada', localityType: 'Locality', pincode: '396463', latitude: 20.907813, longitude: 72.971468, wardId: null, wardNumber: null, wardName: null, mappingStatus: 'pending_official_mapping', aliases: 'Adada, SH88' },
  { id: 23, name: 'Jalalpore', localityType: 'Urban Zone', pincode: '396421', latitude: 20.948495, longitude: 72.897892, wardId: null, wardNumber: null, wardName: null, mappingStatus: 'pending_official_mapping', aliases: 'Jalalpore, West Navsari' },
  { id: 24, name: 'Mogar', localityType: 'Locality', pincode: '396400', latitude: 20.898982, longitude: 72.938659, wardId: null, wardNumber: null, wardName: null, mappingStatus: 'pending_official_mapping', aliases: 'Mogar, South Navsari' },
]

export function haversineMeters(lat1: number, lon1: number, lat2: number, lon2: number): number {
  const r = 6371000
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const dLat = toRad(lat2 - lat1)
  const dLon = toRad(lon2 - lon1)
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) ** 2
  return Math.round(2 * r * Math.asin(Math.min(1, Math.sqrt(a))))
}

function pointInRing(lon: number, lat: number, ring: number[][]): boolean {
  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = ring[i][0]
    const yi = ring[i][1]
    const xj = ring[j][0]
    const yj = ring[j][1]
    const intersect =
      yi > lat !== yj > lat &&
      lon < ((xj - xi) * (lat - yi)) / (yj - yi || 1e-12) + xi
    if (intersect) inside = !inside
  }
  return inside
}

function pointInPolygonCoords(lon: number, lat: number, rings: number[][][]): boolean {
  if (!rings.length || !pointInRing(lon, lat, rings[0])) return false
  for (let i = 1; i < rings.length; i++) {
    if (pointInRing(lon, lat, rings[i])) return false
  }
  return true
}

export function pointInWardBoundary(lat: number, lon: number, geojson: WardBoundaryGeoJson | null): boolean {
  if (!geojson) return false
  if (geojson.type === 'Polygon') {
    return pointInPolygonCoords(lon, lat, geojson.coordinates as number[][][])
  }
  if (geojson.type === 'MultiPolygon') {
    return (geojson.coordinates as number[][][][]).some((poly) =>
      pointInPolygonCoords(lon, lat, poly),
    )
  }
  return false
}

export function detectLocationLocal(
  lat: number,
  lon: number,
  wards: WardRecord[],
  localities: LocalityRecord[],
  method: DetectedLocation['detectionMethod'] = 'map_pin',
  accuracy?: number | null,
): DetectedLocation {
  let matchedWard: WardRecord | null = null
  let detectionSource: 'geojson_boundary' | 'locality_mapping' | 'unverified' = 'unverified'

  for (const w of wards) {
    if (w.boundaryGeojson && pointInWardBoundary(lat, lon, w.boundaryGeojson)) {
      matchedWard = w
      detectionSource = 'geojson_boundary'
      break
    }
  }

  const ranked = localities
    .map((loc) => ({
      ...loc,
      distanceMeters: haversineMeters(lat, lon, loc.latitude, loc.longitude),
    }))
    .sort((a, b) => a.distanceMeters - b.distanceMeters)

  const nearest = ranked[0] ?? null
  if (!matchedWard && nearest && nearest.distanceMeters <= 2500 && nearest.wardId) {
    matchedWard = wards.find((w) => w.id === nearest.wardId) ?? null
    if (matchedWard) detectionSource = 'locality_mapping'
  }

  const inNavsariBounds = lat >= 20.88 && lat <= 21.0 && lon >= 72.87 && lon <= 72.99

  return {
    latitude: lat,
    longitude: lon,
    inNavsariBounds,
    detectedArea: nearest?.name ?? 'Navsari',
    pincode: nearest?.pincode ?? null,
    formattedAddress: nearest
      ? `${nearest.name}, Navsari, Gujarat ${nearest.pincode ?? ''}`.trim()
      : `${lat.toFixed(5)}, ${lon.toFixed(5)}`,
    reverseGeocoded: false,
    gpsAccuracy: accuracy ?? null,
    detectionMethod: method,
    nearestLocality: nearest,
    nearbyLocalities: ranked.slice(0, 5),
    ward: matchedWard
      ? {
          id: matchedWard.id,
          wardNumber: matchedWard.wardNumber,
          wardName: matchedWard.wardName,
          boundaryVerified: matchedWard.boundaryVerified,
          detectionSource,
        }
      : null,
  }
}
