// The name of a card from the name of its photo: «03_бюретка.jpg» is «Бюретка». Names given by cameras, phones and chats say nothing and are left out.
import {withSmall} from './formulas.ts';

const CAMERA = /^(?:(?:img|dscn?f?|dcim|pict?|pxl|mvi|vid|gopr|images?|photo|picture|scan|screen|shot|screenshot|whatsapp|telegram|signal|viber|received|download|untitled|unnamed|capture|clipboard|file|frame|edited|at|am|pm|изображение|фото|фотография|картинка|снимок|экрана|скриншот|рисунок|скан|без|названия|безымянный|файл|вставленное|новый|новое|в)(?: |$))+$/iu;
export function photoName(file: string) {
  const name = file.replace(/\.[a-z0-9]{2,5}$/i, '').normalize('NFC').replace(/[_+]+|%20/g, ' ').replace(/\s+/g, ' ').trim()
    // A number in front puts files in order, one at the end tells copies apart.
    .replace(/^\d{1,3}[\s.)\-–—]+(?=\p{L})/u, '').replace(/\s*(?:\(\d+\)|[-–— ]+\d{1,2}|(?:[-–— ]+)?(?:copy|копия)(?: \d+)?)$/iu, '').trim();
  const small = withSmall(name);
  if (small === name) {
    const letters = name.match(/\p{L}/gu)?.length ?? 0;
    // A long run of digits, a date or a code is not a name either.
    if (letters < 2 || CAMERA.test(name.replace(/[^\p{L}]+/gu, ' ').trim()) || /\d{5,}|\d{4}[-.]\d{2}|^[0-9a-f-]{8,}$/i.test(name) || (!/\s/.test(name) && /\d.*\p{L}.*\d/u.test(name))) return '';
  }
  // English file names join words with hyphens: round-bottom-flask.
  const words = /^[a-z]+(?:-[a-z]+)+$/.test(name) ? name.replace(/-/g, ' ') : small;
  return (words[0]!.toUpperCase() + words.slice(1)).slice(0, 200);
}
