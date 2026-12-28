import {expect, it} from 'vitest';
import {photoName} from '../client/src/photo-name.ts';

it.each([['Бюретка.jpg', 'Бюретка'], ['03_бюретка.JPG', 'Бюретка'], ['1. Колба Эрленмейера.png', 'Колба Эрленмейера'], ['Колба (2).png', 'Колба'], ['Колба-1.webp', 'Колба'], ['Pipette — 2.jpg', 'Pipette'], ['колба копия.jpg', 'Колба'],
  ['round-bottom-flask-1.webp', 'Round bottom flask'], ['Делительная_воронка.jpeg', 'Делительная воронка'], ['Насос Камовского.jpg', 'Насос Камовского'], ['Дина-Старка насадка.jpg', 'Дина-Старка насадка'], ['H2SO4.png', 'H₂SO₄'],
  ['Imaginary.jpg', 'Imaginary'], ['фотометр.jpg', 'Фотометр'], ['Фото бюретки.jpg', 'Фото бюретки'], ['Screen of a phone.png', 'Screen of a phone']])('%s names a card %s', (file, name) => expect(photoName(file)).toBe(name));
it.each(['IMG_2034.jpg', 'IMG_20261228_101112.jpg', 'photo_2026-12-28_10-11-12.jpg', 'Снимок экрана 2026-12-28 в 10.11.12.png', 'Screenshot 2026-12-28 at 10.11.12.png', 'WhatsApp Image 2026-12-28 at 10.11.12.jpeg', 'PXL_20261228_101112.jpg', 'DSC00012.JPG', 'DSCF0012.JPG',
  'image.png', 'image (3).png', 'изображение_viber_2026.jpg', 'Без названия.png', '550e8400-e29b-41d4-a716-446655440000.jpg', 'a8f3bc91.jpg', '12345.jpg', '1.jpg', 'Рисунок1.png', 'Picture1.png', 'x7f9k2.png'])('%s says nothing', (file) => expect(photoName(file)).toBe(''));
