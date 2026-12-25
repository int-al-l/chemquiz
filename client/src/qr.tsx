import {useEffect, useState} from 'react';

/** The maker of codes is loaded only when a code is shown. */
export function Qr({text, label}: {text: string; label: string}) {
  const [svg, setSvg] = useState('');
  useEffect(() => {
    let live = true;
    void import('qrcode-generator').then(({default: qrcode}) => { const q = qrcode(0, 'M'); q.addData(text); q.make(); if (live) setSvg(q.createSvgTag({cellSize: 4, margin: 0, scalable: true})); }, () => {});
    return () => { live = false; };
  }, [text]);
  return <div className="qr-box" role="img" aria-label={label} dangerouslySetInnerHTML={{__html: svg}} />;
}
