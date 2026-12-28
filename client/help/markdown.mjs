// Маленький разбор Markdown: ровно то, что используется в статьях справки.
// Заголовки ## и ###, списки, нумерованные шаги, таблицы, блоки ``` ```, заметки >, картинки, ссылки, **жирный**, `код`, {кнопка}.
export const esc = s => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;')

export function parse(file, where) {
  const m = /^---\n([\s\S]*?)\n---\n+([\s\S]*)$/.exec(file.replace(/\r\n/g, '\n'))
  if (!m) throw Error(`${where}: нет шапки между ---`)
  const head = Object.fromEntries(m[1].split('\n').map(l => { const i = l.indexOf(':'); return [l.slice(0, i).trim(), l.slice(i + 1).trim()] }))
  for (const k of ['title', 'summary', 'words']) if (!head[k]) throw Error(`${where}: в шапке нет ${k}`)
  return { ...head, body: m[2].trim() }
}

// o.label(key) → название кнопки; o.link(href) → адрес; o.picture(name, alt) → HTML рисунка
export function toHtml(body, o) {
  const inline = s => s.split(/(`[^`]+`)/).map((p, i) => i % 2 ? `<code>${esc(p.slice(1, -1))}</code>` : esc(p)
    .replace(/\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, h) => `<a href="${o.link(h)}">${t}</a>`)
    .replace(/\*\*([^*]+)\*\*/g, '<b>$1</b>')
    .replace(/\{([a-zA-Z]+)\}/g, (_, k) => `<b class="ui">${esc(o.label(k))}</b>`)).join('')
  const out = [], lines = body.split('\n'); let i = 0
  const cells = l => l.trim().replace(/^\||\|$/g, '').split('|').map(c => c.trim())
  while (i < lines.length) {
    const l = lines[i]; let m
    if (!l.trim()) i++
    else if (l.startsWith('```')) { const a = []; i++; while (!lines[i].startsWith('```')) a.push(lines[i++]); i++; out.push(`<pre tabindex="0"><code>${esc(a.join('\n'))}</code></pre>`) }
    else if ((m = /^(#{2,3}) (.+?)(?: \{#([\w-]+)\})?$/.exec(l))) { out.push(`<h${m[1].length}${m[3] ? ` id="${m[3]}"` : ''}>${inline(m[2])}</h${m[1].length}>`); i++ }
    else if ((m = /^!\[([^\]]*)\]\(pic:([\w-]+)\)$/.exec(l.trim()))) { out.push(o.picture(m[2], m[1])); i++ }
    else if (l.startsWith('> ')) { const a = []; while (lines[i]?.startsWith('>')) a.push(lines[i++].replace(/^>\s?/, '')); out.push(`<p class="note">${inline(a.join(' '))}</p>`) }
    else if (l.startsWith('|')) {
      const rows = []; while (lines[i]?.startsWith('|')) rows.push(cells(lines[i++]))
      const [h, , ...b] = rows, wide = h.length > 4
      out.push(`<div class="table${wide ? ' wide' : ''}" tabindex="0"><table><thead><tr>${h.map(c => `<th scope="col">${inline(c)}</th>`).join('')}</tr></thead><tbody>${b.map(r => `<tr>${r.map((c, n) => n ? `<td>${inline(c)}</td>` : `<th scope="row">${inline(c)}</th>`).join('')}</tr>`).join('')}</tbody></table></div>`)
    }
    else if (/^(- |\d+\. )/.test(l)) { const ol = /^\d/.test(l), a = []; while (/^(- |\d+\. )/.test(lines[i] ?? '')) a.push(lines[i++].replace(/^(- |\d+\. )/, '')); out.push(`<${ol ? 'ol' : 'ul'}>${a.map(x => `<li>${inline(x)}</li>`).join('')}</${ol ? 'ol' : 'ul'}>`) }
    else { const a = []; while (lines[i]?.trim() && !/^(#|```|\||> |- |\d+\. |!\[)/.test(lines[i])) a.push(lines[i++]); out.push(`<p>${inline(a.join(' '))}</p>`) }
  }
  return out.join('\n')
}

// Чистый Markdown для нейросетей: названия кнопок жирным, полные адреса, без служебных пометок.
export const toMarkdown = (body, o) => body.split(/(```[\s\S]*?```|`[^`\n]+`)/).map((p, i) => i % 2 ? p : p
  .replace(/^(#{2,3} .+?) \{#[\w-]+\}$/gm, '$1')
  .replace(/\]\(pic:([\w-]+)\)/g, (_, n) => `](${o.picture(n)})`)
  .replace(/(?<!!)\[([^\]]+)\]\(([^)\s]+)\)/g, (_, t, h) => `[${t}](${h.startsWith('http') ? h : o.link(h)})`)
  .replace(/\{([a-zA-Z]+)\}/g, (_, k) => `**${o.label(k)}**`)).join('')

// Простой текст для поиска, по разделам статьи.
export function toSections(body, label) {
  const plain = s => s.replace(/!\[[^\]]*\]\([^)]*\)/g, '').replace(/\[([^\]]+)\]\([^)]*\)/g, '$1').replace(/\{([a-zA-Z]+)\}/g, (_, k) => label(k)).replace(/^\|[-|]+\|$/gm, '').replace(/[|*`>]/g, ' ').replace(/\s+/g, ' ').trim()
  return body.split(/^(?=## )/m).map(s => { const m = /^## (.+?)(?: \{#([\w-]+)\})?\n/.exec(s); return { id: m?.[2] ?? '', t: m ? plain(m[1]) : '', x: plain(m ? s.slice(m[0].length) : s) } })
}
