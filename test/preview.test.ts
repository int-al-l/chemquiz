import {describe, expect, it} from 'vitest';
import {wantsRussian, withPreview} from '../server/preview.ts';

describe('what a messenger shows for a link', () => {
  const page = '<head><meta charset="utf-8"><title>OdanQuiz</title></head><body></body>';
  it('has the name and the number, and nothing of the name becomes markup', () => {
    const html = withPreview(page, {title: 'A & "B" <script>$&</script>', text: 'Колода, карточек: 3'}, 'https://quiz.example');
    expect(html).toContain('<title>A &amp; &quot;B&quot; &lt;script&gt;$&amp;&lt;/script&gt; · OdanQuiz</title>');
    expect(html).toContain('property="og:description" content="Колода, карточек: 3"');
    expect(html).toContain('content="https://quiz.example/apple-touch-icon.png"');
    expect(html).not.toContain('<script>');
    const own = withPreview(page.replace('</head>', '<meta name="description" content="Карточки и квизы">\n</head>'), {title: 'A', text: 'B'});
    expect(own.match(/name="description"/g)).toHaveLength(1); expect(own).not.toContain('Карточки и квизы');
  });
  it('speaks the language of the browser, or that of the name when there is no browser', () => {
    expect(wantsRussian('ru-RU,ru;q=0.9', 'Acids')).toBe(true); expect(wantsRussian('en-US,ru;q=0.5', 'Кислоты')).toBe(false);
    expect(wantsRussian(undefined, 'Кислоты')).toBe(true); expect(wantsRussian(undefined, 'Acids')).toBe(false);
  });
});
