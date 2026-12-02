from contextlib import contextmanager
from datetime import datetime, timezone
import json
import math
from pathlib import Path
from random import randint
import sqlite3
import urllib.error
import urllib.request

from fastapi import FastAPI, HTTPException, Query
from fastapi.middleware.cors import CORSMiddleware
from pydantic import BaseModel, Field

app = FastAPI(
    title="S.W.A.C.H Navsari API",
    description="Smart Waste Action and Cleanliness Hub — City-wide Location Intelligence API",
    version="2.0.0",
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        "http://localhost:5173",
        "http://127.0.0.1:5173",
        "http://localhost:5174",
        "http://127.0.0.1:5174",
        "http://localhost:4173",
        "http://127.0.0.1:4173",
    ],
    allow_credentials=False,
    allow_methods=["GET", "POST", "PATCH", "DELETE"],
    allow_headers=["Content-Type"],
)

DATABASE_PATH = Path(__file__).with_name("swach_demo.db")

SAMPLE_REPORTS = [
    ("SW-2048", "Overflowing bin", "Lunsikui", "Community report · example record", "Crew assigned", "Today, 9:40 AM"),
    ("SW-2052", "Street litter", "Lunsikui", "Community report · example record", "Received (demo)", "Today, 8:10 AM"),
    ("SW-2055", "Missed collection", "Lunsikui", "Community report · example record", "In progress", "Today, 7:35 AM"),
    ("SW-2039", "Street litter", "Grid Road", "Community report · example record", "In progress", "Yesterday, 4:15 PM"),
    ("SW-2041", "Overflowing bin", "Grid Road", "Community report · example record", "Received (demo)", "Yesterday, 2:05 PM"),
    ("SW-2026", "Missed collection", "Dandi Road", "Community report · example record", "Resolved", "Nov 05, 11:20 AM"),
]

# Official Navsari Municipal Corporation structure: 13 wards (Ward 1 .. Ward 13).
# Official ward boundary GeoJSON polygons and ward-to-locality gazette mappings are NOT invented;
# they remain NULL / pending until verified GeoJSON or admin mappings are imported.
OFFICIAL_NMC_WARDS = [
    (i, f"Ward {i}", "Navsari Municipal Corporation", None, 0, "Official NMC 13-ward structure (Ward 1–13); awaiting verified boundary GeoJSON from NMC/SEC delimitation.")
    for i in range(1, 14)
]

# Verified Navsari coordinates obtained from OpenStreetMap Nominatim + official postal/city references.
# ward_id is intentionally NULL (pending_official_mapping) until verified against official NMC delimitation or assigned by Admin.
VERIFIED_NAVSARI_LOCALITIES = [
    ("Lunsikui", "Locality", "396445", 20.945800, 72.918500, "Lunsikui, Maneklal Road, Charpul-Lunsikui"),
    ("Grid Road", "Road", "396445", 20.938200, 72.926200, "Grid Road, Navsari Central"),
    ("Dandi Road", "Road", "396445", 20.949788, 72.916765, "Dandi Heritage Highway, Dandi Road"),
    ("Station Road", "Road", "396445", 20.949544, 72.936248, "Station Road, Navsari Bus Station"),
    ("M.G. Road", "Road", "396445", 20.949999, 72.933037, "Mahatma Gandhi Road, Tata Hall, Dudhia Talav"),
    ("Sayaji Road", "Road", "396445", 20.952168, 72.933032, "Sayaji Road, Central Navsari"),
    ("Shantadevi Road", "Road", "396445", 20.951694, 72.917484, "Shantadevi Road, Santadevi Road"),
    ("Tata Hall / Dudhia Talav Core", "Commercial / Market", "396445", 20.950400, 72.926000, "Tata Hall, Dudhia Talav, Sakbhaji Market, NMC Office"),
    ("Navsari Railway Station", "Landmark", "396450", 20.948131, 72.913097, "Navsari Junction, Railway Station, Vijalpur East"),
    ("Vijalpur (Vejalpore)", "Urban Zone", "396450", 20.933960, 72.913150, "Vijalpur, Vejalpore, Vijalpor"),
    ("Vijalpur West", "Residential", "396450", 20.944500, 72.909000, "Vijalpur, Jalalpore Road"),
    ("Kabilpore", "Locality", "396445", 20.952286, 72.954702, "Kabilpore, East Navsari, NH48"),
    ("Kabilpore Central", "Residential", "396445", 20.943000, 72.946000, "Kabilpore, Kaliawadi Border"),
    ("Chhapra", "Locality", "396445", 20.923550, 72.930480, "Chhapra Gam, Chhapra Road"),
    ("Eru", "Merged Zone", "396450", 20.922319, 72.910229, "Eru, Eru Char Rasta"),
    ("Dharagiri", "Merged Zone", "396445", 20.960757, 72.961790, "Dharagiri, NH48 Corridor"),
    ("Dantej", "Merged Zone", "396445", 20.920723, 72.934283, "Dantej, South Navsari"),
    ("Chovisi", "Locality", "396427", 20.952800, 72.954986, "Chovisi, SH88"),
    ("Viraval", "Locality", "396445", 20.962484, 72.930309, "Viraval, Viraval Talav"),
    ("Italva", "Locality", "396445", 20.921354, 72.952930, "Italva, SH180"),
    ("Amadpore", "Locality", "396427", 20.974087, 72.962770, "Amadpore, North-East Navsari"),
    ("Adada", "Locality", "396463", 20.907813, 72.971468, "Adada, SH88"),
    ("Jalalpore", "Urban Zone", "396421", 20.948495, 72.897892, "Jalalpore, West Navsari"),
    ("Mogar", "Locality", "396400", 20.898982, 72.938659, "Mogar, South Navsari"),
]


class ReportInput(BaseModel):
    category: str = Field(min_length=2, max_length=80)
    area: str = Field(min_length=2, max_length=120)
    details: str = Field(min_length=1, max_length=2000)
    location: str | None = Field(default=None, max_length=240)
    status: str = Field(default="Received (demo)", max_length=50)
    date: str = Field(default="Just now", max_length=50)
    image: str | None = Field(default=None, max_length=1_800_000)
    source: str | None = Field(default="Web form", max_length=80)
    voiceNoteName: str | None = Field(default=None, max_length=160)
    voiceNoteData: str | None = Field(default=None, max_length=1_500_000)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    address: str | None = Field(default=None, max_length=400)
    locality: str | None = Field(default=None, max_length=120)
    localityId: int | None = Field(default=None, ge=1)
    wardId: int | None = Field(default=None, ge=1)
    wardNumber: int | None = Field(default=None, ge=1)
    detectionMethod: str | None = Field(default="manual", max_length=40)
    gpsAccuracy: float | None = Field(default=None, ge=0)
    pincode: str | None = Field(default=None, max_length=12)


class ReportUpdate(BaseModel):
    status: str = Field(min_length=2, max_length=50)
    afterImage: str | None = Field(default=None, max_length=1_800_000)


class FeedbackInput(BaseModel):
    reportId: str = Field(min_length=1, max_length=24)
    rating: int = Field(ge=1, le=5)
    note: str = Field(default="", max_length=2000)


class WardInput(BaseModel):
    wardNumber: int = Field(ge=1, le=500)
    wardName: str = Field(min_length=2, max_length=120)
    zone: str = Field(default="Navsari Municipal Corporation", max_length=120)
    boundaryGeojson: dict | str | None = None
    boundaryVerified: bool = False
    sourceNote: str = Field(default="", max_length=400)


class WardUpdate(BaseModel):
    wardName: str | None = Field(default=None, min_length=2, max_length=120)
    zone: str | None = Field(default=None, max_length=120)
    boundaryGeojson: dict | str | None = None
    boundaryVerified: bool | None = None
    sourceNote: str | None = Field(default=None, max_length=400)


class LocalityInput(BaseModel):
    name: str = Field(min_length=2, max_length=120)
    localityType: str = Field(default="Locality", max_length=60)
    pincode: str | None = Field(default=None, max_length=12)
    latitude: float = Field(ge=-90, le=90)
    longitude: float = Field(ge=-180, le=180)
    wardId: int | None = Field(default=None, ge=1)
    mappingStatus: str | None = Field(default=None, max_length=40)
    aliases: str = Field(default="", max_length=300)


class LocalityUpdate(BaseModel):
    name: str | None = Field(default=None, min_length=2, max_length=120)
    localityType: str | None = Field(default=None, max_length=60)
    pincode: str | None = Field(default=None, max_length=12)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    wardId: int | None = Field(default=None, ge=1)
    clearWard: bool = False
    mappingStatus: str | None = Field(default=None, max_length=40)
    aliases: str | None = Field(default=None, max_length=300)


@contextmanager
def connect_db():
    connection = sqlite3.connect(DATABASE_PATH)
    connection.row_factory = sqlite3.Row
    connection.execute("PRAGMA foreign_keys = ON")
    try:
        yield connection
        connection.commit()
    except Exception:
        connection.rollback()
        raise
    finally:
        connection.close()


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    r = 6371.0
    dlat = math.radians(lat2 - lat1)
    dlon = math.radians(lon2 - lon1)
    a = math.sin(dlat / 2) ** 2 + math.cos(math.radians(lat1)) * math.cos(math.radians(lat2)) * math.sin(dlon / 2) ** 2
    return 2 * r * math.asin(min(1.0, math.sqrt(a)))


def point_in_ring(lon: float, lat: float, ring: list) -> bool:
    inside = False
    n = len(ring)
    if n < 3:
        return False
    j = n - 1
    for i in range(n):
        xi, yi = ring[i][0], ring[i][1]
        xj, yj = ring[j][0], ring[j][1]
        intersect = ((yi > lat) != (yj > lat)) and (lon < (xj - xi) * (lat - yi) / ((yj - yi) or 1e-12) + xi)
        if intersect:
            inside = not inside
        j = i
    return inside


def point_in_polygon(lon: float, lat: float, coords: list) -> bool:
    if not coords or not point_in_ring(lon, lat, coords[0]):
        return False
    for hole in coords[1:]:
        if point_in_ring(lon, lat, hole):
            return False
    return True


def point_in_geojson(lat: float, lon: float, raw_geojson: str | dict | None) -> bool:
    if not raw_geojson:
        return False
    try:
        geom = json.loads(raw_geojson) if isinstance(raw_geojson, str) else raw_geojson
    except Exception:
        return False
    if geom.get("type") == "Feature":
        geom = geom.get("geometry") or {}
    elif geom.get("type") == "FeatureCollection":
        return any(point_in_geojson(lat, lon, feat) for feat in geom.get("features", []))
    gtype = geom.get("type")
    coords = geom.get("coordinates") or []
    if gtype == "Polygon":
        return point_in_polygon(lon, lat, coords)
    if gtype == "MultiPolygon":
        return any(point_in_polygon(lon, lat, poly) for poly in coords)
    return False


def validate_boundary_geojson(raw: dict | str | None) -> str | None:
    if raw is None or raw == "":
        return None
    try:
        obj = json.loads(raw) if isinstance(raw, str) else raw
    except Exception as exc:
        raise HTTPException(status_code=422, detail=f"Invalid GeoJSON syntax: {exc}") from exc
    if not isinstance(obj, dict):
        raise HTTPException(status_code=422, detail="Boundary GeoJSON must be a JSON object.")
    geom = obj.get("geometry") if obj.get("type") == "Feature" else obj
    if not isinstance(geom, dict) or geom.get("type") not in {"Polygon", "MultiPolygon"}:
        raise HTTPException(status_code=422, detail="Boundary GeoJSON must be a Polygon, MultiPolygon, or Feature containing one.")
    if not isinstance(geom.get("coordinates"), list) or not geom["coordinates"]:
        raise HTTPException(status_code=422, detail="GeoJSON coordinates are missing or empty.")
    return json.dumps(geom)


def init_db():
    now = datetime.now(timezone.utc).isoformat()
    with connect_db() as db:
        db.execute("""CREATE TABLE IF NOT EXISTS reports (
            id TEXT PRIMARY KEY, category TEXT NOT NULL, area TEXT NOT NULL,
            details TEXT NOT NULL, location TEXT, status TEXT NOT NULL, date TEXT NOT NULL,
            image TEXT, after_image TEXT, source TEXT, voice_note_name TEXT,
            voice_note_data TEXT, created_at TEXT NOT NULL
        )""")
        columns = {row["name"] for row in db.execute("PRAGMA table_info(reports)").fetchall()}
        if "voice_note_name" not in columns:
            db.execute("ALTER TABLE reports ADD COLUMN voice_note_name TEXT")
        if "voice_note_data" not in columns:
            db.execute("ALTER TABLE reports ADD COLUMN voice_note_data TEXT")
        if "location" not in columns:
            db.execute("ALTER TABLE reports ADD COLUMN location TEXT")

        db.execute("""CREATE TABLE IF NOT EXISTS feedback (
            id INTEGER PRIMARY KEY AUTOINCREMENT, report_id TEXT NOT NULL,
            rating INTEGER NOT NULL CHECK(rating BETWEEN 1 AND 5),
            note TEXT NOT NULL DEFAULT '', created_at TEXT NOT NULL
        )""")

        db.execute("""CREATE TABLE IF NOT EXISTS wards (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            ward_number INTEGER NOT NULL UNIQUE CHECK(ward_number > 0),
            ward_name TEXT NOT NULL,
            zone TEXT NOT NULL DEFAULT 'Navsari Municipal Corporation',
            boundary_geojson TEXT,
            boundary_verified INTEGER NOT NULL DEFAULT 0 CHECK(boundary_verified IN (0, 1)),
            source_note TEXT NOT NULL DEFAULT '',
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )""")

        db.execute("""CREATE TABLE IF NOT EXISTS localities (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            name TEXT NOT NULL,
            locality_type TEXT NOT NULL DEFAULT 'Locality',
            pincode TEXT,
            latitude REAL NOT NULL CHECK(latitude BETWEEN -90 AND 90),
            longitude REAL NOT NULL CHECK(longitude BETWEEN -180 AND 180),
            ward_id INTEGER REFERENCES wards(id) ON DELETE SET NULL,
            mapping_status TEXT NOT NULL DEFAULT 'pending_official_mapping'
                CHECK(mapping_status IN ('official_verified', 'admin_assigned', 'pending_official_mapping')),
            aliases TEXT NOT NULL DEFAULT '',
            is_active INTEGER NOT NULL DEFAULT 1 CHECK(is_active IN (0, 1)),
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL,
            UNIQUE(name, pincode)
        )""")

        db.execute("""CREATE TABLE IF NOT EXISTS complaint_locations (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            report_id TEXT NOT NULL UNIQUE REFERENCES reports(id) ON DELETE CASCADE,
            latitude REAL NOT NULL CHECK(latitude BETWEEN -90 AND 90),
            longitude REAL NOT NULL CHECK(longitude BETWEEN -180 AND 180),
            address TEXT NOT NULL DEFAULT '',
            locality TEXT NOT NULL DEFAULT '',
            locality_id INTEGER REFERENCES localities(id) ON DELETE SET NULL,
            ward_id INTEGER REFERENCES wards(id) ON DELETE SET NULL,
            ward_number INTEGER,
            detection_method TEXT NOT NULL DEFAULT 'manual',
            gps_accuracy REAL,
            pincode TEXT,
            confirmed_by_user INTEGER NOT NULL DEFAULT 1 CHECK(confirmed_by_user IN (0, 1)),
            created_at TEXT NOT NULL,
            updated_at TEXT NOT NULL
        )""")

        db.executemany(
            "INSERT OR IGNORE INTO reports (id, category, area, details, status, date, source, created_at) VALUES (?, ?, ?, ?, ?, ?, 'Sample data', ?)",
            [(*item, f"2026-11-{index + 1:02d}T00:00:00+00:00") for index, item in enumerate(SAMPLE_REPORTS)],
        )

        db.executemany(
            """INSERT OR IGNORE INTO wards
               (ward_number, ward_name, zone, boundary_geojson, boundary_verified, source_note, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
            [(*w, now, now) for w in OFFICIAL_NMC_WARDS],
        )

        db.executemany(
            """INSERT OR IGNORE INTO localities
               (name, locality_type, pincode, latitude, longitude, ward_id, mapping_status, aliases, is_active, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, NULL, 'pending_official_mapping', ?, 1, ?, ?)""",
            [(name, kind, pin, lat, lon, aliases, now, now) for name, kind, pin, lat, lon, aliases in VERIFIED_NAVSARI_LOCALITIES],
        )

        # Backfill complaint_locations for existing sample reports without overwriting existing records
        existing_reports = db.execute("SELECT id, area, created_at FROM reports").fetchall()
        for rep in existing_reports:
            has_loc = db.execute("SELECT 1 FROM complaint_locations WHERE report_id = ?", (rep["id"],)).fetchone()
            if has_loc:
                continue
            loc_row = db.execute(
                "SELECT id, name, latitude, longitude, ward_id, pincode FROM localities WHERE LOWER(name) = LOWER(?) LIMIT 1",
                (rep["area"],),
            ).fetchone()
            if loc_row:
                ward_num = None
                if loc_row["ward_id"]:
                    wrow = db.execute("SELECT ward_number FROM wards WHERE id = ?", (loc_row["ward_id"],)).fetchone()
                    ward_num = wrow["ward_number"] if wrow else None
                db.execute(
                    """INSERT INTO complaint_locations
                       (report_id, latitude, longitude, address, locality, locality_id, ward_id, ward_number, detection_method, gps_accuracy, pincode, confirmed_by_user, created_at, updated_at)
                       VALUES (?, ?, ?, ?, ?, ?, ?, ?, 'sample_reference', NULL, ?, 0, ?, ?)""",
                    (
                        rep["id"], loc_row["latitude"], loc_row["longitude"],
                        f"{loc_row['name']}, Navsari, Gujarat", loc_row["name"],
                        loc_row["id"], loc_row["ward_id"], ward_num, loc_row["pincode"],
                        rep["created_at"], now,
                    ),
                )


def detect_location_in_db(db: sqlite3.Connection, lat: float, lon: float) -> dict:
    wards = db.execute("SELECT * FROM wards ORDER BY ward_number ASC").fetchall()
    matched_ward = None
    ward_method = "unverified"
    for w in wards:
        if w["boundary_geojson"] and point_in_geojson(lat, lon, w["boundary_geojson"]):
            matched_ward = w
            ward_method = "geojson_boundary"
            break

    localities = db.execute(
        """SELECT l.*, w.ward_number, w.ward_name
           FROM localities l
           LEFT JOIN wards w ON w.id = l.ward_id
           WHERE l.is_active = 1"""
    ).fetchall()

    nearest = []
    for loc in localities:
        dist_km = haversine_km(lat, lon, loc["latitude"], loc["longitude"])
        nearest.append((dist_km, loc))
    nearest.sort(key=lambda item: item[0])

    best_loc = nearest[0][1] if nearest else None
    best_dist_m = round(nearest[0][0] * 1000) if nearest else None

    # Only fall back to locality's ward_id if locality is within 2.5 km AND has an assigned ward
    if not matched_ward and best_loc and best_dist_m is not None and best_dist_m <= 2500 and best_loc["ward_id"]:
        matched_ward = db.execute("SELECT * FROM wards WHERE id = ?", (best_loc["ward_id"],)).fetchone()
        ward_method = "locality_mapping"

    # Navsari approximate municipal bounding check (~20.88..21.00, 72.87..72.99)
    in_navsari_bounds = (20.88 <= lat <= 21.00) and (72.87 <= lon <= 72.99)

    return {
        "latitude": lat,
        "longitude": lon,
        "inNavsariBounds": in_navsari_bounds,
        "nearestLocality": {
            "id": best_loc["id"],
            "name": best_loc["name"],
            "localityType": best_loc["locality_type"],
            "pincode": best_loc["pincode"],
            "latitude": best_loc["latitude"],
            "longitude": best_loc["longitude"],
            "wardId": best_loc["ward_id"],
            "wardNumber": best_loc["ward_number"],
            "wardName": best_loc["ward_name"],
            "mappingStatus": best_loc["mapping_status"],
            "distanceMeters": best_dist_m,
        } if best_loc else None,
        "nearbyLocalities": [
            {
                "id": loc["id"],
                "name": loc["name"],
                "localityType": loc["locality_type"],
                "pincode": loc["pincode"],
                "latitude": loc["latitude"],
                "longitude": loc["longitude"],
                "distanceMeters": round(dist * 1000),
            }
            for dist, loc in nearest[:5]
        ],
        "ward": {
            "id": matched_ward["id"],
            "wardNumber": matched_ward["ward_number"],
            "wardName": matched_ward["ward_name"],
            "boundaryVerified": bool(matched_ward["boundary_verified"]),
            "detectionSource": ward_method,
        } if matched_ward else None,
    }


def report_dict(row: sqlite3.Row) -> dict:
    keys = row.keys()
    return {
        "id": row["id"],
        "category": row["category"],
        "area": row["area"],
        "details": row["details"],
        "status": row["status"],
        "date": row["date"],
        "image": row["image"],
        "afterImage": row["after_image"],
        "source": row["source"],
        "voiceNoteName": row["voice_note_name"],
        "location": row["location"],
        "latitude": row["cl_lat"] if "cl_lat" in keys else None,
        "longitude": row["cl_lon"] if "cl_lon" in keys else None,
        "address": row["cl_address"] if "cl_address" in keys else None,
        "locality": row["cl_locality"] if "cl_locality" in keys else row["area"],
        "localityId": row["cl_locality_id"] if "cl_locality_id" in keys else None,
        "wardId": row["cl_ward_id"] if "cl_ward_id" in keys else None,
        "wardNumber": row["cl_ward_number"] if "cl_ward_number" in keys else None,
        "wardName": row["w_ward_name"] if "w_ward_name" in keys else None,
        "detectionMethod": row["cl_detection_method"] if "cl_detection_method" in keys else None,
        "gpsAccuracy": row["cl_gps_accuracy"] if "cl_gps_accuracy" in keys else None,
        "pincode": row["cl_pincode"] if "cl_pincode" in keys else None,
    }


REPORT_SELECT = """
SELECT r.*,
       cl.latitude AS cl_lat,
       cl.longitude AS cl_lon,
       cl.address AS cl_address,
       cl.locality AS cl_locality,
       cl.locality_id AS cl_locality_id,
       cl.ward_id AS cl_ward_id,
       cl.ward_number AS cl_ward_number,
       cl.detection_method AS cl_detection_method,
       cl.gps_accuracy AS cl_gps_accuracy,
       cl.pincode AS cl_pincode,
       w.ward_name AS w_ward_name
FROM reports r
LEFT JOIN complaint_locations cl ON cl.report_id = r.id
LEFT JOIN wards w ON w.id = cl.ward_id
"""

init_db()


@app.get("/")
def home():
    return {
        "message": "Welcome to S.W.A.C.H Navsari!",
        "status": "Backend is running successfully",
    }


@app.get("/health")
def health():
    with connect_db() as db:
        db.execute("SELECT 1").fetchone()
        ward_count = db.execute("SELECT COUNT(*) FROM wards").fetchone()[0]
        loc_count = db.execute("SELECT COUNT(*) FROM localities WHERE is_active = 1").fetchone()[0]
    return {
        "status": "healthy",
        "storage": "local SQLite",
        "wards": ward_count,
        "localities": loc_count,
    }


@app.get("/api/reports")
def list_reports(
    ward_id: int | None = Query(default=None),
    locality: str | None = Query(default=None),
):
    query = REPORT_SELECT
    clauses = []
    params: list = []
    if ward_id is not None:
        clauses.append("cl.ward_id = ?")
        params.append(ward_id)
    if locality:
        clauses.append("(LOWER(r.area) = LOWER(?) OR LOWER(cl.locality) = LOWER(?))")
        params.extend([locality, locality])
    if clauses:
        query += " WHERE " + " AND ".join(clauses)
    query += " ORDER BY r.created_at DESC"
    with connect_db() as db:
        rows = db.execute(query, params).fetchall()
    return [report_dict(row) for row in rows]


@app.post("/api/reports", status_code=201)
def create_report(report: ReportInput):
    now = datetime.now(timezone.utc).isoformat()
    with connect_db() as db:
        for _ in range(30):
            report_id = f"SW-{randint(3000, 9999)}"
            exists = db.execute("SELECT 1 FROM reports WHERE id = ?", (report_id,)).fetchone()
            if not exists:
                break
        else:
            raise HTTPException(status_code=503, detail="Could not create a unique demo reference.")

        lat = report.latitude
        lon = report.longitude
        locality_id = report.localityId
        ward_id = report.wardId
        ward_number = report.wardNumber
        locality_name = (report.locality or report.area or "").strip()
        pincode = report.pincode

        # Resolve locality by name if coordinates weren't explicitly provided
        if (lat is None or lon is None) and locality_name:
            loc_match = db.execute(
                "SELECT id, name, latitude, longitude, ward_id, pincode FROM localities WHERE LOWER(name) = LOWER(?) LIMIT 1",
                (locality_name,),
            ).fetchone()
            if loc_match:
                lat = loc_match["latitude"]
                lon = loc_match["longitude"]
                locality_id = locality_id or loc_match["id"]
                ward_id = ward_id or loc_match["ward_id"]
                pincode = pincode or loc_match["pincode"]

        # Auto-detect ward / nearest locality from coordinates when provided
        if lat is not None and lon is not None:
            detected = detect_location_in_db(db, lat, lon)
            if not locality_name and detected["nearestLocality"]:
                locality_name = detected["nearestLocality"]["name"]
            if locality_id is None and detected["nearestLocality"] and (detected["nearestLocality"]["distanceMeters"] or 9999) <= 2000:
                locality_id = detected["nearestLocality"]["id"]
                pincode = pincode or detected["nearestLocality"]["pincode"]
            if ward_id is None and detected["ward"]:
                ward_id = detected["ward"]["id"]
                ward_number = detected["ward"]["wardNumber"]

        if ward_id is not None and ward_number is None:
            wrow = db.execute("SELECT ward_number FROM wards WHERE id = ?", (ward_id,)).fetchone()
            ward_number = wrow["ward_number"] if wrow else None

        area_label = report.area.strip() or locality_name or "Navsari"
        db.execute(
            """INSERT INTO reports
               (id, category, area, details, location, status, date, image, source, voice_note_name, voice_note_data, created_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                report_id, report.category, area_label, report.details, report.location,
                "Received (demo)", "Just now", report.image, report.source,
                report.voiceNoteName, report.voiceNoteData, now,
            ),
        )

        if lat is not None and lon is not None:
            db.execute(
                """INSERT INTO complaint_locations
                   (report_id, latitude, longitude, address, locality, locality_id, ward_id, ward_number, detection_method, gps_accuracy, pincode, confirmed_by_user, created_at, updated_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)""",
                (
                    report_id, lat, lon,
                    (report.address or report.location or f"{area_label}, Navsari, Gujarat")[:400],
                    locality_name or area_label,
                    locality_id, ward_id, ward_number,
                    (report.detectionMethod or "manual")[:40],
                    report.gpsAccuracy, pincode, now, now,
                ),
            )

        row = db.execute(f"{REPORT_SELECT} WHERE r.id = ?", (report_id,)).fetchone()
    return report_dict(row)


@app.get("/api/reports/{report_id}/voice-note")
def get_voice_note(report_id: str):
    with connect_db() as db:
        row = db.execute("SELECT voice_note_name, voice_note_data FROM reports WHERE id = ?", (report_id,)).fetchone()
    if not row or not row["voice_note_data"]:
        raise HTTPException(status_code=404, detail="Voice note not found.")
    return {"name": row["voice_note_name"], "dataUrl": row["voice_note_data"]}


@app.patch("/api/reports/{report_id}")
def update_report(report_id: str, update: ReportUpdate):
    allowed_statuses = {"Received (demo)", "Crew assigned", "In progress", "Resolved", "Verified (demo)"}
    if update.status not in allowed_statuses:
        raise HTTPException(status_code=422, detail="Choose a supported demo status.")

    with connect_db() as db:
        row = db.execute("SELECT * FROM reports WHERE id = ?", (report_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Report not found.")
        after_image = update.afterImage if update.afterImage is not None else row["after_image"]
        if update.status == "Verified (demo)" and not after_image:
            raise HTTPException(status_code=409, detail="Add a completion photo before marking this demo item verified.")
        db.execute("UPDATE reports SET status = ?, after_image = ? WHERE id = ?", (update.status, after_image, report_id))
        updated = db.execute(f"{REPORT_SELECT} WHERE r.id = ?", (report_id,)).fetchone()
    return report_dict(updated)


@app.post("/api/feedback", status_code=201)
def create_feedback(feedback: FeedbackInput):
    with connect_db() as db:
        db.execute(
            "INSERT INTO feedback (report_id, rating, note, created_at) VALUES (?, ?, ?, ?)",
            (feedback.reportId, feedback.rating, feedback.note, datetime.now(timezone.utc).isoformat()),
        )
    return {"saved": True, "scope": "local demo only"}


@app.get("/api/feedback")
def list_feedback():
    with connect_db() as db:
        rows = db.execute("SELECT report_id, rating, note, created_at FROM feedback ORDER BY id DESC LIMIT 30").fetchall()
    return [{"reportId": row["report_id"], "rating": row["rating"], "note": row["note"], "createdAt": row["created_at"]} for row in rows]


@app.get("/api/feedback/summary")
def feedback_summary():
    with connect_db() as db:
        result = db.execute("SELECT COUNT(*) AS count, ROUND(AVG(rating), 1) AS average FROM feedback").fetchone()
    return {"count": result["count"], "averageRating": result["average"]}


# ═════════════════════════════════════════════════════════════════════════════
# City-Wide Wards, Localities, Reverse Geocoding & Location Analytics
# ═════════════════════════════════════════════════════════════════════════════

def ward_dict(row: sqlite3.Row, loc_count: int = 0, complaint_count: int = 0, open_count: int = 0) -> dict:
    geojson_obj = None
    if row["boundary_geojson"]:
        try:
            geojson_obj = json.loads(row["boundary_geojson"])
        except Exception:
            geojson_obj = None
    return {
        "id": row["id"],
        "wardNumber": row["ward_number"],
        "wardName": row["ward_name"],
        "zone": row["zone"],
        "boundaryGeojson": geojson_obj,
        "boundaryVerified": bool(row["boundary_verified"]),
        "sourceNote": row["source_note"],
        "localityCount": loc_count,
        "complaintCount": complaint_count,
        "openCount": open_count,
        "updatedAt": row["updated_at"],
    }


def locality_dict(row: sqlite3.Row) -> dict:
    keys = row.keys()
    return {
        "id": row["id"],
        "name": row["name"],
        "localityType": row["locality_type"],
        "pincode": row["pincode"],
        "latitude": row["latitude"],
        "longitude": row["longitude"],
        "wardId": row["ward_id"],
        "wardNumber": row["ward_number"] if "ward_number" in keys else None,
        "wardName": row["ward_name"] if "ward_name" in keys else None,
        "mappingStatus": row["mapping_status"],
        "aliases": row["aliases"],
        "isActive": bool(row["is_active"]),
        "complaintCount": row["complaint_count"] if "complaint_count" in keys else 0,
    }


@app.get("/api/wards")
def list_wards():
    with connect_db() as db:
        wards = db.execute("SELECT * FROM wards ORDER BY ward_number ASC").fetchall()
        loc_counts = {
            r["ward_id"]: r["cnt"]
            for r in db.execute("SELECT ward_id, COUNT(*) AS cnt FROM localities WHERE is_active = 1 AND ward_id IS NOT NULL GROUP BY ward_id").fetchall()
        }
        rep_counts = {
            r["ward_id"]: (r["total"], r["open_cnt"])
            for r in db.execute(
                """SELECT cl.ward_id,
                          COUNT(*) AS total,
                          SUM(CASE WHEN r.status NOT IN ('Resolved', 'Verified (demo)') THEN 1 ELSE 0 END) AS open_cnt
                   FROM complaint_locations cl
                   JOIN reports r ON r.id = cl.report_id
                   WHERE cl.ward_id IS NOT NULL
                   GROUP BY cl.ward_id"""
            ).fetchall()
        }
        return [
            ward_dict(
                w,
                loc_counts.get(w["id"], 0),
                rep_counts.get(w["id"], (0, 0))[0],
                rep_counts.get(w["id"], (0, 0))[1] or 0,
            )
            for w in wards
        ]


@app.post("/api/wards", status_code=201)
def create_ward(payload: WardInput):
    now = datetime.now(timezone.utc).isoformat()
    boundary_str = validate_boundary_geojson(payload.boundaryGeojson)
    with connect_db() as db:
        existing = db.execute("SELECT 1 FROM wards WHERE ward_number = ?", (payload.wardNumber,)).fetchone()
        if existing:
            raise HTTPException(status_code=409, detail=f"Ward {payload.wardNumber} already exists.")
        cursor = db.execute(
            """INSERT INTO wards (ward_number, ward_name, zone, boundary_geojson, boundary_verified, source_note, created_at, updated_at)
               VALUES (?, ?, ?, ?, ?, ?, ?, ?)""",
            (
                payload.wardNumber, payload.wardName.strip(), payload.zone.strip(),
                boundary_str, 1 if (boundary_str and payload.boundaryVerified) else 0,
                payload.sourceNote.strip(), now, now,
            ),
        )
        row = db.execute("SELECT * FROM wards WHERE id = ?", (cursor.lastrowid,)).fetchone()
    return ward_dict(row)


@app.patch("/api/wards/{ward_id}")
def update_ward(ward_id: int, payload: WardUpdate):
    now = datetime.now(timezone.utc).isoformat()
    with connect_db() as db:
        row = db.execute("SELECT * FROM wards WHERE id = ?", (ward_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Ward not found.")
        ward_name = payload.wardName.strip() if payload.wardName else row["ward_name"]
        zone = payload.zone.strip() if payload.zone is not None else row["zone"]
        source_note = payload.sourceNote.strip() if payload.sourceNote is not None else row["source_note"]
        if payload.boundaryGeojson is not None:
            boundary_str = validate_boundary_geojson(payload.boundaryGeojson)
        else:
            boundary_str = row["boundary_geojson"]
        verified = row["boundary_verified"]
        if payload.boundaryVerified is not None:
            verified = 1 if (payload.boundaryVerified and boundary_str) else 0
        elif not boundary_str:
            verified = 0

        db.execute(
            """UPDATE wards
               SET ward_name = ?, zone = ?, boundary_geojson = ?, boundary_verified = ?, source_note = ?, updated_at = ?
               WHERE id = ?""",
            (ward_name, zone, boundary_str, verified, source_note, now, ward_id),
        )
        updated = db.execute("SELECT * FROM wards WHERE id = ?", (ward_id,)).fetchone()
    return ward_dict(updated)


@app.get("/api/localities")
def list_localities(
    q: str | None = Query(default=None),
    ward_id: int | None = Query(default=None),
    pincode: str | None = Query(default=None),
    unassigned_only: bool = Query(default=False),
    limit: int = Query(default=200, ge=1, le=500),
):
    sql = """
    SELECT l.*, w.ward_number, w.ward_name,
           (SELECT COUNT(*) FROM complaint_locations cl WHERE cl.locality_id = l.id OR LOWER(cl.locality) = LOWER(l.name)) AS complaint_count
    FROM localities l
    LEFT JOIN wards w ON w.id = l.ward_id
    WHERE l.is_active = 1
    """
    params: list = []
    if q:
        like = f"%{q.strip().lower()}%"
        sql += " AND (LOWER(l.name) LIKE ? OR LOWER(l.aliases) LIKE ? OR LOWER(l.locality_type) LIKE ? OR COALESCE(l.pincode, '') LIKE ?)"
        params.extend([like, like, like, like])
    if ward_id is not None:
        sql += " AND l.ward_id = ?"
        params.append(ward_id)
    if unassigned_only:
        sql += " AND l.ward_id IS NULL"
    if pincode:
        sql += " AND l.pincode = ?"
        params.append(pincode.strip())
    sql += " ORDER BY l.name ASC LIMIT ?"
    params.append(limit)
    with connect_db() as db:
        rows = db.execute(sql, params).fetchall()
    return [locality_dict(r) for r in rows]


@app.post("/api/localities", status_code=201)
def create_locality(payload: LocalityInput):
    now = datetime.now(timezone.utc).isoformat()
    with connect_db() as db:
        if payload.wardId is not None:
            w = db.execute("SELECT id FROM wards WHERE id = ?", (payload.wardId,)).fetchone()
            if not w:
                raise HTTPException(status_code=404, detail="Assigned ward not found.")
        status = payload.mappingStatus
        if status not in {"official_verified", "admin_assigned", "pending_official_mapping"}:
            status = "admin_assigned" if payload.wardId is not None else "pending_official_mapping"
        try:
            cursor = db.execute(
                """INSERT INTO localities
                   (name, locality_type, pincode, latitude, longitude, ward_id, mapping_status, aliases, is_active, created_at, updated_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, 1, ?, ?)""",
                (
                    payload.name.strip(), payload.localityType.strip(),
                    payload.pincode.strip() if payload.pincode else None,
                    payload.latitude, payload.longitude, payload.wardId, status,
                    payload.aliases.strip(), now, now,
                ),
            )
        except sqlite3.IntegrityError as exc:
            raise HTTPException(status_code=409, detail="A locality with this name and PIN code already exists.") from exc
        row = db.execute(
            """SELECT l.*, w.ward_number, w.ward_name
               FROM localities l LEFT JOIN wards w ON w.id = l.ward_id
               WHERE l.id = ?""",
            (cursor.lastrowid,),
        ).fetchone()
    return locality_dict(row)


@app.patch("/api/localities/{locality_id}")
def update_locality(locality_id: int, payload: LocalityUpdate):
    now = datetime.now(timezone.utc).isoformat()
    with connect_db() as db:
        row = db.execute("SELECT * FROM localities WHERE id = ?", (locality_id,)).fetchone()
        if not row:
            raise HTTPException(status_code=404, detail="Locality not found.")

        next_ward_id = None if payload.clearWard else (payload.wardId if payload.wardId is not None else row["ward_id"])
        if next_ward_id is not None:
            w = db.execute("SELECT id, ward_number FROM wards WHERE id = ?", (next_ward_id,)).fetchone()
            if not w:
                raise HTTPException(status_code=404, detail="Assigned ward not found.")
            next_ward_number = w["ward_number"]
        else:
            next_ward_number = None

        next_status = payload.mappingStatus
        if next_status not in {"official_verified", "admin_assigned", "pending_official_mapping"}:
            if payload.clearWard:
                next_status = "pending_official_mapping"
            elif payload.wardId is not None and row["mapping_status"] == "pending_official_mapping":
                next_status = "admin_assigned"
            else:
                next_status = row["mapping_status"]

        db.execute(
            """UPDATE localities
               SET name = ?, locality_type = ?, pincode = ?, latitude = ?, longitude = ?,
                   ward_id = ?, mapping_status = ?, aliases = ?, updated_at = ?
               WHERE id = ?""",
            (
                payload.name.strip() if payload.name else row["name"],
                payload.localityType.strip() if payload.localityType else row["locality_type"],
                payload.pincode.strip() if payload.pincode is not None else row["pincode"],
                payload.latitude if payload.latitude is not None else row["latitude"],
                payload.longitude if payload.longitude is not None else row["longitude"],
                next_ward_id,
                next_status,
                payload.aliases.strip() if payload.aliases is not None else row["aliases"],
                now,
                locality_id,
            ),
        )

        # Keep linked complaint_locations synced when admin assigns/updates locality ward
        db.execute(
            """UPDATE complaint_locations
               SET ward_id = ?, ward_number = ?, updated_at = ?
               WHERE locality_id = ?""",
            (next_ward_id, next_ward_number, now, locality_id),
        )

        updated = db.execute(
            """SELECT l.*, w.ward_number, w.ward_name
               FROM localities l LEFT JOIN wards w ON w.id = l.ward_id
               WHERE l.id = ?""",
            (locality_id,),
        ).fetchone()
    return locality_dict(updated)


@app.get("/api/location/detect")
def detect_location(
    lat: float = Query(..., ge=-90, le=90),
    lon: float = Query(..., ge=-180, le=180),
):
    with connect_db() as db:
        return detect_location_in_db(db, lat, lon)


@app.get("/api/reverse-geocode")
def reverse_geocode(
    lat: float = Query(..., ge=-90, le=90),
    lon: float = Query(..., ge=-180, le=180),
):
    with connect_db() as db:
        spatial = detect_location_in_db(db, lat, lon)

    nominatim_address = None
    detected_area = None
    pincode = None
    road = None
    try:
        url = f"https://nominatim.openstreetmap.org/reverse?format=json&lat={lat:.6f}&lon={lon:.6f}&addressdetails=1&zoom=18"
        req = urllib.request.Request(
            url,
            headers={"User-Agent": "SWACHNavsariCivicPlatform/2.0 (https://navsaricity.in)", "Accept": "application/json"},
        )
        with urllib.request.urlopen(req, timeout=6) as resp:
            payload = json.loads(resp.read().decode("utf-8"))
        addr = payload.get("address", {})
        road = addr.get("road") or addr.get("pedestrian") or addr.get("neighbourhood")
        detected_area = (
            addr.get("suburb")
            or addr.get("neighbourhood")
            or addr.get("quarter")
            or addr.get("town")
            or addr.get("village")
            or road
            or addr.get("city")
        )
        pincode = addr.get("postcode")
        nominatim_address = payload.get("display_name")
    except (urllib.error.URLError, TimeoutError, json.JSONDecodeError, Exception):
        nominatim_address = None

    nearest = spatial["nearestLocality"]
    if not detected_area and nearest:
        detected_area = nearest["name"]
    if not pincode and nearest:
        pincode = nearest["pincode"]
    if not nominatim_address:
        nominatim_address = (
            f"{nearest['name']}, Navsari, Gujarat {pincode or ''}".strip()
            if nearest
            else f"Coordinates {lat:.5f}, {lon:.5f} (Navsari area)"
        )

    return {
        **spatial,
        "detectedArea": detected_area or "Navsari",
        "road": road,
        "pincode": pincode,
        "formattedAddress": nominatim_address,
        "reverseGeocoded": bool(road or nominatim_address and "Coordinates " not in nominatim_address),
    }


@app.get("/api/analytics/locations")
def location_analytics():
    with connect_db() as db:
        ward_rows = db.execute(
            """SELECT w.id AS ward_id, w.ward_number, w.ward_name, w.boundary_verified,
                      COUNT(cl.report_id) AS total_reports,
                      SUM(CASE WHEN r.status IN ('Resolved', 'Verified (demo)') THEN 1 ELSE 0 END) AS resolved_reports
               FROM wards w
               LEFT JOIN complaint_locations cl ON cl.ward_id = w.id
               LEFT JOIN reports r ON r.id = cl.report_id
               GROUP BY w.id
               ORDER BY total_reports DESC, w.ward_number ASC"""
        ).fetchall()

        locality_rows = db.execute(
            """SELECT COALESCE(cl.locality, r.area) AS locality_name,
                      cl.ward_id,
                      w.ward_number,
                      COUNT(r.id) AS total_reports,
                      SUM(CASE WHEN r.status IN ('Resolved', 'Verified (demo)') THEN 1 ELSE 0 END) AS resolved_reports
               FROM reports r
               LEFT JOIN complaint_locations cl ON cl.report_id = r.id
               LEFT JOIN wards w ON w.id = cl.ward_id
               GROUP BY LOWER(COALESCE(cl.locality, r.area))
               ORDER BY total_reports DESC, locality_name ASC"""
        ).fetchall()

        unassigned_count = db.execute(
            """SELECT COUNT(*) FROM reports r
               LEFT JOIN complaint_locations cl ON cl.report_id = r.id
               WHERE cl.ward_id IS NULL"""
        ).fetchone()[0]

    return {
        "wards": [
            {
                "wardId": r["ward_id"],
                "wardNumber": r["ward_number"],
                "wardName": r["ward_name"],
                "boundaryVerified": bool(r["boundary_verified"]),
                "totalReports": r["total_reports"] or 0,
                "openReports": (r["total_reports"] or 0) - (r["resolved_reports"] or 0),
                "resolvedReports": r["resolved_reports"] or 0,
            }
            for r in ward_rows
        ],
        "localities": [
            {
                "locality": r["locality_name"],
                "wardId": r["ward_id"],
                "wardNumber": r["ward_number"],
                "totalReports": r["total_reports"] or 0,
                "openReports": (r["total_reports"] or 0) - (r["resolved_reports"] or 0),
                "resolvedReports": r["resolved_reports"] or 0,
            }
            for r in locality_rows
        ],
        "unassignedReports": unassigned_count,
    }
