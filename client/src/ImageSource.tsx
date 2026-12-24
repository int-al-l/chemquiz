import {useEffect, useRef, useState} from 'react';
import {Icon, Modal} from '@gravity-ui/uikit';
import type {Ketcher} from 'ketcher-core';
import {api} from './api.ts';
import {tr} from './i18n.tsx';
import {PicturePlus} from './icons.ts';
import {Main, Panel} from './ui.tsx';
import './image-source.css';

interface Props {
  image?: string;
  onClose: () => void;
  onUpload: () => void;
  onDraw: (image: string) => void;
}

export function ImageSource({image, onClose, onUpload, onDraw}: Props) {
  const [drawing, setDrawing] = useState(false);
  const [ket, setKet] = useState<string | null>(null);
  const [failed, setFailed] = useState(false);
  const lookup = image?.startsWith('/uploads/') && image.endsWith('.png');
  const [loading, setLoading] = useState(!!lookup);
  useEffect(() => {
    if (!lookup || !image) return;
    void api<{ket: string | null}>('/api/drawings/' + image.split('/').pop())
      .then(result => setKet(result.ket), () => setFailed(true)).finally(() => setLoading(false));
  }, [image, lookup]);

  if (drawing) return <Drawing ket={ket} onClose={onClose} onDraw={onDraw} />;
  return <Panel open kind="image-source" title={image ? tr('Change image', 'Заменить изображение') : tr('Add image', 'Добавить изображение')} onClose={onClose}>
    <button type="button" className="line" onClick={() => { onUpload(); onClose(); }}>
      <Icon data={PicturePlus} size={22} />{tr('Upload from device', 'Загрузить с устройства')}
    </button>
    <button type="button" className="line" disabled={loading || failed} onClick={() => setDrawing(true)}>
      <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M12 2 21 7V17L12 22 3 17V7Z"/><circle cx="12" cy="12" r="5"/></svg>
      {ket ? tr('Edit structure', 'Изменить структуру') : tr('Draw structure', 'Нарисовать структуру')}<small>Ketcher</small>
    </button>
    {failed && <p className="error">{tr('Could not load the drawing. Reopen this menu to retry.', 'Не удалось загрузить рисунок. Откройте меню ещё раз.')}</p>}
  </Panel>;
}

function Drawing({ket, onClose, onDraw}: Pick<Props, 'onClose' | 'onDraw'> & {ket: string | null}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const [editor, setEditor] = useState<Ketcher>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const init = async () => {
    try {
      const k = await frame.current?.contentWindow?.sketchReady;
      if (!k) throw new Error();
      if (ket) await k.setMolecule(ket);
      setEditor(k);
    } catch { setError(tr('Could not open the editor.', 'Не удалось открыть редактор.')); }
  };
  const save = async () => {
    if (!editor || busy) return;
    setBusy(true); setError('');
    try {
      const source = await editor.getKet();
      if (!JSON.parse(source).root.nodes.length) return setError(tr('Draw a structure first.', 'Сначала нарисуйте структуру.'));
      const options = {
        outputFormat: 'png' as const, backgroundColor: '255,255,255', 'render-bond-length': 120,
      };
      const png = await editor.indigo.generateImageAsBase64(source, options);
      const result = await api<{image: string}>('/api/drawings', 'POST', {ket: source, png});
      onDraw(result.image);
      onClose();
    } catch { setError(tr('Could not save this image. Try again.', 'Не удалось сохранить изображение. Попробуйте ещё раз.')); }
    finally { setBusy(false); }
  };
  return <Modal open disableOutsideClick className="sketch-modal" contentClassName="sketch" aria-label="Ketcher" onOpenChange={open => { if (!open && !busy) onClose(); }}>
    <iframe title="Ketcher" src="/sketch.html" ref={frame} onLoad={() => void init()} />
    {!editor && !error && <div role="status">{tr('Loading Ketcher…', 'Загружаем Ketcher…')}</div>}
    {error && <p role="alert" className="error">{error}</p>}
    <div className="row"><button type="button" className="link" disabled={busy} onClick={onClose}>{tr('Cancel', 'Отмена')}</button>
      <Main disabled={!editor || busy} onClick={() => void save()}>{busy ? tr('Saving…', 'Сохранение…') : ket ? tr('Apply', 'Применить') : tr('Insert', 'Вставить')}</Main></div>
  </Modal>;
}
