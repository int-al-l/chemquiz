import {useEffect, useLayoutEffect, useRef, useState, type ReactNode} from 'react';
import {useLocation, useNavigate} from 'react-router-dom';
import {Icon, Modal, Spin} from '@gravity-ui/uikit';
import {ArrowUp, Bulb, CircleStop, GraduationCap, Sparkles} from '@gravity-ui/icons';
import {AI_MAX_MESSAGE, AI_MAX_MESSAGES, type AiDraft, type AiMessage} from '../../shared/ai.ts';
import {api} from './api.ts';
import {aiError, askAi} from './ai-api.ts';
import {AiQuiz} from './AiQuiz.tsx';
import {Bin, ChevronLeft, ChevronRight, Sheet, Xmark} from './icons.ts';
import {useI18n} from './i18n.tsx';
import {useBackStep} from './trail.ts';
import {AiContext, IconButton, useHush, useSession} from './ui.tsx';
import './ai.css';

// Only chat docks. Quiz drafts keep their own review window until the author confirms.
export function AiSheet({title, model, close, back, actions, protectDraft, dock, children}: {
  title: string; model: string; close: () => void; back?: () => void; actions?: ReactNode; protectDraft?: boolean; dock?: boolean; children: ReactNode;
}) {
  const {t} = useI18n();
  useHush(true);
  useBackStep(!dock, back ?? close);
  const aside = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (!dock) return;
    const from = document.activeElement;
    aside.current?.querySelector('textarea')?.focus({preventScroll: true});
    return () => { if (from instanceof HTMLElement && from.isConnected) from.focus({preventScroll: true}); };
  }, [dock]);
  useEffect(() => {
    if (!dock) return;
    const escape = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !e.defaultPrevented && !document.querySelector('[aria-modal=true], .veil, .guide-layer')) close();
    };
    addEventListener('keydown', escape);
    return () => removeEventListener('keydown', escape);
  }, [dock, close]);
  const label = model === 'deepseek-v4.1-flash' ? 'DeepSeek V4.1 Flash' : model;
  const content = <>
    <div className="ai-head">
      {back ? <IconButton icon={ChevronLeft} label={t('Back to chat', 'Вернуться в чат')} onClick={back} /> :
        <span className="ai-mark"><Icon data={Sparkles} size={22} /></span>}
      <div className="grow"><h2>{title}</h2><small>{label}</small></div>
      {actions}<IconButton icon={Xmark} label={t('Close', 'Закрыть')} onClick={close} />
    </div>
    {children}
  </>;
  if (dock) return <aside ref={aside} className="ai-sheet ai-dock" aria-label={title}>{content}</aside>;
  return <Modal open disableOutsideClick={protectDraft} className="ai-modal" contentClassName="ai-sheet" aria-label={title}
    onOpenChange={(open) => { if (!open) close(); }}>{content}</Modal>;
}

// Conversation lives in memory for this signed-in account. Only the last five exchanges go back to the model.
export function AiProvider({model, children}: {model?: string; children: ReactNode}) {
  const {t} = useI18n(), go = useNavigate();
  const {user} = useSession();
  const {pathname} = useLocation();
  const tab = !/^\/(?:host|join|new|quizzes\/new|study|play)(?:\/|$)|\/edit$/.test(pathname);
  const [wide, setWide] = useState(() => matchMedia('(min-width: 1200px)').matches);
  useEffect(() => {
    const screen = matchMedia('(min-width: 1200px)'), resize = () => setWide(screen.matches);
    screen.addEventListener('change', resize);
    return () => screen.removeEventListener('change', resize);
  }, []);
  const title = t('AI assistant', 'ИИ-ассистент');
  const [page, setPage] = useState<'' | 'chat' | 'quiz' | 'from-chat'>('');
  const [messages, setMessages] = useState<AiMessage[]>([]), [input, setInput] = useState('');
  const [topic, setTopic] = useState('');
  const close = () => setPage('');
  useEffect(() => { close(); setInput(''); setMessages([]); setTopic(''); }, [user?.id]);
  useEffect(() => { if (!tab) close(); }, [tab]);
  const create = async (draft: AiDraft) => {
    const {id} = await api<{id: string}>('/api/tests', 'POST', draft, {expectedUser: user!.id});
    close(); go(`/q/${id}/edit`);
  };
  return <AiContext.Provider value={model ? {model, show: (mode, prompt) => {
    if (mode === 'quiz') setTopic('');
    if (prompt) setInput(prompt);
    setPage(mode);
  }} : null}>
    {model && tab && <button type="button" className="ai-launch" hidden={!!page} aria-haspopup={wide ? undefined : 'dialog'}
      aria-label={title} title={title} onClick={() => setPage('chat')}>
      <Icon data={Sparkles} size={19} /><span>{title}</span><b>{t('AI', 'ИИ')}</b>
    </button>}
    {model && page && (page === 'chat' ?
      <AiChat dock={tab && wide} model={model} close={close} input={input} setInput={setInput} messages={messages} setMessages={setMessages}
        quiz={(text) => { setTopic(text); setPage('from-chat'); }} /> :
      <AiSheet protectDraft model={model} title={t('Create a quiz with AI', 'Создать квиз с ИИ')} close={close}
        back={page === 'from-chat' ? () => setPage('chat') : undefined}>
        <AiQuiz initialTopic={topic} creating onAccept={create} />
      </AiSheet>)}
    {children}
  </AiContext.Provider>;
}

function AiChat({dock, model, close, input, setInput, messages, setMessages, quiz}: {
  dock: boolean; model: string; close: () => void; input: string; setInput: (s: string) => void; messages: AiMessage[];
  setMessages: (m: AiMessage[]) => void; quiz: (s: string) => void;
}) {
  const {t} = useI18n(), {online, user} = useSession();
  const [pending, setPending] = useState(''), [error, setError] = useState('');
  const request = useRef<AbortController | null>(null), log = useRef<HTMLDivElement>(null), field = useRef<HTMLTextAreaElement>(null);
  useEffect(() => () => request.current?.abort(), []);
  useLayoutEffect(() => {
    const box = field.current;
    if (box) { box.style.height = 'auto'; box.style.height = box.scrollHeight + 'px'; }
  }, [input, pending]);
  useLayoutEffect(() => {
    const box = log.current;
    if (!box) return;
    box.scrollTop = box.scrollHeight;
    const answer = box.querySelector('.ai-answer:last-of-type');
    if (!pending && !error && answer && answer.clientHeight >= box.clientHeight - 80) answer.scrollIntoView({block: 'start'});
  }, [messages, pending, error]);
  const send = async () => {
    const content = input.trim();
    if (!online || request.current || !content || content.length > AI_MAX_MESSAGE) return;
    const run = new AbortController();
    request.current = run;
    const turns: AiMessage[] = [...messages, {role: 'user', content}];
    setPending(content); setError('');
    try {
      const result = await askAi<{answer: string}>('/api/ai/chat', {messages: turns.slice(-AI_MAX_MESSAGES)}, run.signal, user!.id);
      if (!run.signal.aborted) {
        setMessages([...turns, {role: 'assistant', content: result.answer}]);
        setInput('');
      }
    } catch (e) { if (!run.signal.aborted) setError(aiError(e)); }
    finally { request.current = null; setPending(''); }
  };
  const suggest = (start: string, example: string) => {
    const topic = input.trim();
    const text = start + (topic || example);
    if (text.length > AI_MAX_MESSAGE) return;
    setInput(text);
    field.current?.focus();
    if (!topic) requestAnimationFrame(() => field.current?.setSelectionRange(start.length, text.length));
  };
  const empty = !messages.length && !pending;
  const clear = () => { setMessages([]); setInput(''); setError(''); field.current?.focus(); };
  const makeQuiz = t('Create a quiz with AI', 'Создать квиз с ИИ');
  return <AiSheet dock={dock} title={t('AI assistant', 'ИИ-ассистент')} model={model} close={close}
    actions={!!messages.length && <IconButton icon={Bin} size={19} label={t('Clear chat', 'Очистить чат')} disabled={!!pending} onClick={clear} />}>
    <div className="ai-log" ref={log} role="log" aria-label={t('Chat', 'Чат')}>
      {empty && <div className="ai-welcome">
        <h3>{t('What are you studying?', 'Что будем изучать?')}</h3>
        <p>{t('Ask a question, practise a topic or turn notes into a quiz.', 'Задайте вопрос, проверьте себя или составьте квиз по конспекту.')}</p>
        <button type="button" className="ai-start" onClick={() => quiz(input.trim())}><Icon data={Sheet} size={22} />{makeQuiz}<Icon data={ChevronRight} size={18} /></button>
        <button type="button" disabled={input.length > AI_MAX_MESSAGE - 100}
          onClick={() => suggest(t('Explain in simple terms ', 'Объясни простыми словами, '), t('why ice floats on water.', 'почему лёд плавает на воде.'))}>
          <Icon data={Bulb} size={21} />{t('Explain a concept', 'Объяснить тему')}<Icon data={ChevronRight} size={18} /></button>
        <button type="button" disabled={input.length > AI_MAX_MESSAGE - 100}
          onClick={() => suggest(t('Ask one question at a time and explain my mistakes. Quiz me on ', 'Задавай по одному вопросу и объясняй мои ошибки. Тема — '), t('the periodic table.', 'периодическая таблица.'))}>
          <Icon data={GraduationCap} size={22} />{t('Quiz me', 'Проверить себя')}<Icon data={ChevronRight} size={18} /></button>
      </div>}
      {messages.map((m, i) => <p key={i} className={m.role === 'user' ? 'ai-user' : 'ai-answer'} dir="auto">{m.content}</p>)}
      {pending && <><p className="ai-user" dir="auto">{pending}</p><p className="ai-wait"><Spin size="s" />{t('Thinking…', 'Думаю…')}</p></>}
      {!empty && !pending && <button className="link ai-follow" type="button" onClick={() => quiz(messages.at(-1)!.content)}>
        <Icon data={Sheet} size={18} />{t('Make a quiz from this answer', 'Создать квиз по ответу')}</button>}
      {error && <p role="alert" className="error">{error}</p>}
    </div>
    <div className="ai-compose">
      <div>
        <textarea ref={field} rows={2} placeholder={t('Ask a question…', 'Задайте вопрос…')} aria-label={t('Your question', 'Ваш вопрос')}
          maxLength={AI_MAX_MESSAGE} readOnly={!!pending} value={pending ? '' : input} onChange={(e) => setInput(e.target.value)}
          onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing && !matchMedia('(pointer: coarse)').matches) { e.preventDefault(); void send(); } }} />
        {pending ? <IconButton icon={CircleStop} label={t('Stop', 'Остановить')} onClick={() => request.current?.abort()} /> :
          <IconButton icon={ArrowUp} disabled={!online || !input.trim()} label={t('Send', 'Отправить')} onClick={send} />}
      </div>
      <small>{t('AI can make mistakes. Check important facts.', 'ИИ может ошибаться. Проверяйте важные факты.')}</small>
    </div>
  </AiSheet>;
}
