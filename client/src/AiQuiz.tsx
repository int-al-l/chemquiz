import {useEffect, useRef, useState} from 'react';
import {Button, Icon, Spin} from '@gravity-ui/uikit';
import {AI_MAX_QUESTIONS, AI_MAX_TOPIC, suggestedPhotos, type AiDraft, type AiPhotos, type AiQuizRequest} from '../../shared/ai.ts';
import {MAX_TEST_QUESTIONS, TEST_NAME, type TestQuestion} from '../../shared/test.ts';
import {ApiError} from './api.ts';
import {aiError, askAi, keepAiPhotos} from './ai-api.ts';
import {ElementCredits, isElementPhoto} from './help.tsx';
import {Check, ChevronLeft} from './icons.ts';
import {useI18n} from './i18n.tsx';
import {Main, Second, Segments, soft, useSession} from './ui.tsx';
import {ZoomPic} from './zoom.tsx';
import './ai-quiz.css';

type Level = AiQuizRequest['level'];
type Props = {initialTopic?: string; room?: number; onAccept: (quiz: AiDraft) => Promise<void>; creating?: boolean};

const external = (href: string, text: string) => /^https?:\/\//i.test(href)
  ? <a className="url" href={href} target="_blank" rel="noopener noreferrer">{text}</a> : text;

function ReviewNotes({q, credits}: {q: TestQuestion; credits: AiDraft['webPhotos']}) {
  const {t} = useI18n();
  const correct = q.answers.find(a => a.ok);
  const shots = [{image: q.image, description: correct?.text}, ...(q.photos ? q.answers : [])]
    .flatMap(({image, description}) => credits?.[image] ? [{image, description, ...credits[image]}] : []);
  // The saved explanation includes source links. In the draft they appear beside the author and license.
  const text = shots.length ? q.explanation.split('\n').filter(line => !shots.some(s => s.source === line.trim())).join('\n').trim() : q.explanation;
  return <>
    {text && (!shots.length || text !== (q.photos ? correct?.description : correct?.text)) && <p className="note">{soft(text)}</p>}
    {!!shots.length && <details className="ai-photo-sources">
      <summary>{t('Photo sources', 'Источники фото')}</summary>
      {shots.map(({image, description, provider, source, original, author, license, licenseUrl, query}) => {
        const search = `https://www.google.com/search?tbm=isch&safe=active&q=${encodeURIComponent(query)}`;
        return <div key={image}>
          <b>{soft(description || query)}</b>
          {provider !== 'openverse' && <span>{t('Found via', 'Поиск через')} {provider === 'google' ? 'Google' : t('Wikipedia', 'Википедию')}</span>}
          <span>{external(source, provider === 'openverse' ? 'Openverse' : 'Wikimedia Commons')}
            {original && <> · {external(original, t('Original', 'Оригинал'))}</>} · {author} · {external(licenseUrl, license)}</span>
          <Button href={search} target="_blank" rel="noopener noreferrer" view="outlined" size="l" title={query}
            aria-label={t(`Check “${query}” in Google Images`, `Сверить «${query}» в Google Картинках`)}>
            {t('Check in Google Images', 'Сверить в Google Картинках')}
          </Button>
        </div>;
      })}
    </details>}
  </>;
}

export function AiQuiz({initialTopic = '', room = MAX_TEST_QUESTIONS, onAccept, creating = false}: Props) {
  const {t, questions, errorText} = useI18n();
  const {online, user} = useSession();
  const limit = Math.min(room, AI_MAX_QUESTIONS);
  const [topic, setTopic] = useState(initialTopic), [level, setLevel] = useState<Level>('medium');
  const [picked, setPicked] = useState<AiPhotos>(), photos = picked ?? suggestedPhotos(topic);
  const [size, setSize] = useState(5), count = Math.min(size, limit);
  const [draft, setDraft] = useState<AiDraft>(), [review, setReview] = useState(false);
  const [excluded, setExcluded] = useState<string[]>([]), [error, setError] = useState('');
  const [busy, setBusy] = useState(false), [saving, setSaving] = useState(false);
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);

  const tooLong = topic.length > AI_MAX_TOPIC;
  const canGenerate = online && !!topic.trim() && !tooLong && count > 0;
  const generate = async () => {
    if (request.current || !canGenerate) return;
    const run = new AbortController();
    request.current = run;
    setError(''); setBusy(true);
    try {
      const result = await askAi<AiDraft>('/api/ai/quiz', {topic: topic.trim(), count, level, photos}, run.signal, user!.id);
      if (!run.signal.aborted) { setDraft(result); setExcluded([]); setReview(true); }
    } catch (e) { if (!run.signal.aborted) setError(aiError(e)); }
    finally { request.current = null; setBusy(false); }
  };
  if (busy) return <div className="ai-quiz ai-quiz-wait">
    <Spin size="l" />
    <b role="status">{photos === 'none' ? t(`Preparing ${questions(count)}…`, `Составляю ${questions(count)}…`)
      : t(`Finding photos for ${questions(count)}…`, `Подбираю фото для квиза (${questions(count)})…`)}</b>
    <Second onClick={() => request.current?.abort()}>{t('Cancel', 'Отменить')}</Second>
  </div>;

  const problem = error && <p className="error" role="alert">{error}</p>;
  if (!draft || !review) {
    const presets = limit <= 5 ? Array.from({length: limit}, (_, i) => i + 1) : [3, 5, limit];
    const howMany = t('Number of questions', 'Количество вопросов'), difficulty = t('Difficulty', 'Сложность'), pictures = t('Photos', 'Фото');
    return <div className="ai-quiz ai-quiz-setup">
      {problem}
      <label><span className="row"><b>{t('Topic or notes', 'Тема или конспект')}</b><small aria-hidden="true">{topic.length} / {AI_MAX_TOPIC}</small></span>
        <textarea className="field" rows={4} aria-invalid={tooLong} value={topic} onChange={(e) => { setError(''); setTopic(e.target.value); }}
          placeholder={t('For example, acids and bases for eighth graders', 'Например, кислоты и основания для 8 класса')} /></label>
      {tooLong && <p className="error" role="alert">{t(`Shorten your notes to ${AI_MAX_TOPIC} characters.`, `Сократите текст до ${AI_MAX_TOPIC} символов.`)}</p>}
      <section><b>{pictures}</b><Segments<AiPhotos> label={pictures} value={photos} onChange={(v) => { setError(''); setPicked(v); }}
        options={[['none', t('None', 'Без фото')], ['question', t('In questions', 'В вопросе')], ['answers', t('In answers', 'В ответах')]]} /></section>
      {limit > 0 && <section><div className="row"><b>{howMany}</b>{limit > 5 && <small>1–{limit}</small>}</div>
        <Segments label={howMany} value={count} options={presets.map((n) => [n, String(n)])} onChange={(v) => { setError(''); setSize(v); }} custom={limit > 5 ? {min: 1, max: limit} : undefined} /></section>}
      <section><b>{difficulty}</b><Segments<Level> label={difficulty} value={level} onChange={(v) => { setError(''); setLevel(v); }}
        options={[['easy', t('Easy', 'Легко')], ['medium', t('Medium', 'Средне')], ['hard', t('Hard', 'Сложно')]]} /></section>
      {limit < 1 ? <p className="error">{t('This quiz is full.', 'В квизе больше нет места.')}</p>
        : photos !== 'none' ? <p className="note">{t('OdanQuiz checks its collection first, then searches Wikipedia and Openverse by short subject names. Check the photos before saving.', 'Сначала ищем фото в коллекции OdanQuiz, затем по коротким названиям в Википедии и Openverse. Перед сохранением проверьте снимки.')}</p>
        : <p className="note">{t('Review the questions, answers and explanations before adding them to your quiz.', 'Перед добавлением вы сможете проверить вопросы, ответы и пояснения.')}</p>}
      <Main disabled={!canGenerate} onClick={generate}>{draft ? t('Generate again', 'Составить заново') : t('Generate questions', 'Составить вопросы')}</Main>
      {draft && <Second onClick={() => { setError(''); setReview(true); }}>{t('Back to draft', 'Вернуться к черновику')}</Second>}
    </div>;
  }

  const chosen = draft.questions.filter((q) => !excluded.includes(q.id));
  const hasWebPhotos = draft.webPhotos && Object.keys(draft.webPhotos).length > 0;
  const accept = async () => {
    if (request.current) return;
    const run = new AbortController();
    request.current = run;
    setSaving(true); setError('');
    try {
      const questions = hasWebPhotos ? await keepAiPhotos(chosen, run.signal, user!.id) : chosen;
      if (!run.signal.aborted) await onAccept({name: draft.name.trim(), questions});
    } catch (e) {
      if (!run.signal.aborted) setError(e instanceof ApiError && e.status === 410
        ? t('The photo previews have expired. Generate the questions again.', 'Срок хранения фото в черновике истёк. Составьте вопросы заново.')
        : errorText(e as Error));
    } finally { request.current = null; setSaving(false); }
  };
  return <div className="ai-quiz ai-quiz-review">
    <div className="ai-quiz-list">
      <button type="button" className="link" disabled={saving} onClick={() => { setError(''); setReview(false); }}>
        <Icon data={ChevronLeft} size={16} />{t('Change topic or regenerate', 'Изменить тему или составить заново')}</button>
      {creating ? <label><b>{t('Quiz name', 'Название квиза')}</b>
        <input className="field" maxLength={TEST_NAME} disabled={saving} value={draft.name} onChange={(e) => setDraft({...draft, name: e.target.value})} /></label>
        : <b className="t">{soft(draft.name)}</b>}
      <p className="note">{hasWebPhotos
        ? t('Some photos come from the web. Check each photo against its caption and the correct answer. Uncheck any questions to skip.', 'Часть фото найдена в интернете. Сверьте снимки с подписями и верными ответами. Снимите галочки с ненужных вопросов.')
        : t('AI can make mistakes. Check the answers and uncheck any questions you want to skip.', 'ИИ может ошибаться. Проверьте ответы и снимите галочки с ненужных вопросов.')}</p>
      {draft.questions.map((q, i) => <article key={q.id}>
        <label><input type="checkbox" checked={!excluded.includes(q.id)} disabled={saving}
          onChange={(e) => setExcluded(e.target.checked ? excluded.filter((id) => id !== q.id) : [...excluded, q.id])} />
          <b>{i + 1}. {soft(q.text)}</b></label>
        {q.image && <ZoomPic src={q.image} alt={q.answers.find((a) => a.ok)?.text} />}
        <ol className={q.photos ? 'ai-quiz-photos' : undefined}>{q.answers.map((a, j) => <li key={j} className={a.ok ? 'ok' : ''}>
          {q.photos && <ZoomPic src={a.image} alt={a.description} />}
          <span className="grow">{soft(q.photos ? a.description : a.text)}</span>
          {a.ok && <><span className="sr">{t('Correct answer', 'Верный ответ')}</span><Icon data={Check} size={18} /></>}
        </li>)}</ol>
        <ReviewNotes q={q} credits={draft.webPhotos} />
      </article>)}
      {draft.questions.some(q => isElementPhoto(q.image) || q.answers.some(a => isElementPhoto(a.image))) &&
        <p className="note"><ElementCredits /></p>}
    </div>
    <div className="ai-quiz-accept">
      {problem}
      {chosen.length > room && <p className="error" role="alert">{t(`Space left for ${questions(room)}.`, `Свободных мест в квизе — ${room}.`)}</p>}
      <Main onClick={accept} disabled={!online || saving || !chosen.length || chosen.length > room || (creating && !draft.name.trim())}>
        {saving ? t('Saving…', 'Сохраняю…') : creating ? `${t('Create quiz', 'Создать квиз')} · ${chosen.length}/${draft.questions.length}` : `${t('Add', 'Добавить')} ${questions(chosen.length)}`}
      </Main>
    </div>
  </div>;
}
