// The name of a deck, a folder, a quiz or a game in the page itself: messengers read it there to show what a link leads to.
export interface Shown {title: string; text: string}

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
export function withPreview(page: string, x: Shown, origin?: string) {
  const title = esc(x.title), text = esc(x.text);
  const tags = `<title>${title} · OdanQuiz</title>
<meta name="description" content="${text}">
<meta property="og:type" content="website"><meta property="og:site_name" content="OdanQuiz">
<meta property="og:title" content="${title}"><meta property="og:description" content="${text}">${origin ? `
<meta property="og:image" content="${esc(origin)}/apple-touch-icon.png"><meta name="twitter:card" content="summary">` : ''}`;
  // A function: "$&" in a name must not be read as a pattern.
  return page.replace(/<meta name="description"[^>]*>\s*/, '').replace(/<title>[^<]*<\/title>/, () => tags);
}
/** The first language of the browser; a messenger has none, and then the name decides. */
export const wantsRussian = (accepted: string | undefined, name: string) => (accepted ? /^ru\b/i.test(accepted) : /[а-яё]/i.test(name));
