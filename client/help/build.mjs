// Собирает справку: node client/help/build.mjs [папка] [--labels]. Папка по умолчанию client/public.
// --labels печатает названия кнопок, которые ещё не сверены с сайтом.
// Нужен только Node 22, как и сайту: пакеты не требуются. Ошибки в статьях останавливают сборку.
//   /help/<язык>/<статья>.html   страница
//   /help/<язык>/<статья>.md     та же статья для нейросетей
//   /help/<язык>/llms-full.txt   вся справка одним файлом
//   /llms.txt                    указатель для нейросетей
import { readFileSync, writeFileSync, mkdirSync, rmSync, cpSync, readdirSync } from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { origin, base, langs, sections, related, ui, forAI } from './site.mjs'
import { labels } from './labels.mjs'
import { pictures } from './pictures.mjs'
import { svg, icons } from './draw.mjs'
import { parse, toHtml, toMarkdown, toSections, esc } from './markdown.mjs'
import { deckPrompt, quizPrompt } from '../src/import-prompts.ts'
import elementPhotos from '../../data/element-photos.json' with {type: 'json'}

const here = dirname(fileURLToPath(import.meta.url)), out = resolve(process.argv.slice(2).find(a => !a.startsWith('--')) ?? join(here, '../public')), dir = join(out, base)
const slugs = sections.flatMap(s => s.pages), errors = [], used = new Set(), usedPics = new Set()
const put = (path, text) => { mkdirSync(dirname(path), { recursive: true }); writeFileSync(path, text) }

const label = n => key => { const l = labels[key]; used.add(key); if (!l) { errors.push(`labels.mjs: нет названия {${key}}`); return key } return l[n] }
// Промты в статьях те же, что копирует кнопка в окне импорта: %deckPrompt% и %quizPrompt%.
const credits = t => [
  t('| Sample | Author | License |', '| Образец | Автор | Лицензия |'), '| --- | --- | --- |',
  ...elementPhotos.map(p => `| [${t(p.en, p.ru)}](${p.source}) | ${p.author} | [${p.license}](${p.licenseUrl}) |`),
].join('\n')
const inserts = { deckPrompt, quizPrompt, elementPhotos: credits }, article = (lang, s) => readFileSync(join(here, 'content', lang, s + '.md'), 'utf8').replace(/%(\w+)%/g, (_, k) => inserts[k]((en, ru) => (lang === 'ru' ? ru : en)))
const pages = langs.map(lang => Object.fromEntries(slugs.map(s => [s, parse(article(lang, s), `${lang}/${s}.md`)])))
const ids = s => [...s.matchAll(/\{#([\w-]+)\}/g)].map(m => m[1]), pics = s => [...s.matchAll(/\(pic:([\w-]+)\)/g)].map(m => m[1])

// Проверки: переводы совпадают по составу, ссылки ведут на существующие статьи и разделы.
langs.forEach((lang, n) => {
  for (const f of readdirSync(join(here, 'content', lang))) if (!slugs.includes(f.slice(0, -3))) errors.push(`${lang}/${f}: статьи нет в site.mjs`)
  for (const s of slugs) {
    const b = pages[n][s].body
    if (ids(b).join() !== ids(pages[0][s].body).join()) errors.push(`${lang}/${s}.md: разделы отличаются от ${langs[0]}`)
    if (pics(b).join() !== pics(pages[0][s].body).join()) errors.push(`${lang}/${s}.md: рисунки отличаются от ${langs[0]}`)
    for (const p of pics(b)) if (pictures[p]) usedPics.add(p); else errors.push(`${lang}/${s}.md: нет рисунка ${p}`)
    for (const [, h] of b.matchAll(/(?<!!)\[[^\]]+\]\(([^)\s]+)\)/g)) { if (/^https?:/.test(h)) continue; const [p, id] = h.split('#'); if (!slugs.includes(p)) errors.push(`${lang}/${s}.md: ссылка на несуществующую статью ${h}`); else if (id && !ids(pages[n][p].body).includes(id)) errors.push(`${lang}/${s}.md: нет раздела ${h}`) }
  }
})
for (const [k, v] of Object.entries(related)) for (const r of v) if (!slugs.includes(k) || !slugs.includes(r)) errors.push(`site.mjs: related ${k} → ${r}`)
for (const p of Object.keys(pictures)) if (!usedPics.has(p)) errors.push(`pictures.mjs: рисунок ${p} не используется`)

rmSync(dir, { recursive: true, force: true })
const heights = {}
const icon = (name, size = 22) => `<svg width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.900" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="${icons[name]}"/></svg>`

langs.forEach((lang, n) => {
  const L = label(n), u = ui[lang], P = pages[n], other = langs[1 - n], link = ext => h => { if (/^https?:/.test(h)) return h; const [p, id] = h.split('#'); return `${p}${ext}${id ? '#' + id : ''}` }
  for (const [name, draw] of Object.entries(pictures)) { const [h, body] = draw(L, (...a) => a[n]); heights[name] = h; put(join(dir, 'img', lang, name + '.svg'), svg(h, body, name)) }

  const head = (title, description, file, md) => `<!DOCTYPE html>
<html lang="${lang}">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
<meta name="color-scheme" content="only light">
<meta name="theme-color" content="#ffbe5c">
<link rel="canonical" href="${origin}${base}/${lang}/${file}">
${langs.map(l => `<link rel="alternate" hreflang="${l}" href="${origin}${base}/${l}/${file}">`).join('\n')}
<link rel="alternate" type="text/markdown" href="${md}">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<link rel="icon" href="../assets/logo.svg">
<link rel="stylesheet" href="../assets/help.css">
<script defer src="../assets/help.js"></script>
</head>`
  const search = id => `<form class="search" role="search" data-none="${u.none}"><label for="${id}" class="sr">${u.search}</label>${icon('search', 20)}<input id="${id}" type="search" placeholder="${u.search}" autocomplete="off" spellcheck="false"><div class="found" hidden></div></form>`
  const bar = (file, withSearch) => `<header class="bar"><a class="logo" href="/"><img src="../assets/logo.svg" alt="" width="28" height="28">OdanQuiz</a><a class="to-help" href="index.html">${u.help}</a>${withSearch ? search('q') : ''}<nav class="lang" aria-label="${u.lang}">${langs.map(l => `<a href="../${l}/${file}" lang="${l}" hreflang="${l}"${l === lang ? ' aria-current="true"' : ''}>${l.toUpperCase()}</a>`).join('')}</nav><a class="open" href="/">${u.open}</a>${withSearch ? `<a class="to-menu" href="#menu" aria-label="${u.menu}">${icon('list', 24)}</a>` : ''}</header>`
  const list = (s, now) => `<ul>${s.pages.map(p => `<li><a href="${p}.html"${p === now ? ' aria-current="page"' : ''}>${esc(P[p].title)}</a></li>`).join('')}</ul>`

  // Главная страница справки
  put(join(dir, lang, 'index.html'), `${head(u.name, u.description, 'index.html', 'llms-full.txt')}
<body class="home">
${bar('index.html', false)}
<main>
<div class="hero"><h1>${u.hero}</h1>${search('q')}</div>
<div class="topics">
${sections.map(s => `<section><h2><i class="${s.tone}">${icon(s.icon, 24)}</i>${s.title[n]}</h2>${list(s)}</section>`).join('\n')}
</div>
</main>
</body>
</html>
`)

  // Статьи
  for (const s of sections) for (const p of s.pages) {
    const a = P[p], h2 = [...a.body.matchAll(/^## (.+?) \{#([\w-]+)\}$/gm)].map(m => [m[2], m[1].replace(/\{([a-zA-Z]+)\}/g, (_, k) => L(k))])
    const picture = (name, alt) => `<a class="pic" href="../img/${lang}/${name}.svg"><img src="../img/${lang}/${name}.svg" width="600" height="${heights[name]}" loading="lazy" alt="${esc(alt)}"></a>`
    put(join(dir, lang, p + '.html'), `${head(`${a.title} — ${u.name}`, a.summary, p + '.html', p + '.md')}
<body>
${bar(p + '.html', true)}
<div class="page">
<main>
<p class="crumbs"><a href="index.html">${u.help}</a> › ${s.title[n]}</p>
<h1>${esc(a.title)}</h1>
<div class="lead"><p>${esc(a.summary)}</p><button type="button" class="copy" data-md="${p}.md" data-done="${u.copied}" hidden>${icon('copy', 18)}<span>${u.copy}</span></button></div>
${toHtml(a.body, { label: L, link: link('.html'), picture })}
<aside class="also"><h2>${u.also}</h2><ul>${related[p].map(r => `<li><a href="${r}.html">${esc(P[r].title)}</a><span>${esc(P[r].summary)}</span></li>`).join('')}</ul></aside>
</main>
${h2.length > 1 ? `<nav class="toc" aria-label="${u.here}"><b>${u.here}</b>${h2.map(([id, t]) => `<a href="#${id}">${esc(t)}</a>`).join('')}</nav>` : ''}
<nav class="menu" id="menu" aria-label="${u.menu}"><h2>${u.menu}</h2>${sections.map(x => `<h3>${x.title[n]}</h3>${list(x, p)}`).join('')}</nav>
</div>
</body>
</html>
`)
  }

  // Копии для нейросетей и поиск
  const abs = ext => h => /^https?:/.test(h) ? h : `${origin}${base}/${lang}/${link(ext)(h)}`, picUrl = x => `${origin}${base}/img/${lang}/${x}.svg`
  const md = (p, ext) => `# ${P[p].title}\n\n${P[p].summary}\n\n${toMarkdown(P[p].body, { label: L, link: abs(ext), picture: picUrl })}\n`
  for (const p of slugs) put(join(dir, lang, p + '.md'), `${md(p, '.md')}\n---\n${origin}${base}/${lang}/${p}.html\n`)
  put(join(dir, lang, 'llms-full.txt'), `# ${u.name}\n\n> ${forAI.about}\n\n${forAI.rules.map(r => '- ' + r).join('\n')}\n\n${sections.map(s => s.pages.map(p => `---\n\n${md(p, '.html').replace(/^(#+) /gm, '#$1 ').replace('\n\n', `\n\n${s.title[n]} · ${origin}${base}/${lang}/${p}.html\n\n`)}`).join('\n')).join('\n')}`)
  put(join(dir, lang, 'search.json'), JSON.stringify(sections.flatMap(s => s.pages.map(p => ({ p, t: P[p].title, g: s.title[n], w: P[p].words + ' ' + P[p].summary, s: toSections(P[p].body, L) })))))
})

// Вход /help: выбирает язык, а без скриптов показывает статьи на обоих языках.
put(join(dir, 'index.html'), `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>OdanQuiz Help · Справка OdanQuiz</title>
<meta name="description" content="${esc(ui.en.description)}">
<meta name="color-scheme" content="only light">
<script>let l;try{l=localStorage.getItem('odanquiz-help-lang')}catch{}l??=/^(ru|be|uk|kk)/i.test(navigator.language)?'ru':'en';location.replace('${base}/'+(l==='ru'?'ru':'en')+'/index.html'+location.hash)</script>
<link rel="stylesheet" href="${base}/assets/help.css">
</head>
<body class="home"><main class="topics">
${langs.map((lang, n) => `<section lang="${lang}"><h1><a href="${base}/${lang}/index.html">${ui[lang].name}</a></h1><ul>${slugs.map(p => `<li><a href="${base}/${lang}/${p}.html">${esc(pages[n][p].title)}</a></li>`).join('')}</ul></section>`).join('\n')}
</main></body>
</html>
`)

put(join(out, 'llms.txt'), `# OdanQuiz

> ${forAI.about}

${forAI.rules.map(r => '- ' + r).join('\n')}

Site: ${origin}

Addresses:

${forAI.addresses.map(([a, t]) => `- \`${a}\`: ${t}`).join('\n')}
${langs.map((lang, n) => `
## ${lang === 'ru' ? 'Справка на русском' : 'Help in English'}

- [${lang === 'ru' ? 'Вся справка одним файлом' : 'The whole help in one file'}](${origin}${base}/${lang}/llms-full.txt)
${slugs.map(p => `- [${pages[n][p].title}](${origin}${base}/${lang}/${p}.md): ${pages[n][p].summary}`).join('\n')}
`).join('')}`)

const files = ['index', ...slugs]
put(join(dir, 'sitemap.xml'), `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${langs.flatMap(lang => files.map(f => `<url><loc>${origin}${base}/${lang}/${f}.html</loc>${langs.map(l => `<xhtml:link rel="alternate" hreflang="${l}" href="${origin}${base}/${l}/${f}.html"/>`).join('')}</url>`)).join('\n')}
</urlset>
`)
for (const f of ['help.css', 'help.js', 'logo.svg']) cpSync(join(here, f), join(dir, 'assets', f))
for (const f of ['inter-latin-wght-normal.woff2', 'inter-cyrillic-wght-normal.woff2']) cpSync(join(here, 'fonts', f), join(dir, 'assets', f))

const open = Object.entries(labels).filter(([k, l]) => used.has(k) && l[2])
if (process.argv.includes('--labels')) for (const [k, l] of open) console.log(`${l[2]}\t${k}\t${l[0]} | ${l[1]}`)
const idle = Object.keys(labels).filter(k => !used.has(k))
if (idle.length) console.log('Не используются в статьях: ' + idle.join(', '))
if (errors.length) { console.error([...new Set(errors)].join('\n')); process.exit(1) }
console.log(`Справка: ${slugs.length} статей × ${langs.length} языка, ${usedPics.size} рисунков → ${dir}. Названий кнопок без подтверждения: ${open.length}`)
