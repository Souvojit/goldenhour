import { io } from 'socket.io-client';

function isLocalOrPrivateUrl(rawUrl) {
  if (!rawUrl) return true;
  try {
    const { hostname } = new URL(rawUrl);
    return (
      hostname === 'localhost' ||
      hostname === '127.0.0.1' ||
      hostname.startsWith('10.') ||
      hostname.startsWith('192.168.') ||
      /^172\.(1[6-9]|2\d|3[01])\./.test(hostname)
    );
  } catch {
    return true;
  }
}

const rawSocketUrl = (import.meta.env.VITE_SOCKET_URL || '').replace(/\/$/, '');
// In Vite dev, connect via same-origin `/socket.io` proxy so localhost and LAN phones both work.
const SOCKET_URL =
  import.meta.env.DEV && isLocalOrPrivateUrl(rawSocketUrl)
    ? undefined
    : rawSocketUrl || 'http://localhost:5000';

export const socket = io(SOCKET_URL, {
  autoConnect: true,
  transports: ['websocket', 'polling'],
  reconnection: true,
  reconnectionAttempts: Infinity,
  reconnectionDelay: 1000,
  reconnectionDelayMax: 5000,
  timeout: 10000,
});
