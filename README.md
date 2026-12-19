# Rescue Life — Crashworthiness-Driven Trauma Dispatch & Pre-Arrival Readiness

**IIT Madras Road Safety Hackathon 2027 (CoERS) — Theme 03: Emergency Care that Saves Crash Victims**

- **Live Demo URL:** _[Add deployed Vercel / Render URL before submission]_
- **Demo Video (≤ 2 min):** _[Add walkthrough video link before submission]_
- **Screenshots:** _[Add Victim SOS, Paramedic Triage, and Hospital Command screenshots before submission]_

---

## Theme & Protected Road Users

- **Competition Track:** Theme 03 — *Emergency Care that Saves Crash Victims*
- **Primary Protected Road Users:**
  1. **Two-wheeler riders and pillion passengers** (vulnerable to high rotational brain injury and unhelmeted head trauma)
  2. **Four-wheeler occupants** (ICE, EV, and CNG vehicles requiring crashworthiness triage and ISO 17840 extrication safety)
  3. **Rural & highway crash victims** stranded across cellular dead zones where delayed discovery and uncoordinated hospital routing cost lives
- **Context:** India's road network faces **1,84,769 annual fatalities** at **36.7 deaths per 100 accidents** (MoRTH 2025), with **71.5% of fatalities in rural corridors** and **424 NHAI highway cellular dead zones**. Rescue Life compresses detection, ambulance dispatch, trauma-capable hospital matching, and pre-arrival clinical handover into the **NHAI 10-minute scene SLA** and **60-minute Golden Hour**.

---

## What Runs Today (Phase-1 Software PoC)

Built on **Node.js + Express + Socket.io + MongoDB (`2dsphere` geospatial index with automatic in-memory fallback) + React (Vite) + Tailwind CSS + Leaflet + OpenStreetMap**:

1. **Multi-Gate False-Alarm Physics Rejection (`/victim`):**
   - Includes a live **Simulate Pothole / Phone Drop (Test Filter)** verification panel demonstrating how a `31.0 g` peak shock with `8 ms` impact duration (`< 40 ms` deformation gate), `2.4 km/h` 250 ms $\Delta v$, and `0.31` EN 1317 ASI (Class A) is **rejected locally without dispatching an SOS**.
   - Supports `DeviceMotionEvent` (`> 25 m/s²`) accelerometer monitoring and a 15-second audio/visual abort countdown for self-mode triggers.
2. **Crashworthiness & Two-Wheeler Pillion Biomechanics:**
   - Captures vehicle profile (`ICE`, `EV`, `TWO_WHEELER`), restraint status (`Seatbelt / Helmet Fastened`), and **Pillion Rider Present** (`occupantCount: 1 | 2`).
   - Transmits $\Delta v$, EN 1317 `ASI` & grade, Principal Direction of Force (`PDOF`), `evThermalAlert`, URGENCY severe-injury probability `pMais3Plus`, `hic15` (`740` unhelmeted vs. `310` helmeted 2W), and `rotationalAccelRadS2` (`13,800 rad/s²` rotational TBI flag).
3. **Multi-Source Intake & Spatial-Temporal Deduplication (`POST /api/sos/trigger`):**
   - Accepts alerts from `SMARTPHONE_SENSOR`, `BYSTANDER_WEB`, `V_NODE_IOT_SIM`, and `W_NODE_HELMET_SIM`.
   - Suppresses duplicate alerts within **150 meters** and **3 minutes** of an active incident—incrementing `corroborationCount`, merging `sources`, upgrading severity/triage if higher, emitting `incident_corroborated`, and preventing duplicate ambulance dispatch.
4. **Capability-Aware MoHFW Trauma Routing & Zero-Bed Auto-Rerouting:**
   - Models `Hospital` capabilities (`traumaLevel` `1`–`3`, `hasCT`, `hasNeuro`, `pmRahatEmpaneled`).
   - High-acuity crashes (`CRITICAL`, `pMais3Plus >= 20`, or `Head Trauma`) **bypass closer Level III stabilization clinics** and route to the nearest **Level I / II** hospital with ICU beds (`routingReason` displayed on Paramedic & Hospital screens).
   - Dropping an assigned hospital's ICU beds to `0` triggers `hospital_reassigned` to automatically re-route active units to the next nearest ICU-ready trauma center (with a Level I diversion fallback and `capacityWarning: true` if all hospitals hit `0` beds).
5. **OSRM Road-Snapped Navigation & Offline-First Rural Fallbacks (`/ambulance`, `/victim`):**
   - Snaps ambulance routes to real OpenStreetMap road geometry via public OSRM (`routing.openstreetmap.de`) with automatic straight-line fallback when offline.
   - Auto-syncs nearby OpenStreetMap hospitals around your running location (`Nominatim` / `Overpass` with 4s `AbortController` timeout, rounded-coordinate cache, and silent `seedData.js` fallback).
   - Queues offline SOS payloads in `localStorage` for automatic retry on reconnect and provides a pre-filled **`sms:112`** Rural SMS Fallback link.
6. **Deterministic ACS 2021 Triage, ISO 17840 Rescue Sheet & Good Samaritan Shield (`/ambulance`, `/victim`):**
   - **Non-LLM Deterministic ACS 2021 Field Triage Engine:** RED Criteria toggles (`Motor GCS < 6`, `SpO2 < 90%`, `RR < 10 or > 29`, `SBP < 90 mmHg`, `Major Hemorrhage`) elevate priority to **RED TRAUMA** and surface the **MoHFW Trauma Action Checklist**.
   - **ISO 17840 Vehicle Rescue Sheet** for `EV`/`CNG` vehicles (HV cut-off loop warnings, thermal runaway perimeter, undeployed airbag zones).
   - **Rah-Veer / Good Samaritan Shield (Motor Vehicles Act Sec. 134A)** in Bystander mode with instant countdown-free dispatch and critical first-aid reminders.
7. **ABDM HL7 FHIR R4 Handover, PM-RAHAT & Live PoC Telemetry (`/hospital`):**
   - Live dual **NHAI 10-minute scene SLA** and **60-minute Golden Hour** countdowns.
   - **PM-RAHAT Cashless Pre-Auth (₹1.5 Lakh / 7 Days)** + `e-DAR / CCTNS Packet Ready` verification (`PATCH /api/incidents/:id/preauth`).
   - Copyable **ABDM HL7 FHIR R4 (`ndhm.in#6.5.0`)** JSON modal (`Patient`, `Encounter`, `Observation` with LOINC/SNOMED codes including $\Delta v$, ASI, $HIC_{15}$, rotational acceleration, and occupant count).
   - **Live PoC Telemetry** header badge showing measured server dispatch latency (`ms`), deduplicated alerts suppressed, and routing mode.

---

## System Architecture

```mermaid
flowchart LR
  V["Victim / Bystander (/victim)"] -->|"POST /api/sos/trigger + Biomechanics"| API["Express + Socket.io API (:5000)"]
  V -.->|"3-Gate Physics Filter"| V
  V -.->|"Dead-Zone Fallback: sms:112 + Queue"| SMS["Offline SMS / Auto-Retry"]
  A["Paramedic (/ambulance)"] -->|"ACS 2021 Triage & Status"| API
  A -->|"emit ambulance_location_update (1s)"| API
  A <-->|"Road Geometry"| OSRM["OSRM Public Routing API"]
  H["Hospital Command (/hospital)"] -->|"ICU Beds / PM-RAHAT / FHIR R4"| API
  API <-->|"150m / 3m Dedup + Level I-III Routing"| DB[("MongoDB Atlas / In-Memory Store")]
  API <-->|"Cached 4s Local Hospital Sync"| OSM["OpenStreetMap Nominatim / Overpass"]
  API -->|"Socket Events (corroborated / reassigned / triage)"| V
  API -->|"Socket Events"| A
  API -->|"Socket Events"| H
```

---

## Honest Limitations & Failure Modes

1. **Indoor / Tunnel GPS Drift:** Browser `navigator.geolocation` can drift by 50–300 m indoors or in underpasses; the demo therefore supports selectable corridor coordinates alongside live GPS, and Phase-2 relies on dedicated external L1/L5 NavIC+GPS hardware.
2. **Android OEM Background Killing:** Aggressive battery managers on standalone mobile web/PWA apps can suspend background `DeviceMotionEvent` listeners; production in-vehicle protection requires dedicated always-powered hardware (V-Node / W-Node).
3. **Rural Cellular Dead Zones:** Browser HTTP requests fail in zero-signal highway stretches. Phase-1 mitigates this with local `localStorage` queuing + auto-retry and a pre-filled `sms:112` URI; Phase-2 bridges dead zones via 865–868 MHz LoRa relay.
4. **Public OSRM / Overpass Rate Limits:** Public OpenStreetMap routing and Overpass endpoints may throttle (`429`/`504`) under heavy load. Rescue Life mitigates this with a 4-second `AbortController` timeout, in-memory coordinate caching, straight-line route fallback, and `seedData.js` hospital fallback.
5. **Simulated Institutional Feeds:** Hospital ICU bed counts, blood bank stock, `e-DAR / CCTNS` packet verification, `PM-RAHAT` TMS 2.0 pre-auth approval, and `ABDM` FHIR R4 handover are simulated PoC workflows pending state health authority / NHA / NIC sandbox credentials.

---

## Real-World Deployment & Phase-2 Hardware Roadmap

### Who Operates Rescue Life Post-Pilot
- **108 / 112 State EMS Dispatch Centers:** Monitor multi-source corroborated crash alerts and fleet movement on the command map.
- **NHAI Highway Patrol & Corridor Concessionaires:** Track 10-minute SLA compliance and dispatch nearest empanelled ambulances across dead-zone corridors.
- **Empanelled MoHFW Trauma Centers (Level I–III):** Manage live ICU/blood capacity, prepare trauma bays from incoming biomechanics & ACS 2021 triage, and execute PM-RAHAT cashless pre-authorization + ABDM FHIR R4 admission.

### Phase-2 Hardware Integration (Dual-Node Edge Architecture)
- **V-Node (In-Vehicle Pod) + External Clip-On W-Node (Two-Wheeler Helmet Pod):**
  - **MCU & Crash IMU:** **ESP32-S3** + **ST LSM6DSV320X** dual-range IMU (`±16g` precision + `±320g` high-g core) executing the 3-gate physics filter locally on-device.
  - **Telemetry & NavIC Positioning:** **Quectel EC200U-CN** (4G LTE Cat-1 + SMS fallback) + **Quectel L89HA** multi-constellation **NavIC + GPS** module.
  - **Dead-Zone Mesh:** **India WPC-compliant 865–868 MHz SX1262 LoRa** hop relay across **424 NHAI highway dead zones**.
  - **Estimated BOM:** ~**₹6,931** single-unit MVP prototype / ~**₹3,292** at production scale.
  - **Privacy by Design (DPDP Act 2023):** Continuous accelerometer waveforms stay strictly in an on-device circular buffer; zero driving telemetry is transmitted unless a crash passes all 3 physics gates.

---

## Local, Deployment & Smoke Test Setup

### 1. Environment Variables
- `backend/.env` (from `backend/.env.example`):
  ```env
  PORT=5000
  MONGO_URI=mongodb://127.0.0.1:27017/goldenhour
  FRONTEND_URL=http://localhost:5173
  ```
  *(Set `FRONTEND_URL` to a comma-separated list of deployed Vercel origins in production on Render, or leave unset for `*` fallback. Health check: `GET /api/health`.)*
- `frontend/.env` (from `frontend/.env.example`):
  ```env
  VITE_API_URL=http://localhost:5000
  VITE_SOCKET_URL=http://localhost:5000
  ```

### 2. Install & Run Locally
```powershell
npm run install:all
npm run dev
```
Open all 3 role views side-by-side:
- **Landing & Role Switcher:** `http://localhost:5173/`
- **Victim / Bystander:** `http://localhost:5173/victim`
- **Paramedic:** `http://localhost:5173/ambulance`
- **Hospital Command:** `http://localhost:5173/hospital`

### 3. Run Automated Smoke Test & KPI Benchmark
```powershell
npm run test:smoke
```

---

## Credits & Attributions

- **Maps & Geospatial Routing:** OpenStreetMap contributors, Leaflet (`react-leaflet`), OSRM (`routing.openstreetmap.de`), Nominatim, and Overpass API.
- **Road Safety Data & Policy Frameworks:** MoRTH Road Accidents in India statistics, CoERS (IIT Madras), NHAI 10-minute SLA, PM-RAHAT / e-DAR frameworks, and Motor Vehicles Act Sec. 134A.
- **Clinical & Interoperability Standards:** ACS 2021 National Guideline for Field Triage of Injured Patients, ABDM / NHA HL7 FHIR R4 Implementation Guide (`ndhm.in#6.5.0`), EN 1317 ASI, and ISO 17840 rescue sheets.
