# GoldenHour — Crashworthiness-Driven Trauma Dispatch & Pre-Arrival Readiness

**GoldenHour** bridges the critical post-crash survival window across **India's road trauma network**—connecting crash victims & Good Samaritan bystanders, ambulance paramedics, and trauma command hospitals in real time.

## The Indian Road-Safety Context (December 2026)

- **High Crash Lethality:** Per MoRTH 2025 road-accident data, India recorded **1,84,769 fatalities** at **36.7 deaths per 100 accidents**, with **71.5% of fatalities occurring in rural corridors** where emergency detection and ambulance dispatch lag fatally.
- **Highway Dead Zones:** **424 NHAI highway cellular dead zones** break data-only SOS apps right when high-speed collisions occur.
- **Policy Alignment:** Built around the **NHAI 10-minute scene arrival SLA**, **MoHFW Level I–III Trauma Center capability routing**, **Motor Vehicles Act Sec. 134A (Rah-Veer / Good Samaritan Shield)**, **PM-RAHAT Cashless Pre-Authorization (₹1.5 Lakh / 7 Days)**, **e-DAR / CCTNS** crash proof, and **ABDM HL7 FHIR R4 (`ndhm.in#6.5.0`)** hospital handover.

---

## Implemented Features

1. **3-Gate False-Alarm Rejection Proof (`/victim`)**
   - Multi-gate physics verification panel (**Simulate Pothole / Phone Drop**) demonstrating how naive `2.5g` triggers fail while GoldenHour filters a `31.0 g` / `8 ms` / `2.4 km/h` ($\Delta v$) / `0.31` (EN 1317 Class A) phone drop or pothole with **no false SOS**.
   - **Vehicle Profile & Occupant Protection:** `ICE Car`, `EV Car`, `2-Wheeler` selector + `Seatbelt / Helmet Fastened` toggle.
2. **Crashworthiness Biomechanics Payload**
   - Computes & transmits $\Delta v$, EN 1317 Acceleration Severity Index (`asi` + `asiGrade`), Principal Direction of Force (`pdof`), `rolloverDetected`, `restraintUsed`, `propulsionType`, `evThermalAlert`, and URGENCY severe-injury probability `pMais3Plus` (`P(MAIS 3+)`).
3. **Capability-Aware MoHFW Trauma Routing + Zero-Bed Load Balancing**
   - Enriched `Hospital` schema with `traumaLevel` (`1`–`3`), `hasCT`, `hasNeuro`, and `pmRahatEmpaneled`.
   - High-acuity crashes (`CRITICAL`, `pMais3Plus >= 20`, or `Head Trauma`) **bypass closer Level III stabilization clinics** and route directly to the nearest **Level I / II** hospital with ICU beds (`routingReason` displayed on Paramedic & Hospital screens).
   - If a hospital's ICU beds drop to `0`, active incidents automatically reassign to the next nearest ICU-ready trauma center (`hospital_reassigned` Socket.io event), with a graceful Level I diversion fallback if all hospitals reach `0` ICU beds.
4. **Deterministic ACS 2021 Field Triage & ISO 17840 Rescue Sheet (`/ambulance`)**
   - **Non-LLM Deterministic ACS 2021 Field Triage Engine:** RED Criteria toggles (`Motor GCS < 6`, `SpO2 < 90%`, `RR < 10 or > 29`, `SBP < 90 mmHg`, `Major Hemorrhage`) elevate priority to **RED TRAUMA** and surface the **MoHFW Trauma Action Checklist** (IV TXA 1g within 3h, Pelvic Binder, TBI steroid avoidance, Tourniquet logging).
   - **Collapsible ISO 17840 Vehicle Rescue Sheet** for `EV` and `CNG` vehicles (HV cut-off loop warnings, thermal-runaway perimeter, undeployed airbag zones).
   - **OSRM Road-Snapped GPS Simulation** (`routing.openstreetmap.de`) with automatic straight-line fallback when offline.
5. **Rah-Veer Good Samaritan Mode & Offline Rural SMS Fallback (`/victim`)**
   - Instant Bystander SOS bypasses the 15-second countdown with scene tags, witness notes, and the **Motor Vehicles Act Sec. 134A** legal shield + critical first-aid reminders.
   - Detects offline state, queues SOS payloads locally in `localStorage` for auto-retry, and provides a pre-filled **`sms:112`** fallback with GPS coordinates and blood group.
   - Auto-detects running location on startup (OpenStreetMap Nominatim/Overpass + browser GPS refinement).
6. **ABDM HL7 FHIR R4 Handover, PM-RAHAT & NHAI SLA Timer (`/hospital`)**
   - Live dual countdown for **NHAI 10-minute scene SLA** and **60-minute Golden Hour window**.
   - **PM-RAHAT Cashless Pre-Auth (₹1.5 Lakh / 7 Days)** + `e-DAR / CCTNS Packet Ready` verification toggle.
   - **ABDM HL7 FHIR R4 Bundle (`ndhm.in#6.5.0`)** JSON modal (`Patient`, `Encounter`, `Observation` with LOINC/SNOMED codes) with one-click copy.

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
  H["Hospital Command (/hospital)"] -->|"ICU Beds / PM-RAHAT Pre-Auth / FHIR R4"| API
  API <-->|"Capability Routing + 2dsphere $near"| DB[("MongoDB Atlas / In-Memory Store")]
  API <-->|"Local Hospital Sync"| OSM["OpenStreetMap Nominatim / Overpass"]
  API -->|"Real-Time Socket Events"| V
  API -->|"Real-Time Socket Events"| A
  API -->|"Real-Time Socket Events"| H
```

---

## Phase-2 Hardware Roadmap (Edge Crash Node)

- **Compute & Sensing:** **ESP32-S3** MCU paired with **ST LSM6DSV320X** dual-range IMU (`±16g` precision + `±320g` high-g crash core) running the 3-gate physics filter locally on-device.
- **Cellular + Satellite-Grade Positioning:** **Quectel EC200U-CN** LTE Cat-1 + fallback SMS modem paired with **Quectel L89HA** multi-constellation **NavIC + GPS** GNSS receiver.
- **Highway Dead-Zone Mesh:** **WPC-compliant 865–868 MHz LoRa** beacon relay across **424 NHAI dead zones** to hop SOS telemetry to the nearest roadside gateway or passing connected vehicle.
- **Privacy by Design (DPDP Act 2023):** Continuous accelerometer waveforms stay strictly on-device (edge-only circular buffer); zero raw driving data leaves the vehicle unless a verified crash impact passes all 3 physics gates.

---

## Local & Mobile Hotspot Setup

### 1. Configure Environment
```powershell
copy backend\.env.example backend\.env
copy frontend\.env.example frontend\.env
```
*(Update `MONGO_URI` in `backend/.env` if using MongoDB Atlas; if offline/unreachable, the backend falls back automatically to its seeded in-memory store.)*

### 2. Install & Run
```powershell
npm run install:all
npm run dev
```
Open all 3 screens side-by-side:
- **Landing & Role Switcher:** `http://localhost:5173/`
- **Victim / Bystander:** `http://localhost:5173/victim`
- **Paramedic:** `http://localhost:5173/ambulance`
- **Hospital Command:** `http://localhost:5173/hospital`

### Mobile Hotspot / LAN Testing
1. Find your PC's LAN IP (e.g. `192.168.0.104`).
2. Set `VITE_API_URL=http://192.168.0.104:5000` and `VITE_SOCKET_URL=http://192.168.0.104:5000` in `frontend/.env`.
3. Restart `npm run dev` and open `http://192.168.0.104:5173/victim` on your phone.

### Smoke Test Suite
```powershell
npm run test:smoke
```
*(Tests `POST /api/demo/reset`, EV Level I bypass routing, zero-bed hospital reassignment, ACS 2021 triage + PM-RAHAT pre-auth, `PICKED_UP -> DELIVERED`, `400` validation guards, and final reset.)*

---

## Demo Video
- **Hackathon Walkthrough Video:** _[Add final demo video link here before Dec 20 submission]_
