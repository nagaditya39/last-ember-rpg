import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

/** Renders a QR code for `url` as an image. The URL is also shown as text by the caller. */
export function QR({ url, size = 320 }: { url: string; size?: number }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let live = true;
    QRCode.toDataURL(url, { margin: 1, width: size * 2, errorCorrectionLevel: 'M', color: { dark: '#1a0b2e', light: '#ffffff' } })
      .then((d) => live && setSrc(d))
      .catch(() => live && setSrc(''));
    return () => {
      live = false;
    };
  }, [url, size]);
  return src ? <img className="qr" src={src} width={size} height={size} alt={`QR code that opens ${url}`} /> : <div className="qr" style={{ width: size, height: size }} />;
}

/** Where players should go. VITE_PUBLIC_URL wins, then the server's PUBLIC_URL, otherwise the page we are on. */
export function useJoinUrl(): string {
  const configured = (import.meta.env.VITE_PUBLIC_URL ?? '').trim().replace(/\/+$/, '');
  const [url, setUrl] = useState(configured ? `${configured}/` : `${location.origin}${location.pathname.replace(/(board|host)\/?$/, '')}`);
  useEffect(() => {
    // With a configured public URL, a relative /api/status would hit the static host (GitHub Pages), so skip it.
    if (configured) return;
    fetch('/api/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.publicUrl) setUrl(`${j.publicUrl}/`);
      })
      .catch(() => {});
  }, []);
  return url;
}
