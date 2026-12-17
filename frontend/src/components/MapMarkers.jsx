import L from 'leaflet';

export function createHospitalIcon(icuBedsAvailable = 0) {
  const hasBeds = icuBedsAvailable > 0;
  const badgeColor = hasBeds ? '#0284c7' : '#64748b';
  return L.divIcon({
    className: 'gh-marker-wrapper',
    iconSize: [34, 34],
    iconAnchor: [17, 17],
    html: `
      <div style="
        width:34px;height:34px;border-radius:10px;
        background:${badgeColor};border:2px solid #e0f2fe;
        display:flex;align-items:center;justify-content:center;
        box-shadow:0 4px 12px rgba(2,132,199,0.45);color:white;font-weight:900;font-size:18px;
      ">
        +
      </div>
    `,
  });
}

export function createAmbulanceIcon(status = 'AVAILABLE', callSign = '') {
  const isEnRoute = status === 'EN_ROUTE';
  const bg = isEnRoute ? '#e11d48' : status === 'BUSY' ? '#d97706' : '#10b981';
  const border = isEnRoute ? '#fecdd3' : '#d1fae5';

  return L.divIcon({
    className: 'gh-marker-wrapper',
    iconSize: [36, 36],
    iconAnchor: [18, 18],
    html: `
      <div style="position:relative;width:36px;height:36px;display:flex;align-items:center;justify-content:center;">
        ${
          isEnRoute
            ? `<div class="gh-radar-ring" style="position:absolute;inset:0;border-radius:9999px;background:rgba(244,63,94,0.45);"></div>`
            : ''
        }
        <div title="${callSign}" style="
          position:relative;width:28px;height:28px;border-radius:9999px;
          background:${bg};border:2px solid ${border};
          display:flex;align-items:center;justify-content:center;
          color:white;font-size:12px;font-weight:800;
          box-shadow:0 3px 10px rgba(0,0,0,0.5);
        ">
          A
        </div>
      </div>
    `,
  });
}

export function createCrashIcon() {
  return L.divIcon({
    className: 'gh-marker-wrapper',
    iconSize: [40, 40],
    iconAnchor: [20, 20],
    html: `
      <div style="position:relative;width:40px;height:40px;display:flex;align-items:center;justify-content:center;">
        <div class="gh-radar-ring" style="position:absolute;inset:0;border-radius:9999px;background:rgba(239,68,68,0.55);"></div>
        <div style="
          position:relative;width:28px;height:28px;border-radius:9999px;
          background:#ef4444;border:3px solid #fef2f2;
          display:flex;align-items:center;justify-content:center;
          color:white;font-size:14px;font-weight:900;
          box-shadow:0 0 18px rgba(239,68,68,0.85);
        ">
          !
        </div>
      </div>
    `,
  });
}
