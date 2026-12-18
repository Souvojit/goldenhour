const API_BASE = (import.meta.env.VITE_API_URL || 'http://localhost:5000').replace(/\/$/, '');

async function request(path, options = {}) {
  const response = await fetch(`${API_BASE}${path}`, {
    headers: {
      'Content-Type': 'application/json',
      ...(options.headers || {}),
    },
    ...options,
  });

  const data = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(data.error || `Request failed (${response.status})`);
  }
  return data;
}

export const api = {
  getState: () => request('/api/state'),
  seedDemo: () => request('/api/seed'),
  resetDemo: () =>
    request('/api/demo/reset', {
      method: 'POST',
    }),
  triggerSos: (payload) =>
    request('/api/sos/trigger', {
      method: 'POST',
      body: JSON.stringify(payload),
    }),
  updateHospitalBeds: (id, payload) =>
    request(`/api/hospitals/${id}/beds`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  updateIncidentTriage: (id, payload) =>
    request(`/api/incidents/${id}/triage`, {
      method: 'PATCH',
      body: JSON.stringify(payload),
    }),
  updateIncidentStatus: (id, status) =>
    request(`/api/incidents/${id}/status`, {
      method: 'PATCH',
      body: JSON.stringify({ status }),
    }),
};
