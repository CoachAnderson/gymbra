import { useEffect, useState } from 'react';
import QRCode from 'qrcode';

/** Desenha o QR Code como SVG, sem depender da internet. */
export function QrCode({ valor, tamanho = 220, rotulo }: { valor: string; tamanho?: number; rotulo?: string }) {
  const [svg, setSvg] = useState('');
  useEffect(() => {
    let vivo = true;
    void QRCode.toString(valor, { type: 'svg', margin: 1, width: tamanho, errorCorrectionLevel: 'M' }).then((s) => {
      if (vivo) setSvg(s);
    });
    return () => {
      vivo = false;
    };
  }, [valor, tamanho]);
  if (!svg) return <div style={{ width: tamanho, height: tamanho }} className="animate-pulse rounded-xl bg-grafite-100" />;
  return (
    <div
      role="img"
      aria-label={rotulo ?? 'QR Code de acesso'}
      style={{ width: tamanho, height: tamanho }}
      className="rounded-xl bg-white p-2 [&>svg]:h-full [&>svg]:w-full"
      dangerouslySetInnerHTML={{ __html: svg }}
    />
  );
}
