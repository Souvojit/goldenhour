<div align="center">

# Rescue Life

**Crashworthiness-Driven Trauma Dispatch & Pre-Arrival Readiness Platform**

*IIT Madras Road Safety Hackathon 2027 (CoERS) — Theme 03: Emergency Care that Saves Crash Victims*

[![Stack](https://img.shields.io/badge/Stack-MERN%20%2B%20Socket.io%20%2B%20Leaflet-0284c7?style=flat-square)](#tech-stack)
[![UI](https://img.shields.io/badge/UI-Light%20Command%20%2B%20Framer%20Motion-142B4A?style=flat-square)](#3-live-application-screenshots)
[![Routing](https://img.shields.io/badge/Routing-OSRM%20%2B%20MoHFW%20Level%20I--III-e11d48?style=flat-square)](#4-core-implemented-features-phase-1-software-poc)
[![Standards](https://img.shields.io/badge/Standards-ACS%202021%20%7C%20ISO%2017840%20%7C%20ABDM%20FHIR%20R4-10b981?style=flat-square)](#4-core-implemented-features-phase-1-software-poc)
[![Smoke Test](https://img.shields.io/badge/Smoke%20Test-7%2F7%20Checks%20PASS-22c55e?style=flat-square)](#7-verified-smoke-test--measured-kpi-benchmarks)

**Live Demo URL:** _[Add deployed Vercel URL before submission]_ &nbsp;•&nbsp;
**Demo Video (≤ 2 min):** _[Add walkthrough video link before submission]_ &nbsp;•&nbsp;
**Repository:** [github.com/Souvojit/rescue-life](https://github.com/Souvojit/rescue-life)

</div>

---

## Contents

1. [Problem Statement & Protected Road Users](#1-problem-statement--protected-road-users)
2. [Solution Overview & 3 Role Views](#2-solution-overview--3-role-views)
3. [Live Application Screenshots](#3-live-application-screenshots)
4. [Core Implemented Features (Phase-1 Software PoC)](#4-core-implemented-features-phase-1-software-poc)
5. [System Architecture & Tech Stack](#5-system-architecture--tech-stack)
6. [REST API & Socket.io Reference](#6-rest-api--socketio-reference)
7. [Verified Smoke Test & Measured KPI Benchmarks](#7-verified-smoke-test--measured-kpi-benchmarks)
8. [Honest Limitations & Failure Modes](#8-honest-limitations--failure-modes)
9. [Real-World Deployment & Phase-2 Hardware Roadmap](#9-real-world-deployment--phase-2-hardware-roadmap)
10. [Repository Structure](#10-repository-structure)
11. [Local Setup, Deployment & Smoke Tests](#11-local-setup-deployment--smoke-tests)
12. [Credits & Attributions](#12-credits--attributions)

---

## 1. Problem Statement & Protected Road Users

India's road trauma response breaks down in the first minutes after impact—especially outside urban cores and along cellular dead zones. **Rescue Life** connects crash victims, Good Samaritan bystanders, ambulance paramedics, and hospital trauma centers in real time to compress detection, capability-matched dispatch, and hospital preparation into the **NHAI 10-minute scene SLA** and **60-minute Golden Hour**.

| Road-Safety Indicator (MoRTH 2025 / NHAI) | National Reality | How Rescue Life Addresses It |
| --- | --- | --- |
| **Annual Road Fatalities** | **1,84,769** deaths (**36.7** per 100 accidents) | Sub-second automated dispatch + pre-arrival hospital readiness |
| **Rural Fatality Share** | **71.5%** of fatalities occur in rural corridors | Offline `localStorage` queue + pre-filled `sms:112` fallback |
| **Highway Dead Zones** | **424** NHAI highway cellular dead zones | Offline SMS fallback (Phase 1) + 865–868 MHz LoRa relay (Phase 2) |
| **Hospital Mismatch** | Nearest clinics often lack CT/Neuro/ICU capacity | Capability-aware MoHFW Level I–III routing + zero-bed auto-reroute |

### Primary Protected Road Users
- **Two-Wheeler Riders & Pillion Passengers:** High rotational traumatic brain injury (`rotationalAccelRadS2`), `HIC15` severity modeling, pillion occupancy tracking (`occupantCount: 1 | 2`), and helmet-safety guidance.
- **Four-Wheeler Occupants (ICE / EV / CNG):** Restraint status, EN 1317 ASI, $\Delta v$, PDOF, and **ISO 17840** extrication/EV thermal runaway rescue sheets.
- **Rural & Highway Crash Victims:** Instant **Motor Vehicles Act Sec. 134A** bystander reporting and dead-zone SMS fallback.

---

## 2. Solution Overview & 3 Role Views

Rescue Life runs as a unified responsive web app with three side-by-side role routes so judges and dispatchers can observe the full end-to-end trauma loop live:

| Route | Role | Key Capabilities |
| --- | --- | --- |
| `/` | **Command Hub** | Light Command dashboard with live fleet/ICU KPI strip, animated OSRM corridor preview, simulation alert banner, Trauma Centre Readiness table, and one-click tab launchers |
| `/victim` | **Victim / Bystander App** | Medical ID cache, 3-gate false-alarm filter test, `DeviceMotionEvent` trigger, Bystander Sec. 134A mode, offline `sms:112` queue & fallback, live ETA & map |
| `/ambulance` | **Paramedic Console** | Auto-lock on dispatch, OSRM road-snapped 1s GPS simulation, biomechanics strip, ISO 17840 rescue sheet, deterministic ACS 2021 triage |
| `/hospital` | **Hospital Trauma Command** | Light Command Leaflet map, live emergency alerts, NHAI 10m SLA & 60m Golden Hour timers, PM-RAHAT pre-auth, ABDM FHIR R4 modal, live ICU/blood controls |

---

## 3. Live Application Screenshots

All four views share the **Rescue Life — Light Command Design System** (exported from Google Stitch) with `Inter` + `JetBrains Mono` typography and smooth **Framer Motion** transitions (`cubic-bezier(0.22, 1, 0.36, 1)`, `AnimatePresence`, `layoutId` shared pills, and `prefers-reduced-motion` support).

| Command Hub (`/`) | Victim & Bystander SOS (`/victim`) |
| :---: | :---: |
| ![Rescue Life Command Hub](docs/screenshots/01-light-command-hub.png) | ![Victim and Bystander SOS](docs/screenshots/02-light-victim-sos.png) |

| Paramedic Unit Console (`/ambulance`) | Hospital Trauma & Command Center (`/hospital`) |
| :---: | :---: |
| ![Paramedic Unit Console](docs/screenshots/03-light-paramedic-console.jpg) | ![Hospital Trauma Command Center](docs/screenshots/04-light-hospital-command.jpg) |

---

## 4. Core Implemented Features (Phase-1 Software PoC)

### Detection, Filtering & Multi-Source Intake
- **3-Gate False-Alarm Physics Proof (`/victim`):** *Simulate Pothole / Phone Drop (Test Filter)* demonstrates how a `31.0 g` peak shock with `8 ms` impact duration (`< 40 ms` deformation gate), `2.4 km/h` 250 ms $\Delta v$, and `0.31` EN 1317 ASI (`Class A`) is **rejected locally with no SOS dispatched**.
- **Crashworthiness & Two-Wheeler Pillion Biomechanics:** Transmits propulsion (`ICE`, `EV`, `CNG`, `TWO_WHEELER`), restraint status (`restraintUsed`), `occupantCount` (`1` or `2` with **Pillion Rider Present**), $\Delta v$, EN 1317 `asi` + `asiGrade`, `pdof`, `evThermalAlert`, URGENCY `pMais3Plus`, `hic15` (`740` unhelmeted vs. `310` helmeted 2W), and `rotationalAccelRadS2` (`13,800 rad/s²` rotational TBI warning).
- **Spatial-Temporal Duplicate Incident Deduplication (`POST /api/sos/trigger`):** Accepts `SMARTPHONE_SENSOR`, `BYSTANDER_WEB`, `V_NODE_IOT_SIM`, and `W_NODE_HELMET_SIM`. Alerts within **150 m** and **3 minutes** of an active incident suppress duplicate dispatch, increment `corroborationCount`, merge `sources` & severity/triage upgrades, and emit `incident_corroborated`.

### Routing, Clinical Triage & Hospital Handover
- **Capability-Aware MoHFW Trauma Routing:** Models `traumaLevel` (`1`–`3`), `hasCT`, `hasNeuro`, and `pmRahatEmpaneled`. High-acuity crashes (`CRITICAL`, `pMais3Plus >= 20`, or `Head Trauma`) **bypass closer Level III clinics** (`Shibpur Urban Stabilization Clinic`) and route to the nearest **Level I / II** trauma center (`Howrah District Hospital`).
- **Zero-Bed Dynamic Hospital Reassignment:** Dropping a hospital's ICU beds to `0` automatically reassigns active incidents to the next nearest ICU-ready center via `hospital_reassigned` (with a graceful Level I diversion fallback and `capacityWarning: true` if all hospitals hit `0` beds).
- **OSRM Road-Snapped Navigation & Dynamic Hospital Sync:** Uses public OSRM (`routing.openstreetmap.de`) with straight-line fallback, plus OpenStreetMap `Nominatim` / `Overpass` nearby-hospital sync (4s `AbortController` timeout, `RescueLife-IITM-Hackathon/1.0` User-Agent, rounded-coordinate cache, and `seedData.js` fallback).
- **Deterministic ACS 2021 Triage + ISO 17840 Rescue Sheet (`/ambulance`):** Explicit non-LLM clinical rule toggles (`Motor GCS < 6`, `SpO2 < 90%`, `RR < 10 or > 29`, `SBP < 90 mmHg`, `Major Hemorrhage`) escalate priority to **RED TRAUMA** and surface the **MoHFW Trauma Action Checklist** alongside collapsible **EV/CNG ISO 17840** rescue instructions.
- **Rah-Veer Good Samaritan Shield & Offline SMS (`/victim`):** Countdown-free Bystander reporting with **Motor Vehicles Act Sec. 134A** legal protection + first-aid tips, plus offline `localStorage` queue auto-retry and pre-filled `[RESCUE LIFE SOS]` `sms:112` fallback.
- **ABDM HL7 FHIR R4, PM-RAHAT & NHAI SLA (`/hospital`):** Live dual **NHAI 10m SLA** and **60m Golden Hour** timers, **PM-RAHAT Cashless Pre-Auth (₹1.5 Lakh / 7 Days)** + `e-DAR / CCTNS` toggle, **Live PoC Telemetry** header badge (`ms` latency, dedup count, routing mode), and copyable **ABDM FHIR R4 (`ndhm.in#6.5.0`)** JSON modal (`Rescue Life EMS`).

---

## 5. System Architecture & Tech Stack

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

### Tech Stack
| Layer | Technology |
| --- | --- |
| **Frontend** | React 18, Vite 6, Tailwind CSS 3, Framer Motion, React Router 6, `lucide-react`, `socket.io-client` |
| **Design System** | Rescue Life Light Command (Google Stitch), `Inter` & `JetBrains Mono` (`tabular-nums`), reduced-motion accessible animations |
| **Maps & Routing** | Leaflet (`react-leaflet`), OpenStreetMap Tiles, OSRM (`routing.openstreetmap.de`), Nominatim & Overpass API |
| **Backend** | Node.js, Express 4, Socket.io 4, Mongoose 8 (`2dsphere` geospatial indexes + automatic in-memory fallback) |
| **Deployment** | Vercel (`frontend/vercel.json` SPA rewrites) + Render (`GET /api/health`, `FRONTEND_URL` CORS) |

---

## 6. REST API & Socket.io Reference

### REST API Endpoints
| Method | Endpoint | Purpose |
| --- | --- | --- |
| `GET` | `/api/health` | Deployment health check (`{ status: "ok", store, timestamp }`) |
| `GET` | `/api/seed` | Seeds 5 Howrah/Kolkata hospitals (`Level I–III`) and 5 ambulances |
| `POST` | `/api/demo/reset` | Clears active incidents and restores seed fleet & hospital beds |
| `GET` | `/api/state` | Returns hospitals, ambulances, active incidents, and active region center |
| `POST` | `/api/sos/trigger` | Runs 150m/3m deduplication, dispatches nearest unit & capable hospital |
| `POST` | `/api/hospitals/sync-nearby` | Loads nearby OpenStreetMap hospitals around `[lng, lat]` with silent fallback |
| `PATCH` | `/api/hospitals/:id/beds` | Updates ICU beds / blood stock; auto-reassigns active cases if ICU hits `0` |
| `PATCH` | `/api/incidents/:id/triage` | Updates ACS 2021 triage notes & severity |
| `PATCH` | `/api/incidents/:id/preauth` | Toggles PM-RAHAT cashless pre-authorization verification |
| `PATCH` | `/api/incidents/:id/status` | Transitions `PICKED_UP` / `DELIVERED` and frees unit to `AVAILABLE` |

### Socket.io Real-Time Events
| Event | Direction | Summary |
| --- | --- | --- |
| `new_emergency` | Server → Clients | Dispatched incident, unit, hospital, `routingReason`, `dispatchLatencyMs`, ETAs |
| `incident_corroborated` | Server → Clients | Duplicate SOS suppressed; merged `corroborationCount` & `sources` |
| `ambulance_location_update` | Paramedic → Server → Clients | 1-second `{ ambulanceId, incidentId, lat, lng, etaSeconds, phase }` |
| `triage_updated` | Server → Clients | Updated ACS 2021 triage notes, severity, or PM-RAHAT pre-auth |
| `hospital_updated` | Server → Clients | Live ICU bed & blood bank stock updates |
| `hospital_reassigned` | Server → Clients | Automatic zero-bed re-routing (`oldHospitalName` → `newHospital`) |
| `incident_status_updated` | Server → Clients | `PICKED_UP` / `DELIVERED` transition and unit release |
| `hospitals_synced` / `demo_reset` | Server → Clients | Grid sync or full demo reset state broadcast |

---

## 7. Verified Smoke Test & Measured KPI Benchmarks

Running `npm run test:smoke` executes 7 automated end-to-end checks against the live backend (`mode=mongo` with MongoDB Atlas, or automatic `mode=memory` offline):

```text
=== Rescue Life Measured KPI Summary Table ===
┌─────────┬─────────────────────────────────────────┬───────────────────────────────────────┬────────┐
│ (index) │ Metric                                  │ MeasuredValue                         │ Status │
├─────────┼─────────────────────────────────────────┼───────────────────────────────────────┼────────┤
│ 0       │ 'Storage Backend Mode'                  │ 'mongo'                               │ 'PASS' │
│ 1       │ 'EV Crash Server Dispatch Latency'      │ '239 ms'                              │ 'PASS' │
│ 2       │ '2W Pillion Crash Dispatch Latency'     │ '282 ms'                              │ 'PASS' │
│ 3       │ 'Duplicate SOS Suppression (150m / 3m)' │ '2 sources -> 1 ambulance'            │ 'PASS' │
│ 4       │ 'MoHFW Level I Bypass Routing'          │ 'Bypassed Level III -> Level I'       │ 'PASS' │
│ 5       │ 'Zero-Bed Dynamic Reassignment'         │ 'Auto-rerouted on 0 ICU beds'         │ 'PASS' │
│ 6       │ '2W Pillion & HIC15 / Rotational TBI'   │ 'HIC15=740, 13800 rad/s2, 2 occ'      │ 'PASS' │
│ 7       │ 'Invalid Input Validation (400)'        │ 'Bad coords & negative beds rejected' │ 'PASS' │
└─────────┴─────────────────────────────────────────┴───────────────────────────────────────┴────────┘
[SmokeTest] ALL CHECKS PASSED
```

---

## 8. Honest Limitations & Failure Modes

1. **Indoor / Tunnel GPS Drift:** Browser `navigator.geolocation` can drift by 50–300 m indoors or in underpasses; the PoC supports selectable corridor points alongside live GPS, while Phase-2 uses dedicated external L1/L5 NavIC+GPS hardware.
2. **Android OEM Background Killing:** Aggressive battery savers on standalone mobile browsers/PWAs can suspend background `DeviceMotionEvent` listeners; continuous in-vehicle protection requires always-powered edge hardware.
3. **Rural Cellular Dead Zones:** Browser HTTP calls fail in zero-signal highway stretches. Phase 1 mitigates this via local `localStorage` queuing + auto-retry and a pre-filled `sms:112` URI; Phase 2 bridges dead zones over 865–868 MHz LoRa relay.
4. **Public OSRM / Overpass Rate Limits:** Public OpenStreetMap endpoints may throttle (`429`/`504`) under heavy traffic. Rescue Life mitigates this via a 4-second `AbortController` timeout, rounded-coordinate caching, straight-line route fallback, and `seedData.js` hospital fallback.
5. **Simulated Institutional Feeds:** Hospital ICU beds, blood stock, `e-DAR / CCTNS` verification, `PM-RAHAT` TMS 2.0 pre-auth, and `ABDM` FHIR R4 handover are simulated PoC workflows pending institutional NIC/NHA sandbox API access.

---

## 9. Real-World Deployment & Phase-2 Hardware Roadmap

### Who Operates Rescue Life Post-Pilot
- **108 / 112 State EMS Dispatch Centers:** Monitor corroborated crash alerts, deduplicate bystander/sensor noise, and track unit ETAs.
- **NHAI Highway Patrol & Corridor Concessionaires:** Track 10-minute SLA compliance and coordinate responses across dead-zone corridors.
- **Empanelled MoHFW Trauma Centers (Level I–III):** Manage live ICU/blood availability, prepare trauma bays from biomechanics + ACS 2021 triage, and process PM-RAHAT pre-auth + ABDM FHIR R4 admissions.

### Phase-2 Hardware Integration (Dual-Node Edge Architecture)
- **V-Node (In-Vehicle Pod) + External Clip-On W-Node (Two-Wheeler Helmet Pod):**
  - **MCU & Crash IMU:** **ESP32-S3** + **ST LSM6DSV320X** dual-range IMU (`±16g` precision + `±320g` high-g core) executing the 3-gate physics filter locally on-device.
  - **Telemetry & NavIC Positioning:** **Quectel EC200U-CN** (4G LTE Cat-1 + SMS fallback) + **Quectel L89HA** multi-constellation **NavIC + GPS** receiver.
  - **Dead-Zone Mesh:** **India WPC-compliant 865–868 MHz SX1262 LoRa** hop relay across **424 NHAI highway dead zones**.
  - **Estimated BOM:** ~**₹6,931** single-unit MVP prototype / ~**₹3,292** at production scale.
  - **Privacy by Design (DPDP Act 2023):** Continuous accelerometer waveforms remain strictly in an on-device circular buffer; zero driving telemetry is transmitted unless a crash passes all 3 physics gates.

---

## 10. Repository Structure

```text
c:\Road
├── package.json                          # Monorepo scripts (install:all, dev, build, test:smoke)
├── docs/screenshots/                     # Live Light Command UI screenshots (01..04)
├── backend/
│   ├── .env.example                      # PORT, MONGO_URI, FRONTEND_URL
│   └── src/
│       ├── server.js                     # Express + Socket.io server & CORS config
│       ├── models/                       # Ambulance.js, Hospital.js, Incident.js (2dsphere)
│       ├── routes/api.js                 # REST API & Socket.io emitters
│       ├── services/dataStore.js         # Deduplication, MoHFW routing, Mongo/memory store
│       ├── seed/                         # seedData.js & runSeed.js
│       ├── scripts/smokeTest.js          # 7-step automated KPI smoke test
│       └── utils/                        # geo.js & overpass.js
└── frontend/
    ├── .env.example                      # VITE_API_URL, VITE_SOCKET_URL
    ├── vercel.json                       # SPA fallback rewrites for Vercel
    ├── index.html                        # Rescue Life title, favicon & meta description
    └── src/
        ├── App.jsx, main.jsx, index.css
        ├── hooks/useGoldenHourSocket.js  # Centralized Socket.io sync & cleanup
        ├── lib/                          # api.js, geo.js (OSRM), socket.js, sound.js
        ├── components/                   # LiveMap, BystanderForm, CountdownOverlay,
        │   │                             # TriagePanel, Iso17840RescueSheet, VehicleTelemetryStrip,
        │   │                             # HospitalCapacityCard, FhirBundleModal, MapMarkers
        │   └── command-hub/              # CommandBar, LiveCorridorCard, TraumaReadinessTable, motion.js
        └── pages/                        # LandingPage, VictimPage, AmbulancePage, HospitalPage
```

---

## 11. Local Setup, Deployment & Smoke Tests

### Local Development
1. **Configure environment files:**
   ```powershell
   copy backend\.env.example backend\.env
   copy frontend\.env.example frontend\.env
   ```
   *(Update `MONGO_URI` in `backend/.env` for MongoDB Atlas; if offline/unreachable, the backend falls back automatically to its seeded in-memory store.)*
2. **Install dependencies & start both servers (`:5000` API + `:5173` Web):**
   ```powershell
   npm run install:all
   npm run dev
   ```
3. **Run the automated smoke test & KPI benchmark:**
   ```powershell
   npm run test:smoke
   ```
4. **Build frontend for production:**
   ```powershell
   npm run build
   ```

### Production Deployment (Vercel + Render)
- **Backend (Render):** Root directory `backend`, build `npm install`, start `npm start`, set `MONGO_URI`, `FRONTEND_URL=https://<your-app>.vercel.app`, health check `/api/health`.
- **Frontend (Vercel):** Root directory `frontend`, build `npm run build`, output `dist`, set `VITE_API_URL` and `VITE_SOCKET_URL` to your Render URL (`frontend/vercel.json` handles direct route refreshes).

---

## 12. Credits & Attributions

- **Maps & Geospatial Routing:** OpenStreetMap contributors, Leaflet (`react-leaflet`), OSRM (`routing.openstreetmap.de`), Nominatim, and Overpass API.
- **Road Safety Data & Policy Frameworks:** MoRTH Road Accidents in India statistics, CoERS (IIT Madras), NHAI 10-minute SLA, PM-RAHAT / e-DAR frameworks, and Motor Vehicles Act Sec. 134A.
- **Clinical & Interoperability Standards:** ACS 2021 National Guideline for Field Triage of Injured Patients, ABDM / NHA HL7 FHIR R4 Implementation Guide (`ndhm.in#6.5.0`), EN 1317 ASI, and ISO 17840 rescue sheets.
