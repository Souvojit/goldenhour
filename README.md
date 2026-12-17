# GoldenHour — Emergency Care & Trauma Dispatch

Full-stack hackathon project built with React, Vite, Tailwind CSS, Leaflet, Node.js, Express, Socket.io, and MongoDB (`2dsphere` geospatial dispatch + automatic in-memory fallback).

## Architecture

- **`/backend`** — Express API, Socket.io real-time dispatch & GPS streaming, Mongoose models (`Ambulance`, `Hospital`, `Incident`), and Howrah/Kolkata seed data.
- **`/frontend`** — Responsive React + Vite + Tailwind CSS + Leaflet web app with 3 role-based routes:
  - `/victim` — Mobile-first Victim / Bystander SOS app (Medical ID, `DeviceMotionEvent` crash detection, 15s countdown overlay, live tracking)
  - `/ambulance` — Paramedic / Ambulance Driver console (dispatch alert, 1s simulated GPS routing, quick-tap triage tags, pickup/delivery status)
  - `/hospital` — Full-screen dark Hospital Trauma & Command Dashboard (live fleet & route map, flashing trauma alert panel, ICU bed & blood bank controls)

## Quick Start

1. Copy environment templates:
   ```bash
   cp backend/.env.example backend/.env
   cp frontend/.env.example frontend/.env
   ```
   *(Update `MONGO_URI` in `backend/.env` if using MongoDB Atlas or a custom MongoDB instance.)*

2. Install all dependencies:
   ```bash
   npm run install:all
   ```

3. Seed demo hospitals & ambulances (around Howrah / Kolkata):
   ```bash
   npm --prefix backend run seed
   ```

4. Run both backend (`:5000`) and frontend (`:5173`) concurrently:
   ```bash
   npm run dev
   ```

Open `http://localhost:5173` and launch `/victim`, `/ambulance`, and `/hospital` side-by-side in separate tabs.
