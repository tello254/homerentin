// Share helper: prefer the native Web Share sheet (WhatsApp, Telegram, etc.)
// and fall back to copying the link when the browser cannot share.

export type ShareResult = 'shared' | 'copied' | 'cancelled' | 'unavailable';

export interface SharePayload {
  title: string;
  text?: string;
  url: string;
}

export function siteUrl(path: string): string {
  const origin =
    typeof window !== 'undefined' && window.location?.origin
      ? window.location.origin
      : 'https://homerentin.netlify.app';
  return `${origin}${path.startsWith('/') ? path : `/${path}`}`;
}

export async function copyToClipboard(text: string): Promise<boolean> {
  try {
    if (typeof navigator !== 'undefined' && navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // Clipboard API can be blocked; try the legacy selection fallback below.
  }

  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.top = '0';
    textarea.style.left = '0';
    textarea.style.opacity = '0';
    textarea.style.pointerEvents = 'none';
    document.body.appendChild(textarea);
    textarea.focus();
    textarea.select();
    const copied = document.execCommand('copy');
    textarea.remove();
    return copied;
  } catch {
    return false;
  }
}

export async function shareLink({ title, text, url }: SharePayload): Promise<ShareResult> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function') {
    try {
      const data: ShareData = { title, url };
      if (text) data.text = text;
      await navigator.share(data);
      return 'shared';
    } catch (error) {
      // Closing the native share sheet should not trigger a copy/toast.
      if (error instanceof DOMException && error.name === 'AbortError') {
        return 'cancelled';
      }
      // Other share errors (unsupported context, permissions) fall back to copy.
    }
  }

  return (await copyToClipboard(url)) ? 'copied' : 'unavailable';
}
