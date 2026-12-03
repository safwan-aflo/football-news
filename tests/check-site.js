// Site checks for a static page (no dependencies). Run: node tests/check-site.js
// Fails (exit 1) if the page is structurally broken or references files that don't exist.
const fs = require('fs');
const path = require('path');

const root = path.resolve(__dirname, '..');
const errors = [];
const fail = (msg) => errors.push(msg);

const file = path.join(root, 'index.html');
if (!fs.existsSync(file)) { console.error('index.html is missing'); process.exit(1); }
const html = fs.readFileSync(file, 'utf8');

// 1. basic document structure
if (!/<!doctype html>/i.test(html)) fail('missing <!DOCTYPE html>');
for (const tag of ['html', 'head', 'body']) {
  if (!new RegExp(`<${tag}[\\s>]`, 'i').test(html)) fail(`missing <${tag}>`);
  if (!new RegExp(`</${tag}>`, 'i').test(html)) fail(`missing </${tag}>`);
}
const title = html.match(/<title>([^<]*)<\/title>/i);
if (!title || !title[1].trim()) fail('missing or empty <title>');

// 2. balanced container tags (catches accidentally deleted closing tags)
for (const tag of ['div', 'section', 'article', 'header', 'footer', 'main', 'nav', 'ul', 'ol', 'a', 'p', 'span', 'button']) {
  const open = (html.match(new RegExp(`<${tag}[\\s>]`, 'gi')) || []).length;
  const close = (html.match(new RegExp(`</${tag}>`, 'gi')) || []).length;
  if (open !== close) fail(`<${tag}> opened ${open}× but closed ${close}×`);
}

// 3. duplicate ids
const ids = [...html.matchAll(/\sid=["']([^"']+)["']/gi)].map((m) => m[1]);
const dup = ids.filter((id, i) => ids.indexOf(id) !== i);
if (dup.length) fail(`duplicate id(s): ${[...new Set(dup)].join(', ')}`);

// 4. every local src/href points to an existing file; in-page #anchors exist
const refs = [...html.matchAll(/\s(?:src|href)=["']([^"']+)["']/gi)].map((m) => m[1]);
for (const ref of refs) {
  if (/^(https?:|mailto:|tel:|data:|javascript:|\/\/)/i.test(ref)) continue;
  if (ref.startsWith('#')) {
    if (ref.length > 1 && !ids.includes(ref.slice(1))) fail(`in-page link ${ref} has no matching id`);
    continue;
  }
  const clean = decodeURIComponent(ref.split(/[?#]/)[0]).replace(/^\.?\//, '');
  if (!clean) continue;
  if (!fs.existsSync(path.join(root, clean))) fail(`broken reference: ${ref}`);
}

// 5. images have alt text
for (const img of html.match(/<img\b[^>]*>/gi) || []) {
  if (!/\salt=["'][^"']*["']/i.test(img)) fail(`image without alt: ${img.slice(0, 80)}`);
}

// 6. referenced SVG files are well-formed enough to render
for (const ref of refs.filter((r) => /\.svg($|[?#])/i.test(r) && !/^https?:/i.test(r))) {
  const p = path.join(root, decodeURIComponent(ref.split(/[?#]/)[0]).replace(/^\.?\//, ''));
  if (!fs.existsSync(p)) continue;
  const svg = fs.readFileSync(p, 'utf8');
  if (!/<svg[\s>]/i.test(svg) || !/<\/svg>\s*$/i.test(svg.trim())) fail(`malformed SVG: ${ref}`);
}

// 7. no leftover demo/sample-content notice on the public page
if (/Demo landing page|fictional sample content/i.test(html)) fail('demo/sample-content notice present on page');

// 8. league table: 1st-place club is Real Madrid
const leagueTable = html.match(/<div id="table">[\s\S]*?<tbody>([\s\S]*?)<\/tbody>/i);
const firstRow = leagueTable && leagueTable[1].match(/<tr>\s*<td>1<\/td>\s*<td>([^<]*)<\/td>/i);
if (!firstRow) fail('league table 1st-place row not found');
else if (firstRow[1].trim() !== 'Real Madrid') fail(`league table 1st place is "${firstRow[1].trim()}", expected "Real Madrid"`);

// 9. league table: 2nd-place club is Arsenal
const secondRow = leagueTable && leagueTable[1].match(/<tr>\s*<td>2<\/td>\s*<td>([^<]*)<\/td>/i);
if (!secondRow) fail('league table 2nd-place row not found');
else if (secondRow[1].trim() !== 'Arsenal') fail(`league table 2nd place is "${secondRow[1].trim()}", expected "Arsenal"`);

// 10. league table: 3rd-place club is Bayern Munich
const thirdRow = leagueTable && leagueTable[1].match(/<tr>\s*<td>3<\/td>\s*<td>([^<]*)<\/td>/i);
if (!thirdRow) fail('league table 3rd-place row not found');
else if (thirdRow[1].trim() !== 'Bayern Munich') fail(`league table 3rd place is "${thirdRow[1].trim()}", expected "Bayern Munich"`);

// 11. header Subscribe button shows a bell icon
const header = html.match(/<header>[\s\S]*?<\/header>/i);
const subscribe = header && header[0].match(/<a\b[^>]*>(?:(?!<\/a>)[\s\S])*Subscribe(?:(?!<\/a>)[\s\S])*<\/a>/i);
if (!subscribe) fail('header Subscribe button not found');
else if (!/<svg\b[^>]*class=["'][^"']*\bbell\b/i.test(subscribe[0])) fail('header Subscribe button has no bell icon');

// 12. header nav has an in-page 'About' link immediately after 'Newsletter'
const navList = header && header[0].match(/<ul\b[^>]*>([\s\S]*?)<\/ul>/i);
const navLinks = navList
  ? [...navList[1].matchAll(/<a\b[^>]*href=["']([^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi)].map((m) => ({ href: m[1], label: m[2].replace(/<[^>]*>/g, '').trim() }))
  : [];
const labels = navLinks.map((l) => l.label);
const aboutIdx = labels.indexOf('About');
if (!navList) fail('header nav list not found');
else if (aboutIdx === -1) fail('header nav has no "About" link');
else if (labels.indexOf('Newsletter') === -1 || aboutIdx !== labels.indexOf('Newsletter') + 1) fail(`header nav "About" is not right after "Newsletter" (order: ${labels.join(', ')})`);
else if (!/^#./.test(navLinks[aboutIdx].href)) fail(`header nav "About" link should point to an in-page section, got "${navLinks[aboutIdx].href}"`);

// 13. header nav has an in-page 'Contact' link after 'Newsletter' that resolves to an existing id
const contactIdx = labels.indexOf('Contact');
const newsletterIdx = labels.indexOf('Newsletter');
if (!navList) fail('header nav list not found');
else if (contactIdx === -1) fail('header nav has no "Contact" link');
else if (newsletterIdx === -1 || contactIdx < newsletterIdx) fail(`header nav "Contact" is not after "Newsletter" (order: ${labels.join(', ')})`);
else if (!/^#./.test(navLinks[contactIdx].href)) fail(`header nav "Contact" link should point to an in-page section, got "${navLinks[contactIdx].href}"`);
else if (!ids.includes(navLinks[contactIdx].href.slice(1))) fail(`header nav "Contact" link ${navLinks[contactIdx].href} has no matching id`);

// 14. header Subscribe button is yellow, matching the hero "Read the report" button (.btn, var(--gold))
const css = (html.match(/<style>([\s\S]*?)<\/style>/i) || [])[1] || '';
const rootVars = Object.fromEntries([...((css.match(/:root\s*\{([^}]*)\}/) || [])[1] || '').matchAll(/(--[\w-]+)\s*:\s*([^;]+)/g)].map((m) => [m[1], m[2].trim()]));
const ruleBg = (selector) => {
  const rule = css.match(new RegExp(`(?:^|[}\\s])${selector.replace('.', '\\.')}\\s*\\{([^}]*)\\}`));
  const raw = rule && (rule[1].match(/background(?:-color)?\s*:\s*([^;]+)/) || [])[1];
  const v = raw && raw.trim().match(/^var\((--[\w-]+)\)$/);
  return ((v ? rootVars[v[1]] : raw) || '').trim().toLowerCase();
};
const btnBg = ruleBg('.btn');
const bellBg = ruleBg('.btn-bell') || btnBg;
const readReport = html.match(/<a\b[^>]*class=["']([^"']*)["'][^>]*>\s*Read the report\s*<\/a>/i);
if (!subscribe || !/class=["'][^"']*\bbtn-bell\b/i.test(subscribe[0])) fail('header Subscribe button has no btn-bell class');
else if (!readReport || readReport[1].trim() !== 'btn') fail('"Read the report" button (plain .btn) not found');
else if (btnBg !== '#ffd23f') fail(`.btn background is "${btnBg}", expected yellow (#ffd23f)`);
else if (bellBg !== btnBg) fail(`header Subscribe button background is "${bellBg}", expected yellow like "Read the report" (${btnBg})`);

// 15. header has an accessible inbox icon link right next to the Subscribe button
const inboxMatch = header && header[0].match(/<a\b[^>]*>(?:(?!<\/a>)[\s\S])*<svg\b[^>]*class=["'][^"']*\binbox\b(?:(?!<\/a>)[\s\S])*<\/a>/i);
const inbox = inboxMatch && inboxMatch[0];
const inboxOpen = inbox && inbox.match(/^<a\b[^>]*>/i)[0];
const inboxLabel = inboxOpen && ((inboxOpen.match(/\saria-label=["']([^"']*)["']/i) || [])[1] || '').trim();
const inboxText = inbox && inbox.replace(/<svg\b[\s\S]*?<\/svg>/gi, '').replace(/<[^>]*>/g, '').trim();
const inboxHref = inboxOpen && (inboxOpen.match(/\shref=["']([^"']*)["']/i) || [])[1];
const subscribeAt = subscribe ? header[0].indexOf(subscribe[0]) : -1;
const between = inbox && subscribeAt !== -1 && (inboxMatch.index < subscribeAt
  ? header[0].slice(inboxMatch.index + inbox.length, subscribeAt)
  : header[0].slice(subscribeAt + subscribe[0].length, inboxMatch.index));
if (!inbox) fail('header has no inbox icon next to Subscribe');
else if (!inboxLabel && !inboxText) fail('header inbox link has no accessible name (aria-label or visible text)');
else if (!/<svg\b[^>]*aria-hidden=["']true["']/i.test(inbox)) fail('header inbox link has no aria-hidden inbox icon');
else if (/Subscribe/i.test(inbox)) fail('header inbox link must not contain the text "Subscribe"');
else if (!inboxHref || !/^#./.test(inboxHref)) fail(`header inbox link should point to an in-page section, got "${inboxHref || ''}"`);
else if (!ids.includes(inboxHref.slice(1))) fail(`header inbox link ${inboxHref} has no matching id`);
else if (subscribeAt === -1) fail('header inbox link is not directly next to the Subscribe button (Subscribe not found)');
else if (/<a\b/i.test(between) || /<\/(?:div|nav|ul|li|header)>/i.test(between)) fail('header inbox link is not directly next to the Subscribe button');

// 16. section-head "see more" links jump to their own section, not to the top of the page
const secHeadLinks = [...html.matchAll(/<div class=["']sec-head["']>[\s\S]*?<a\b[^>]*href=["']([^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi)]
  .map((m) => ({ href: m[1], label: m[2].replace(/<[^>]*>/g, '').trim() }));
for (const [label, target] of [['All stories', '#latest'], ['Full table', '#table'], ['More', '#transfers']]) {
  const link = secHeadLinks.find((l) => l.label.replace(/\s*→$/, '') === label);
  if (!link) fail(`section "${label} →" link not found`);
  else if (link.href !== target) fail(`section "${label} →" link should point to ${target}, got "${link.href}"`);
  else if (!ids.includes(target.slice(1))) fail(`section "${label} →" link ${target} has no matching id`);
}

// 17. <head> declares a site icon (favicon) with a relative href to an existing file
const head = (html.match(/<head[\s>][\s\S]*?<\/head>/i) || [''])[0];
const iconLink = (head.match(/<link\b[^>]*>/gi) || []).find((tag) => {
  const rel = (tag.match(/\srel=["']([^"']*)["']/i) || [])[1] || '';
  return rel.toLowerCase().split(/\s+/).includes('icon');
});
const iconHref = iconLink && ((iconLink.match(/\shref=["']([^"']*)["']/i) || [])[1] || '').trim();
if (!iconLink) fail('<head> has no <link rel="icon"> (browsers fall back to a missing /favicon.ico)');
else if (!iconHref) fail('<head> icon link has no href');
else if (/^(?:[a-z][\w+.-]*:|\/)/i.test(iconHref)) fail(`<head> icon link href should be a relative path (works under a sub-path), got "${iconHref}"`);
else if (!fs.existsSync(path.join(root, decodeURIComponent(iconHref.split(/[?#]/)[0]).replace(/^\.\//, '')))) fail(`<head> icon link points to a missing file: ${iconHref}`);

// 18. footer has one 'Back to top ↑' link pointing at an id on <body> (or the first element inside it)
const footerBlock = (html.match(/<footer\b[\s\S]*?<\/footer>/i) || [])[0];
const toTopLinks = footerBlock
  ? [...footerBlock.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a>/gi)].filter((m) => /^Back to top\s*↑$/.test(m[2].replace(/<[^>]*>/g, '').trim()))
  : [];
const toTopHref = toTopLinks.length === 1 ? ((toTopLinks[0][1].match(/\shref=["']([^"']*)["']/i) || [])[1] || '').trim() : '';
const toTopId = /^#./.test(toTopHref) ? toTopHref.slice(1) : '';
const bodyOpenMatch = html.match(/<body\b[^>]*>/i);
const bodyOpen = bodyOpenMatch ? bodyOpenMatch[0] : '';
const firstInBody = bodyOpenMatch ? (html.slice(bodyOpenMatch.index + bodyOpen.length).match(/<[a-z][^>]*>/i) || [''])[0] : '';
const tagHasId = (tag, id) => ((tag.match(/\sid=["']([^"']*)["']/i) || [])[1] || '') === id;
if (!footerBlock) fail('page has no <footer>');
else if (toTopLinks.length === 0) fail('footer has no "Back to top ↑" link');
else if (toTopLinks.length > 1) fail(`footer has ${toTopLinks.length} "Back to top ↑" links, expected exactly one`);
else if (!toTopId) fail(`footer "Back to top ↑" link should point to an in-page id at the top of the page, got "${toTopHref}"`);
else if (!ids.includes(toTopId)) fail(`footer "Back to top ↑" link ${toTopHref} has no matching id`);
else if (!tagHasId(bodyOpen, toTopId) && !tagHasId(firstInBody, toTopId)) fail(`footer "Back to top ↑" link ${toTopHref} does not target the top of the page (id must be on <body> or its first element)`);

if (errors.length) {
  console.error(`✗ ${errors.length} problem(s):\n  - ${errors.join('\n  - ')}`);
  process.exit(1);
}
console.log(`✓ site checks passed (${refs.length} references, ${ids.length} ids)`);
