import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

/** Renders a QR code for `url` as an image. The URL is also shown as text by the caller. */
export function QR({ url, size = 320 }: { url: string; size?: number }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let live = true;
    QRCode.toDataURL(url, { margin: 1, width: size * 2, errorCorrectionLevel: 'M', color: { dark: '#1b1209', light: '#ffffff' } })
      .then((d) => live && setSrc(d))
      .catch(() => live && setSrc(''));
    return () => {
      live = false;
    };
  }, [url, size]);
  return src ? <img className="qr" src={src} width={size} height={size} alt={`QR code that opens ${url}`} /> : <div className="qr" style={{ width: size, height: size }} />;
}

/** Where players should go. A configured PUBLIC_URL wins, otherwise the page we are on. */
export function useJoinUrl(): string {
  const configuredUrl = import.meta.env.VITE_PUBLIC_URL?.replace(/\/+$/, '');
  const [url, setUrl] = useState(configuredUrl ? `${configuredUrl}/` : `${location.origin}${location.pathname.replace(/(board|host)\/?$/, '')}`);
  useEffect(() => {
    if (configuredUrl) return;
    fetch('/api/status')
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.publicUrl) setUrl(`${j.publicUrl}/`);
      })
      .catch(() => {});
  }, [configuredUrl]);
  return url;
}
