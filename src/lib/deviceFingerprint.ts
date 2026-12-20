// Best-effort device fingerprint used to keep one HomeRentin identity per
// device. The browser signals are hashed locally; only the hash is sent to
// Supabase. The result is cached so minor browser updates do not immediately
// change the fingerprint.
const CACHE_KEY = 'homerentin-device-fingerprint-v1';

type ExtendedNavigator = Navigator & {
  deviceMemory?: number;
  userAgentData?: {
    platform?: string;
    mobile?: boolean;
  };
};

const fallbackHash = (input: string): string => {
  let h1 = 0x811c9dc5;
  let h2 = 0x01000193;
  for (let i = 0; i < input.length; i++) {
    const code = input.charCodeAt(i);
    h1 ^= code;
    h1 = Math.imul(h1, 0x01000193);
    h2 = Math.imul(h2 ^ code, 0x85ebca6b);
  }
  const part = (n: number) => (n >>> 0).toString(16).padStart(8, '0');
  return `${part(h1)}${part(h2)}${part(h1 ^ h2)}${part(h1 + h2)}`;
};

const sha256 = async (input: string): Promise<string> => {
  try {
    if (globalThis.crypto?.subtle && typeof TextEncoder !== 'undefined') {
      const buffer = await globalThis.crypto.subtle.digest(
        'SHA-256',
        new TextEncoder().encode(input)
      );
      return Array.from(new Uint8Array(buffer))
        .map((byte) => byte.toString(16).padStart(2, '0'))
        .join('');
    }
  } catch {
    // Fall through to the deterministic JS hash.
  }
  return fallbackHash(input);
};

const canvasSignature = (): string => {
  try {
    const canvas = document.createElement('canvas');
    canvas.width = 220;
    canvas.height = 40;
    const ctx = canvas.getContext('2d');
    if (!ctx) return 'no-canvas';
    ctx.textBaseline = 'top';
    ctx.font = '14px Arial';
    ctx.fillStyle = '#f60';
    ctx.fillRect(0, 0, 100, 20);
    ctx.fillStyle = '#069';
    ctx.fillText('HomeRentin-device', 2, 2);
    ctx.fillStyle = 'rgba(102, 204, 0, 0.7)';
    ctx.fillText('HomeRentin-device', 4, 17);
    return canvas.toDataURL();
  } catch {
    return 'canvas-error';
  }
};

const webglSignature = (): string => {
  try {
    const canvas = document.createElement('canvas');
    const gl = (canvas.getContext('webgl') ||
      canvas.getContext('experimental-webgl')) as WebGLRenderingContext | null;
    if (!gl) return 'no-webgl';
    const debugInfo = gl.getExtension('WEBGL_debug_renderer_info');
    if (debugInfo) {
      return `${gl.getParameter(debugInfo.UNMASKED_VENDOR_WEBGL)}|${gl.getParameter(
        debugInfo.UNMASKED_RENDERER_WEBGL
      )}`;
    }
    return `${gl.getParameter(gl.VENDOR)}|${gl.getParameter(gl.RENDERER)}`;
  } catch {
    return 'webgl-error';
  }
};

export async function getDeviceFingerprint(): Promise<string> {
  try {
    const cached = localStorage.getItem(CACHE_KEY);
    if (cached && /^[a-f0-9]{32,64}$/.test(cached)) return cached;
  } catch {
    // Storage can be blocked in private browsing.
  }

  const nav = navigator as ExtendedNavigator;
  const screenInfo =
    typeof window !== 'undefined' && typeof screen !== 'undefined'
      ? [
          screen.width,
          screen.height,
          screen.availWidth,
          screen.availHeight,
          screen.colorDepth,
          Math.round((window.devicePixelRatio || 1) * 100),
        ]
      : [];

  const stableUserAgent = (nav.userAgent || '').replace(/\d+(\.\d+)*/g, 'x');
  const timezone =
    typeof Intl !== 'undefined'
      ? Intl.DateTimeFormat().resolvedOptions().timeZone || ''
      : '';

  const signals = [
    'homerentin-device-v1',
    stableUserAgent,
    nav.platform || '',
    nav.language || '',
    (nav.languages || []).join(','),
    timezone,
    nav.userAgentData?.platform || '',
    String(nav.userAgentData?.mobile ?? ''),
    ...screenInfo,
    nav.hardwareConcurrency || 0,
    nav.deviceMemory || 0,
    nav.maxTouchPoints || 0,
    canvasSignature(),
    webglSignature(),
  ].join('||');

  const hash = await sha256(signals);
  try {
    localStorage.setItem(CACHE_KEY, hash);
  } catch {
    // Ignore storage failures; the hash still works for this session.
  }
  return hash;
}
