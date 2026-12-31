const nonPhoto = /\b(?:diagrams?|schematics?|illustrations?|drawings?|sketch(?:es)?|paintings?|logos?|icons?|vectors?|render(?:s|ed|ing)?|simulations?|3d|ball-and-stick|space-filling|structural formulas?|chemical structures?|artist['’]?s (?:concept|impression))\b/i;
const synthetic = /\b(?:(?:computer|ai|artificial intelligence)[- ]generated|(?:created|generated|made) (?:by|using|with) (?:ai|artificial intelligence)|generative ai|midjourney|dall[-· ]?e|stable diffusion)\b/i;
export const plain = (s: string) => s.replace(/<[^>]*>/g, ' ').replace(/&nbsp;/gi, ' ').replace(/&amp;/gi, '&')
  .replace(/&quot;/gi, '"').replace(/&(?:apos|#39);/gi, "'").replace(/\s+/g, ' ').trim();

export const looksLikePhoto = (about: string) => !nonPhoto.test(about) && !synthetic.test(about);

export function licenseLink(license: string, href: string) {
  let licenseUrl: string;
  if (license === 'Public domain') licenseUrl = 'https://creativecommons.org/publicdomain/mark/1.0/';
  else if (license === 'CC0') licenseUrl = 'https://creativecommons.org/publicdomain/zero/1.0/';
  else {
    const m = /^CC (BY(?:-SA)?) ([1-4]\.0|2\.5)(?: ([a-z]{2}))?$/i.exec(license);
    if (!m) return;
    licenseUrl = 'https://creativecommons.org/licenses/' + m[1].toLowerCase() + '/' + m[2] + '/' + (m[3] ? m[3].toLowerCase() + '/' : '');
    if (!href.replace(/^http:/, 'https:').replace(/\/?$/, '/').startsWith(licenseUrl)) return;
  }
  return licenseUrl;
}
