import {useRef, useState} from 'react';
import {Link, useNavigate, useParams, useSearchParams} from 'react-router-dom';
import {api, newId, store} from '../api.ts';
import {Main, Second, Page, useLoad, useSession, signIn, Failed, Waiting} from '../ui.tsx';
import type {Block, Course, CourseData, Reading} from '../../../shared/course.ts';
import './course.css';

function program(path:string, data:CourseData): Course | null {
  if (data.live) return data.live;
  if (!path.startsWith('/d/') || !data.cards.length) return null;
  return {title:data.name,blocks:[{id:'all',title:data.name,intro:'',cards:data.cards.map(c=>c.id)}]};
}
const endpoint = (path:string) => '/api/course'+path;
async function load(path:string, guest:boolean) {
  const data = await api<CourseData>(endpoint(path));
  return guest ? {...data,...store.get<Partial<Reading>>('reading'+path,{})} : data;
}
function progress(b:Block, data:CourseData) {
  return b.cards.filter(id=>data.seen.includes(id)).length;
}
function nextBlock(course:Course,data:CourseData) {
  const pending = course.blocks.filter(b=>progress(b,data)<b.cards.length);
  return pending.find(b=>b.id===data.block) ?? pending[0];
}
function reviewUrl(path:string,b:Block){
  const source=path.startsWith('/f/')?'folder':'decks';
  return '/study?'+new URLSearchParams({[source]:path.slice(3),cards:b.cards.join(','),course:path});
}
function resume(path:string,b:Block,data:CourseData) {
  const count = progress(b,data);
  return <div className="course-feature">
    <div className="row"><b>{data.live ? b.title : 'По порядку'}</b><small>{count} из {b.cards.length}</small></div>
    <progress max={b.cards.length} value={count}/>
    <Main to={path+'/course?block='+b.id}>{count===b.cards.length?'Пройти заново':count||data.block===b.id?'Продолжить':data.live?'Начать курс':'Пройти колоду'}</Main>
  </div>;
}
export function RecentCourse(){
  const {user}=useSession();
  const recent=useLoad(async()=>{
    if(!user)return null;
    for(const {path} of await api<{path:string}[]>('/api/course/recent')){
      const data=await load(path,false).catch(()=>null);
      if(!data)continue;
      const course=program(path,data);
      const b=course && nextBlock(course,data);
      if(course && b)return {path,data,course,b};
    }
    return null;
  },String(user?.id));
  if(!recent.data)return null;
  const {path,data,course,b}=recent.data;
  return <div className="course-panel"><Link to={path} className="link">{course.title}</Link>{resume(path,b,data)}</div>;
}
export function CoursePanel({path,onMode}:{path:string;onMode?:(guided:boolean)=>void}){
  const {user}=useSession();
  const l=useLoad(async()=>{
    const result=await load(path,!user);
    onMode?.(!!result.guided);
    return result;
  },path+user?.id);
  const [decks,setDecks]=useState(false);
  const [error,setError]=useState('');
  const data=l.data;
  if(!data)return l.error?<Failed error={l.error} again={l.again}/>:null;
  const course=program(path,data);
  const folder=path.startsWith('/f/');
  const edit=data.edit && <Link className="link" to={path+'/course/edit'}>{data.live||data.draft?'Редактировать курс':'Создать курс'}</Link>;
  if(!course)return edit;
  const b=nextBlock(course,data);
  const done=course.blocks.filter(x=>progress(x,data)===x.cards.length).length;
  return <div className="course-panel">
    {folder && <div className="course-tabs"><button aria-pressed={!decks} onClick={()=>setDecks(false)}>Курс</button><button aria-pressed={decks} onClick={()=>setDecks(true)}>Колоды</button></div>}
    {!decks && <div className={folder?'course-content folder-program':'course-content'}>
      <div>
        {data.live && <h2>{course.title}</h2>}
        {b?resume(path,b,data):<div className="course-feature"><strong>✓ Всё просмотрено</strong><Second to={path+'/course'}>Пройти заново</Second></div>}
        {data.live && user && <label className="course-mode">Новые карточки
          <select value={data.guided} onChange={async e=>{
            const guided=Number(e.target.value);
            try{await api(endpoint(path),'POST',{guided:!!guided});location.reload()}
            catch{setError('Не удалось сохранить режим')}
          }}><option value={0}>По расписанию</option><option value={1}>По программе курса</option></select></label>}
        {data.live && folder && <p className="note">«Учить по папке» открывает общую очередь повторений.</p>}{error}{edit}
      </div>
      {data.live && <div><p>Блоки · пройдено {done} из {course.blocks.length}</p>
        <div className="box">{course.blocks.map((x,i)=>{
          const n=progress(x,data);
          return <div key={x.id} className="course-block"><Link className="line" to={path+'/course?block='+x.id}><span>{n===x.cards.length?'✓':i+1}</span><span className="grow">{x.title}</span><small>{n}/{x.cards.length}</small></Link>
            {n===x.cards.length && (user
              ? <Link className="link" to={reviewUrl(path,x)}>Закрепить блок</Link>
              : <button className="link" onClick={()=>signIn(reviewUrl(path,x))}>Закрепить блок</button>)}
          </div>
        })}</div></div>}
    </div>}
  </div>
}

export function CoursePage({edit=false}:{edit?:boolean}){
  const {kind,id}=useParams();

  const path='/'+kind+'/'+id;
  const {user}=useSession();
  const l=useLoad(()=>load(path,!user),path+user?.id);
  const data=l.data;
  const [p]=useSearchParams();
  const course=data && program(path,data);
  const b=course?.blocks.find(x=>x.id===p.get('block')) ?? (course && data && nextBlock(course,data)) ?? course?.blocks[0];
  return <Page wide title={edit?'Редактор курса':course?.title??'Курс'} back={path}>
    {!data?l.error?<Failed error={l.error} again={l.again}/>:<Waiting slow={l.slow}/>:
      edit?data.edit?<Editor key={path} path={path} data={data}/>:user?'Редактирование доступно автору':<Main onClick={()=>signIn()}>Войти</Main>:
      course && b?<Reader key={path+b.id} data={data} path={path} course={course} b={b}/>:<p>Курс пока не создан</p>}
  </Page>
}
type Props={data:CourseData;path:string};
function Reader({data,path,course,b,preview=false}:Props & {course:Course;b:Block;preview?:boolean}){
  const {user}=useSession();
  const go=useNavigate();
  const [seen,setSeen]=useState(data.seen);
  const missing=b.cards.findIndex(id=>!seen.includes(id));
  const cursor=data.block===b.id && data.current ? b.cards.indexOf(data.current) : -1;
  const [step,setStep]=useState(preview?0:missing<0?0:cursor>=0 && cursor<missing ? cursor : missing);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const touch=useRef<{x:number;y:number}|null>(null);
  const [photo,setPhoto]=useState(0);
  const index=course.blocks.indexOf(b);
  const next=course.blocks[index+1];
  const card=data.cards.find(c=>c.id===b.cards[step]);
  const start=(i:number)=>{setStep(i);setPhoto(0);window.scrollTo(0,0)};
  const previous=async()=>{
    if(!step||busy)return;
    const current=b.cards[step-1];
    setBusy(true);
    try{
      if(!preview){
        if(user)await api(endpoint(path),'POST',{current,block:b.id});
        else store.set('reading'+path,{current,block:b.id,seen});
      }
      setError('');start(step-1);
    }catch{setError('Не удалось сохранить позицию')}
    finally{setBusy(false)}
  };
  const advance=async()=>{
    if(!card||busy)return;
    const updated=[...new Set([...seen,card.id])];
    const current=b.cards[step+1]??card.id;
    setBusy(true);
    try{
      if(!preview){
        if(user)await api(endpoint(path),'POST',{current,block:b.id,seen:card.id});
        else store.set('reading'+path,{current,block:b.id,seen:updated});
      }
      setSeen(updated);setError('');start(step+1);
    }catch{setError('Не удалось сохранить. Повторите переход.')}
    finally{setBusy(false)}
  };
  if(!card)return <div className="course-read">
    <h2>✓ Блок пройден</h2><p>{b.title} · {b.cards.length} из {b.cards.length}</p>
    {!preview && <Main onClick={()=>{
      if(!user)return signIn();
      go(reviewUrl(path,b));
    }}>Закрепить блок · {b.cards.length}</Main>}
    {next&&!preview&&<Second to={path+'/course?block='+next.id}>Следующий блок</Second>}
    <Second onClick={()=>start(0)}>Пройти заново</Second>
    {!preview&&<Link className="link" to={path}>К программе</Link>}
  </div>;
  return <div className="course-read">
    <div className="row"><small>Блок {index+1} из {course.blocks.length}</small><b>{step+1} из {b.cards.length}</b></div>
    <progress max={b.cards.length} value={step+1}/>
    <h2>{b.title}</h2>{!step && b.intro && <p>{b.intro}</p>}
    <div className="box course-card" onTouchStart={e=>{
      const t=e.touches[0];
      touch.current={x:t.clientX,y:t.clientY};
    }} onTouchEnd={e=>{
      const t=e.changedTouches[0], from=touch.current;
      if(!from||busy)return;
      const dx=t.clientX-from.x;
      if(Math.abs(dx)<60||Math.abs(dx)<Math.abs(t.clientY-from.y)*1.5)return;
      if(dx<0)void advance();
      else if(step)void previous();
    }}>
      {!!card.images.length && <img src={card.images[photo]} alt={card.name}/>}
      {card.images.length>1&&<div>{card.images.map((img,i)=><button className="link" key={i} onClick={()=>setPhoto(i)}><img width={44} height={40} style={{objectFit:'contain'}} src={img} alt={'Фото '+(i+1)}/></button>)}</div>}
      <small>{card.deck}</small><h2>{card.name}</h2><p>{card.description}</p>
    </div>
    {error&&<p className="error">{error}</p>}
    <div className="two"><Second disabled={busy||!step} onClick={previous}>Назад</Second><Main disabled={busy} onClick={advance}>{step+1===b.cards.length?'Завершить блок':'Далее'}</Main></div>
  </div>
}
function move<T>(items:T[],i:number,j:number){
  const copy=items.slice();
  copy.splice(j,0,...copy.splice(i,1));
  return copy;
}
function Editor({path,data}:Props){
  const [course,setCourse]=useState<Course>(()=>data.draft??data.live??{title:data.name,blocks:[{id:newId(),title:'Блок 1',intro:'',cards:path.startsWith('/d/')?data.cards.map(c=>c.id):[]}]});
  const [index,select]=useState(0);
  const [revision,setRevision]=useState(data.revision);
  const [preview,setPreview]=useState(false);
  const [query,search]=useState('');
  const [deck,filter]=useState('');
  const [message,setMessage]=useState('');
  const [busy,setBusy]=useState(false);
  const go=useNavigate();
  const b=course.blocks[index];
  const used=new Set(course.blocks.flatMap(x=>x.cards));
  const available=data.cards.filter(c=>!used.has(c.id)&&(!deck||c.deck===deck)&&c.name.toLowerCase().includes(query.toLowerCase()));
  function update(patch:Partial<Block>){
    setMessage('');
    setCourse({...course,blocks:course.blocks.map(x=>x===b?{...x,...patch}:x)});
  }
  async function save(action:string){
    setBusy(true);
    try{
      const r=await api<{revision:number}>(endpoint(path),'PUT',{course,action,revision});
      setRevision(r.revision);
      if(action==='publish')go(path);
      else setMessage('Черновик сохранён');
    }catch(e){setMessage(String(e))}
    finally{setBusy(false)}
  }
  const arrows=(i:number,n:number,shift:(to:number)=>void)=><>
    <button disabled={!i} aria-label="Выше" onClick={()=>shift(i-1)}>↑</button>
    <button disabled={i===n-1} aria-label="Ниже" onClick={()=>shift(i+1)}>↓</button></>;
  return <div className="course-editor">
    <input className="field" placeholder="Название курса" value={course.title} onChange={e=>setCourse({...course,title:e.target.value})}/>
    <div className="course-controls">
      <select value={index} onChange={e=>{select(+e.target.value);setPreview(false)}}>{course.blocks.map((x,i)=><option value={i} key={x.id}>{i+1}. {x.title} ({x.cards.length})</option>)}</select>
      {arrows(index,course.blocks.length,to=>{setCourse({...course,blocks:move(course.blocks,index,to)});select(to)})}
      <button onClick={()=>{select(course.blocks.length);setPreview(false);setCourse({...course,blocks:[...course.blocks,{id:newId(),title:'Блок '+(course.blocks.length+1),intro:'',cards:[]}]})}}>+ Добавить блок</button>
      {course.blocks.length>1&&<button onClick={()=>{setCourse({...course,blocks:course.blocks.filter(x=>x!==b)});select(0);setPreview(false)}}>Убрать блок</button>}
    </div>
    {preview?<Reader preview key={b.id} path={path} course={course} b={b} data={data}/>:<div className="course-content">
      <div><h2>Карточки · выбрано {used.size} из {data.cards.length}</h2>
        <input className="field" placeholder="Найти свободные карточки" value={query} onChange={e=>search(e.target.value)}/>
        <select value={deck} onChange={e=>filter(e.target.value)}><option value="">Все колоды</option>{[...new Set(data.cards.map(c=>c.deck))].map(d=><option key={d}>{d}</option>)}</select>
        <div className="box course-list">{available.map(c=><button className="line" key={c.id} onClick={()=>update({cards:[...b.cards,c.id]})}>
          {c.images[0]&&<img src={c.images[0]} alt=""/>}<span className="grow">{c.name}<small>{c.deck}</small></span>＋</button>)}</div>
      </div>
      <div><input className="field" placeholder="Название блока" value={b.title} onChange={e=>update({title:e.target.value})}/>
        <textarea className="field" placeholder="Вступление к блоку" value={b.intro} onChange={e=>update({intro:e.target.value})}/>
        <div className="box course-list">{b.cards.map((id,i)=><div className="line" key={id}><span className="grow">{i+1}. {data.cards.find(c=>c.id===id)?.name}</span>
          {arrows(i,b.cards.length,to=>update({cards:move(b.cards,i,to)}))}
          <button aria-label="Убрать карточку" onClick={()=>update({cards:b.cards.filter(k=>k!==id)})}>×</button></div>)}</div>
      </div>
    </div>}
    <div className="course-controls"><button disabled={!b.cards.length} onClick={()=>setPreview(!preview)}>{preview?'К редактору':'Предпросмотр'}</button>
      <button disabled={busy} onClick={()=>save('draft')}>Сохранить черновик</button>
      <button className="publish" disabled={busy} onClick={()=>save('publish')}>Опубликовать курс</button></div>
    <p role="status">{message}</p>
  </div>
}
