// A deck or a quiz as a table: the same columns that the import reads, so the file can be changed in Excel and brought back.
import {strToU8, zipSync} from 'fflate';
import {MAX_ANSWERS, isRight} from '../../shared/test.ts';
import type {TestQuestion} from '../../shared/test.ts';
import type {HostReview} from '../../shared/history.ts';
import type {StudentProgress} from './api.ts';
import type {Card} from '../../shared/quiz.ts';

const link = (src?: string) => (src ? new URL(src, location.origin).href : '');
const words = (ru: boolean) => (en: string, other: string) => (ru ? other : en);
/** A photo has a column of its own: «Фото», «Фото 2»… */
export function deckRows(cards: Pick<Card, 'name' | 'description' | 'images'>[], ru: boolean, tr = words(ru)) {
  const places = Array.from({length: Math.max(1, ...cards.map((c) => c.images.length))}, (_, i) => i);
  return [[tr('Name', 'Название'), tr('Description', 'Описание'), ...places.map((i) => tr('Photo', 'Фото') + (i ? ` ${i + 1}` : ''))], ...cards.map((c) => [c.name, c.description, ...places.map((i) => link(c.images[i]))])];
}
export function quizRows(questions: TestQuestion[], ru: boolean, tr = words(ru)) {
  const n = Math.max(2, ...questions.map((q) => q.answers.length)), some = questions.some((q) => q.answers.some((a) => a.description)), timed = questions.some((q) => q.time);
  const numbers = Array.from({length: Math.min(n, MAX_ANSWERS)}, (_, i) => i);
  return [[tr('Question', 'Вопрос'), tr('Photo', 'Фото'), tr('Explanation', 'Пояснение'), ...(timed ? [tr('Seconds', 'Секунд')] : []), ...numbers.map((i) => tr(`Answer ${i + 1}`, `Вариант ${i + 1}`)), ...(some ? numbers.map((i) => tr(`About answer ${i + 1}`, `О варианте ${i + 1}`)) : [])],
    ...questions.map((q) => [q.text, link(q.image), q.explanation, ...(timed ? [q.time ? String(q.time) : ''] : []), ...numbers.map((i) => { const a = q.answers[i]; return a ? (a.ok ? '*' : '') + (q.photos ? link(a.image) : a.text) : ''; }), ...(some ? numbers.map((i) => q.answers[i]?.description ?? '') : [])])];
}
/** Who has answered what in a game: a row for a player, a column for a question. */
export function gameRows({questions, roster}: Pick<HostReview, 'questions' | 'roster'>, ru: boolean, tr = words(ru)): (string | number)[][] {
  const right = (p: HostReview['roster'][number], i: number) => isRight(questions[i].correct, p.choices[i]);
  return [[tr('Player', 'Игрок'), tr('Correct', 'Верно'), ...questions.map((q, i) => `${i + 1}. ${q.prompt.text ?? tr('What is shown in the photo?', 'Что изображено на фото?')}`)],
    ...roster.map((p) => [p.name, questions.filter((_, i) => right(p, i)).length, ...questions.map((q, i) => {
      const c = p.choices[i];
      return c == null ? '' : `${right(p, i) ? '✓' : '✗'} ${[c].flat().map((k) => q.options[k].text ?? q.options[k].card?.name ?? `${tr('Photo', 'Фото')} ${k + 1}`).join(', ')}`;
    })]),
    [tr('Answered correctly', 'Ответили верно'), '', ...questions.map((_, i) => roster.filter((p) => right(p, i)).length)]];
}
/** What the students of a class have done: cards learned in every deck, the best result and the number of attempts in every quiz. */
export const classRows = (list: StudentProgress[], ru: boolean, tr = words(ru)): (string | number)[][] => [
  [tr('Student', 'Ученик'), ...(list[0]?.decks ?? []).flatMap((d) => [tr(`${d.name}: learned of ${d.total}`, `${d.name}: выучено из ${d.total}`), tr(`${d.name}: learning`, `${d.name}: в работе`)]), ...(list[0]?.quizzes ?? []).flatMap((q) => [tr(`${q.name}: best result, %`, `${q.name}: лучший результат, %`), tr(`${q.name}: attempts`, `${q.name}: попыток`)])],
  ...list.map((s) => [s.name, ...s.decks.flatMap((d) => [d.learned, d.working]), ...s.quizzes.flatMap((q): (string | number)[] => (q.best ? [Math.round(100 * q.best.right / q.best.total), q.best.tries] : ['', '']))])];

const xml = (s: string) => s.replace(/[^\t\n\r\x20-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
const column = (i: number): string => (i > 25 ? column(Math.floor(i / 26) - 1) : '') + String.fromCharCode(65 + i % 26);
/** The smallest workbook that Excel, Numbers and Google Sheets open: one sheet, every word is text, so nothing turns into a formula or a date. */
export function workbook(rows: (string | number)[][]): Uint8Array<ArrayBuffer> {
  const head = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>', main = 'http://schemas.openxmlformats.org/spreadsheetml/2006/main', office = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships', parts = 'http://schemas.openxmlformats.org/package/2006';
  const cells = rows.map((r, y) => `<row r="${y + 1}">${r.map((v, x) => (typeof v === 'number' ? `<c r="${column(x)}${y + 1}" s="3"><v>${v}</v></c>` : v ? `<c r="${column(x)}${y + 1}" t="inlineStr" s="${y ? 1 : 2}"><is><t xml:space="preserve">${xml(v)}</t></is></c>` : '')).join('')}</row>`).join('');
  const widths = (rows[0] ?? []).map((_, x) => Math.min(60, Math.max(12, ...rows.map((r) => String(r[x] ?? '').length + 2))));
  const files = {
    '[Content_Types].xml': `${head}<Types xmlns="${parts}/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/><Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/><Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/></Types>`,
    '_rels/.rels': `${head}<Relationships xmlns="${parts}/relationships"><Relationship Id="rId1" Type="${office}/officeDocument" Target="xl/workbook.xml"/></Relationships>`,
    'xl/workbook.xml': `${head}<workbook xmlns="${main}" xmlns:r="${office}"><sheets><sheet name="OdanQuiz" sheetId="1" r:id="rId1"/></sheets></workbook>`,
    'xl/_rels/workbook.xml.rels': `${head}<Relationships xmlns="${parts}/relationships"><Relationship Id="rId1" Type="${office}/worksheet" Target="worksheets/sheet1.xml"/><Relationship Id="rId2" Type="${office}/styles" Target="styles.xml"/></Relationships>`,
    'xl/styles.xml': `${head}<styleSheet xmlns="${main}"><fonts count="2"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font></fonts><fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills><borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs><cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/><xf numFmtId="49" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyAlignment="1"><alignment vertical="top" wrapText="1"/></xf><xf numFmtId="49" fontId="1" fillId="0" borderId="0" xfId="0" applyNumberFormat="1" applyFont="1"/><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0" applyAlignment="1"><alignment vertical="top"/></xf></cellXfs></styleSheet>`,
    'xl/worksheets/sheet1.xml': `${head}<worksheet xmlns="${main}"><sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews><cols>${widths.map((w, i) => `<col min="${i + 1}" max="${i + 1}" width="${w}" customWidth="1"/>`).join('')}</cols><sheetData>${cells}</sheetData></worksheet>`,
  };
  return zipSync(Object.fromEntries(Object.entries(files).map(([k, v]) => [k, strToU8(v)])));
}

export function download(name: string, rows: (string | number)[][]) {
  const a = document.createElement('a'), url = URL.createObjectURL(new Blob([workbook(rows)], {type: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'}));
  a.href = url; a.download = `${name.replace(/[\\/:*?"<>|\u0000-\u001f]+/g, ' ').trim().slice(0, 80) || 'OdanQuiz'}.xlsx`;
  a.click();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
