import {TEST_ICON} from '../../shared/test.ts';
import {useRef, useState} from 'react';
import {Icon} from '@gravity-ui/uikit';
import {Pencil} from './icons.ts';
import {uploadPhoto} from './api.ts';
import {currentLabels, tr} from './i18n.tsx';
import {DeckIcon, Panel, Second} from './ui.tsx';

export function CoverPicker({value, onChange}: {value: number | string; onChange: (icon: number | string) => void}) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const input = useRef<HTMLInputElement>(null);
  const title = tr('Choose a cover', 'Выбрать обложку');
  const labels = tr(
    'Flask,Letters,Bank,Molecule,Flag,Heart,Planet,Star,Round flask,Condenser,Funnel,Adapter,Drop,Gauge,Column,Stopper,Test tube,Cylinder,Flame,Shield,Spectrum,Safety,Warning,Benzene,DNA,Beaker,Leaf,Thermometer,Crystal,Folder,Graduation cap,Open book,Books,Pencil,Calculator,Scales,Magnet,Pie chart,Line chart,Puzzle,Globe,Compass,Map pin,Plane,Rocket,Sun,Moon,Cloud,Snowflake,Binoculars,CPU,Code,Keyboard,Bug,Camera,Palette,Music note,Headphones,Medal,Target',
    'Колба,Буквы,Банк,Молекула,Флаг,Сердце,Планета,Звезда,Круглодонная колба,Холодильник,Воронка,Переходник,Капля,Манометр,Колонка,Пробка,Пробирка,Цилиндр,Пламя,Щит,Спектр,Безопасность,Внимание,Бензол,ДНК,Химический стакан,Лист,Термометр,Кристалл,Папка,Выпускная шапочка,Открытая книга,Книги,Карандаш,Калькулятор,Весы,Магнит,Круговая диаграмма,График,Пазл,Глобус,Компас,Метка на карте,Самолёт,Ракета,Солнце,Луна,Облако,Снежинка,Бинокль,Процессор,Код,Клавиатура,Жук,Фотоаппарат,Палитра,Нота,Наушники,Медаль,Мишень'
  ).split(',');
  const choose = (icon: number | string) => { onChange(icon); setOpen(false); };
  const upload = async (file: File) => {
    setBusy(true);
    setError('');
    try { choose(await uploadPhoto(file, true)); }
    catch (e) { setError(currentLabels().errorText(e as Error)); }
    finally { setBusy(false); }
  };
  return <>
    <button className="cover-trigger" type="button" aria-label={title} title={title} onClick={() => { setError(''); setOpen(true); }}>
      <DeckIcon icon={value} size={48} /><span><Icon data={Pencil} size={13} /></span>
    </button>
    {open && <Panel open kind="cover-panel" title={title} onClose={() => { if (!busy) setOpen(false); }}>
      <div className="cover-grid">
        {labels.map((label, index) => {
          const i = index < TEST_ICON ? index : index + 1;
          return <button key={i} type="button" disabled={busy} aria-label={label} title={label} aria-pressed={i === value} onClick={() => choose(i)}>
            <DeckIcon icon={i} size={44} />
          </button>;
        })}
      </div>
      <input hidden ref={input} type="file" accept="image/*" onChange={(e) => {
        const file = e.target.files?.[0];
        e.target.value = '';
        if (file) void upload(file);
      }} />
      {error && <p role="alert" className="error">{error}</p>}
      <Second disabled={busy} onClick={() => input.current?.click()}>{busy ? tr('Uploading…', 'Загрузка…') : tr('Upload a picture', 'Загрузить свою картинку')}</Second>
    </Panel>}
  </>;
}
