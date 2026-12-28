// Поиск, копирование и запомненный язык. Без этого файла статьи остаются читаемыми.
{
  const lang = document.documentElement.lang
  try { localStorage.setItem('odanquiz-help-lang', lang) } catch {}

  // Кнопки «Скопировать»
  const say = (button, text) => { const s = button.querySelector('span') ?? button, was = s.textContent; s.textContent = text; setTimeout(() => { s.textContent = was }, 1800) }
  const page = document.querySelector('.copy')
  if (page && navigator.clipboard) {
    page.hidden = false
    const md = fetch(page.dataset.md).then(r => r.ok ? r.text() : Promise.reject())
    md.catch(() => { page.hidden = true })
    page.addEventListener('click', async () => { try { await navigator.clipboard.writeText(await md); say(page, page.dataset.done) } catch { location.href = page.dataset.md } })
    for (const pre of document.querySelectorAll('pre')) {
      const b = document.createElement('button'), text = pre.textContent
      b.type = 'button'; b.textContent = lang === 'ru' ? 'Скопировать' : 'Copy'
      b.addEventListener('click', () => navigator.clipboard.writeText(text).then(() => say(b, page.dataset.done), () => {}))
      pre.classList.add('has-copy'); pre.append(b)
    }
  }

  // Открытая статья видна в списке слева
  const menu = document.querySelector('.menu'), now = menu?.querySelector('[aria-current]')
  if (now && menu.scrollHeight > menu.clientHeight) menu.scrollTop = now.offsetTop - menu.offsetTop - menu.clientHeight / 2

  // Поиск: слова по началу, ё = е, окончания не важны, неверная раскладка исправляется
  const norm = s => s.toLowerCase().replace(/ё/g, 'е').replace(/₂/g, '2')
  const en = "qwertyuiop[]asdfghjkl;'zxcvbnm,.", ru = 'йцукенгшщзхъфывапролджэячсмитьбю'
  const swap = s => [...s].map(c => { const a = en.indexOf(c), b = ru.indexOf(c); return a >= 0 ? ru[a] : b >= 0 ? en[b] : c }).join('')
  const stem = w => w.length > 5 ? w.slice(0, w.length - (/[а-я]/.test(w) ? 2 : 1)) : w
  let index
  const load = () => index ??= fetch('search.json').then(r => r.json()).then(a => a.map(p => ({ ...p, nt: ' ' + norm(p.t), nw: ' ' + norm(p.w), s: p.s.map(s => ({ ...s, nt: ' ' + norm(s.t), nx: ' ' + norm(s.x) })) })))
  const has = (text, w) => new RegExp('[^a-zа-я0-9]' + w.replace(/[^a-zа-я0-9]/g, '\\$&')).test(text)
  function find(all, query) {
    const words = norm(query).split(/[^a-zа-я0-9]+/).filter(w => w.length > 1).map(stem)
    if (!words.length) return []
    return all.map(p => {
      let score = 0, best = null, top = 0
      for (const s of p.s) { const n = words.reduce((a, w) => a + (has(s.nt, w) ? 5 : has(s.nx, w) ? 2 : 0), 0); if (n > top) { top = n; best = s } }
      for (const w of words) { const n = (has(p.nt, w) ? 12 : 0) + (has(p.nw, w) ? 6 : 0) + (p.s.some(s => has(s.nt, w)) ? 4 : 0) + (p.s.some(s => has(s.nx, w)) ? 1 : 0); if (!n) return null; score += n }
      return { p, score: score + top, s: words.every(w => has(p.nt, w)) ? null : best }
    }).filter(Boolean).sort((a, b) => b.score - a.score).slice(0, 7)
  }
  for (const form of document.querySelectorAll('.search')) {
    const input = form.querySelector('input'), box = form.querySelector('.found'); let on = -1, last = ''
    const links = () => [...box.querySelectorAll('a')]
    const mark = n => { const a = links(); on = a.length ? (n + a.length) % a.length : -1; a.forEach((x, i) => x.classList.toggle('on', i === on)); a[on]?.scrollIntoView({ block: 'nearest' }) }
    const show = async () => {
      const q = last = input.value.trim()
      if (!q) { box.hidden = true; return }
      let hits = []
      try { const all = await load(); if (q !== last) return; hits = find(all, q); if (!hits.length) hits = find(all, swap(norm(q))) } catch {}
      box.replaceChildren(...(hits.length ? hits.map(({ p, s }) => {
        const a = document.createElement('a'), b = document.createElement('b'), t = document.createElement('span')
        a.href = p.p + '.html' + (s?.id ? '#' + s.id : ''); b.textContent = p.t; t.textContent = s?.t || p.g; a.append(b, t); return a
      }) : [Object.assign(document.createElement('p'), { textContent: form.dataset.none })]))
      box.hidden = false; on = -1
    }
    input.addEventListener('focus', () => { load().catch(() => {}); if (input.value) show() })
    input.addEventListener('input', show)
    input.addEventListener('keydown', e => {
      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') { e.preventDefault(); mark(on < 0 && e.key === 'ArrowUp' ? -1 : on + (e.key === 'ArrowDown' ? 1 : -1)) }
      if (e.key === 'Escape') { box.hidden = true; input.value = ''; last = '' }
    })
    form.addEventListener('submit', async e => { e.preventDefault(); await show(); (links()[on] ?? links()[0])?.click() })
    form.addEventListener('focusout', e => { if (!form.contains(e.relatedTarget)) box.hidden = true })
    box.addEventListener('click', () => { box.hidden = true })
  }
}
