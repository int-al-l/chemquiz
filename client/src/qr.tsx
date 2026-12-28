import {Modal} from '@gravity-ui/uikit';
import {useEffect, useState} from 'react';
import {tr} from './i18n.tsx';
import {useBackStep} from './trail.ts';

/** The maker of codes is loaded only when a code is shown. A tap opens it over the whole screen: a class sees it from the last row. `code` can be typed instead. */
export function Qr({text, label, code}: {text: string; label: string; code?: string}) {
  const [svg, setSvg] = useState(''), [big, setBig] = useState(false);
  useEffect(() => {
    let live = true;
    void import('qrcode-generator').then(({default: qrcode}) => { const q = qrcode(0, 'M'); q.addData(text); q.make(); if (live) setSvg(q.createSvgTag({cellSize: 4, margin: 0, scalable: true})); }, () => {});
    return () => { live = false; };
  }, [text]);
  useBackStep(big, () => setBig(false));
  // Escape closes the code and leaves the window under it.
  useEffect(() => {
    if (!big) return;
    const key = (e: KeyboardEvent) => { if (e.key === 'Escape') { e.preventDefault(); e.stopPropagation(); setBig(false); } };
    addEventListener('keydown', key, true);
    return () => removeEventListener('keydown', key, true);
  }, [big]);
  const full = tr('Show the QR code full screen', 'Показать QR-код на весь экран');
  return <><button type="button" className="qr-box" title={full} aria-label={`${label}. ${full}`} onClick={() => setBig(true)} dangerouslySetInnerHTML={{__html: svg}} />
    <Modal open={big} onOpenChange={setBig} className="zoom-modal" aria-label={label}><button type="button" className="qr-page" aria-label={tr('Close the QR code', 'Закрыть QR-код')} onClick={() => setBig(false)}>
      <span dangerouslySetInnerHTML={{__html: svg}} />{code && <b>{code}</b>}<small>{text.replace(/^https?:\/\//, '')}</small></button></Modal></>;
}
