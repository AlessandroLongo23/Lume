import QRCode from 'qrcode';

/**
 * A QR code as one SVG path, 1 unit per module: render it in a viewBox of
 * `0 0 size size` with crispEdges. Keep it dark on a light tile in both
 * themes so every camera reads it.
 */
export function qrPath(text: string): { d: string; size: number } {
  const { modules } = QRCode.create(text, { errorCorrectionLevel: 'M' });
  const n = modules.size;
  let d = '';
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (modules.get(y, x)) d += `M${x} ${y}h1v1h-1z`;
    }
  }
  return { d, size: n };
}
