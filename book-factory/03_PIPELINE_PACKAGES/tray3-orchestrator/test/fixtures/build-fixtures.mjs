#!/usr/bin/env node
// Deterministic fixture generator for the Tray 3 end-to-end suite.
//   theme-packs/theme-e2e-specimen/  — derived from 02_THEME_PACKS/_template-theme-pack per its own
//                                      instruction ("copy theme.json and re-theme tokens"), adding the
//                                      assets the template lacks: SIL OFL font files + 6 CC0 cues.
//   curricula/*                      — raw uploads exactly as a teacher/publisher would drop them.
import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { zipSync, strToU8 } from 'fflate';
import { PNG } from 'pngjs';

const require = createRequire(import.meta.url);
const HERE = path.dirname(fileURLToPath(import.meta.url));
const TEMPLATE = '/book-factory/02_THEME_PACKS/_template-theme-pack';
const sha = (b) => createHash('sha256').update(b).digest('hex');
const write = (p, data) => { fs.mkdirSync(path.dirname(p), { recursive: true }); fs.writeFileSync(p, data); };

// ------------------------------------------------------------------ theme pack
function cueSvg(cue, outline) {
  const ink = outline ? '#000000' : '#1C1B1A';
  const body = outline ? 'none' : '#E8A33D';
  const belly = outline ? 'none' : '#F5F2EA';
  const accent = outline ? 'none' : '#2E7D5B';
  const sw = outline ? 7.5 : 9;
  const eye = (x) => outline ? `<circle cx="${x}" cy="228" r="16" fill="none" stroke="${ink}" stroke-width="${sw}"/>` : `<ellipse cx="${x}" cy="228" rx="17" ry="23" fill="${ink}"/>`;
  const mouths = {
    happy: '<path d="M196 300 Q256 352 316 300" fill="none" stroke-linecap="round"/>',
    thinking: '<path d="M210 312 L300 302" fill="none" stroke-linecap="round"/><path d="M330 330 q40 10 34 52 q-6 30 -44 26" fill="none"/><circle cx="380" cy="130" r="14"/><circle cx="410" cy="96" r="9"/>',
    celebrating: '<path d="M196 290 Q256 370 316 290 Z"/><path d="M110 210 L60 110 M402 210 L452 110" stroke-linecap="round"/>',
    explaining: '<path d="M206 304 Q256 330 306 304" fill="none" stroke-linecap="round"/><path d="M400 300 L478 250 M478 250 l-8 22 M478 250 l-24 -2" stroke-linecap="round"/>',
    warning: '<path d="M216 312 L296 312" fill="none" stroke-linecap="round"/><rect x="392" y="200" width="70" height="96" rx="20"/><path d="M256 70 L256 120 M256 140 L256 146" stroke-linecap="round"/>',
    badge_star: '<path d="M256 60 L286 150 L380 150 L304 206 L332 296 L256 242 L180 296 L208 206 L132 150 L226 150 Z"/>',
  };
  const isStar = cue === 'badge_star';
  const fig = isStar
    ? `<g stroke="${ink}" stroke-width="${sw}" stroke-linejoin="round" fill="${outline ? 'none' : '#E8A33D'}">${mouths.badge_star}</g><circle cx="256" cy="380" r="90" fill="${outline ? 'none' : '#1F4E79'}" stroke="${ink}" stroke-width="${sw}"/><path d="M216 380 L246 410 L300 350" fill="none" stroke="${outline ? ink : '#FFFFFF'}" stroke-width="${sw + 4}" stroke-linecap="round"/>`
    : `<circle cx="256" cy="270" r="180" fill="${body}" stroke="${ink}" stroke-width="${sw}"/><ellipse cx="256" cy="330" rx="104" ry="90" fill="${belly}" stroke="${outline ? ink : 'none'}" stroke-width="${sw}"/><path d="M120 140 L150 40 L210 110 Z M392 140 L362 40 L302 110 Z" fill="${accent}" stroke="${ink}" stroke-width="${sw}" stroke-linejoin="round"/>${eye(206)}${eye(306)}<g stroke="${ink}" stroke-width="${sw}" fill="${outline ? 'none' : ink}">${mouths[cue]}</g>`;
  return `<?xml version="1.0" encoding="UTF-8"?>\n<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512" width="512" height="512" role="img" aria-label="${cue}${outline ? ' (outline)' : ''}">\n  <title>${cue}${outline ? ' outline' : ''} — Book Factory E2E fixture (CC0-1.0)</title>\n  ${fig}\n</svg>\n`;
}

function buildTheme(root) {
  const dir = path.join(root, 'theme-packs', 'theme-e2e-specimen');
  fs.rmSync(dir, { recursive: true, force: true });
  for (const f of ['layouts/layout.html', 'layouts/paged.css', 'layouts/README.md', 'editions/full-colour.css', 'editions/ink-saving.css']) write(path.join(dir, f), fs.readFileSync(path.join(TEMPLATE, f)));
  const fontSrc = { 'Inter-400.woff2': '@fontsource/inter/files/inter-latin-400-normal.woff2', 'Inter-700.woff2': '@fontsource/inter/files/inter-latin-700-normal.woff2',
    'SourceSerif4-400.woff2': '@fontsource/source-serif-4/files/source-serif-4-latin-400-normal.woff2', 'SourceSerif4-700.woff2': '@fontsource/source-serif-4/files/source-serif-4-latin-700-normal.woff2',
    'JetBrainsMono-400.woff2': '@fontsource/jetbrains-mono/files/jetbrains-mono-latin-400-normal.woff2' };
  for (const [name, mod] of Object.entries(fontSrc)) write(path.join(dir, 'fonts', name), fs.readFileSync(require.resolve(mod)));
  const theme = JSON.parse(fs.readFileSync(path.join(TEMPLATE, 'theme.json'), 'utf8'));
  theme.theme_id = 'theme-e2e-specimen';
  theme.theme_name = 'E2E Specimen Theme Pack (derived from Template Neutral)';
  theme.description = 'Tray 3 end-to-end verification fixture. Derived from theme-template-neutral@1.0.0 with tokens unchanged; adds the assets the template ships without: SIL OFL 1.1 font files (fonts/) and six CC0-1.0 character cues with ink-saving outline variants (characters/). Not a production design.';
  const cm = JSON.parse(fs.readFileSync(path.join(TEMPLATE, 'character-manifest.json'), 'utf8'));
  cm.theme_id = 'theme-e2e-specimen';
  for (const cue of Object.keys(cm.cue_assets)) {
    const primary = Buffer.from(cueSvg(cue, false)); const outline = Buffer.from(cueSvg(cue, true));
    write(path.join(dir, 'characters', `${cue}.svg`), primary);
    write(path.join(dir, 'characters', `${cue}-outline.svg`), outline);
    Object.assign(cm.cue_assets[cue], { raster_fallback: null, bounding_box: { x: 60, y: 40, width: 392, height: 432 }, sha256: sha(primary), status: 'READY', license: 'CC0-1.0', source: 'Generated by tray3-orchestrator/test/fixtures/build-fixtures.mjs (Book Factory E2E fixture)' });
    theme.character_library[cue].bounding_box = { x: 60, y: 40, width: 392, height: 432 };
  }
  write(path.join(dir, 'theme.json'), JSON.stringify(theme, null, 2) + '\n');
  write(path.join(dir, 'character-manifest.json'), JSON.stringify(cm, null, 2) + '\n');
  write(path.join(dir, 'LICENSES.md'), '# theme-e2e-specimen licences\n\n| Asset | Licence | Source |\n|---|---|---|\n| fonts/Inter-*.woff2 | SIL OFL 1.1 | Inter (Rasmus Andersson) via @fontsource/inter 5.3.0 |\n| fonts/SourceSerif4-*.woff2 | SIL OFL 1.1 | Source Serif 4 (Adobe) via @fontsource/source-serif-4 5.3.1 |\n| fonts/JetBrainsMono-400.woff2 | SIL OFL 1.1 | JetBrains Mono via @fontsource/jetbrains-mono |\n| characters/*.svg | CC0-1.0 | Generated fixture art (build-fixtures.mjs) |\n| layouts/, editions/ | Template | Verbatim copies of _template-theme-pack v1.0.0 |\n');
  return dir;
}

// ------------------------------------------------------------------ figures
function fractionBars(width, height) {
  const png = new PNG({ width, height });
  const fill = (x0, y0, x1, y1, [r, g, b]) => { for (let y = y0; y < y1; y++) for (let x = x0; x < x1; x++) { const i = (y * width + x) * 4; png.data[i] = r; png.data[i + 1] = g; png.data[i + 2] = b; png.data[i + 3] = 255; } };
  fill(0, 0, width, height, [255, 255, 255]);
  const colors = [[31, 78, 121], [46, 125, 91], [232, 163, 61], [154, 92, 160], [200, 80, 70], [80, 150, 190]];
  const rows = [1, 2, 3, 4, 6, 8]; const pad = Math.round(width * 0.02); const rowH = Math.floor((height - pad * (rows.length + 1)) / rows.length); const line = Math.max(2, Math.round(width / 600));
  rows.forEach((n, ri) => {
    const y0 = pad + ri * (rowH + pad); const segW = (width - 2 * pad) / n;
    for (let k = 0; k < n; k++) {
      const x0 = Math.round(pad + k * segW); const x1 = Math.round(pad + (k + 1) * segW);
      fill(x0, y0, x1, y0 + rowH, [28, 27, 26]);
      const c = colors[ri % colors.length]; const tint = k % 2 ? 0.55 : 0.75;
      fill(x0 + line, y0 + line, x1 - line, y0 + rowH - line, c.map((v) => Math.round(v + (255 - v) * tint)));
    }
  });
  return PNG.sync.write(png);
}

// ------------------------------------------------------------------ DOCX
const xe = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
function buildDocx({ title, creator, body }) {
  const media = {}; let rid = 10;
  const paras = body.map((b) => {
    if (b.table) return `<w:tbl><w:tblPr><w:tblStyle w:val="TableGrid"/></w:tblPr>${b.table.map((r) => `<w:tr>${r.map((c) => `<w:tc><w:p><w:r><w:t xml:space="preserve">${xe(c)}</w:t></w:r></w:p></w:tc>`).join('')}</w:tr>`).join('')}</w:tbl>`;
    if (b.image) { const id = `rId${++rid}`; media[id] = b; return `<w:p><w:r><w:drawing><wp:inline distT="0" distB="0" distL="0" distR="0"><wp:extent cx="5486400" cy="2057400"/><wp:docPr id="${rid}" name="${xe(b.name)}"/><a:graphic xmlns:a="http://schemas.openxmlformats.org/drawingml/2006/main"><a:graphicData uri="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:pic xmlns:pic="http://schemas.openxmlformats.org/drawingml/2006/picture"><pic:nvPicPr><pic:cNvPr id="${rid}" name="${xe(b.name)}"/><pic:cNvPicPr/></pic:nvPicPr><pic:blipFill><a:blip r:embed="${id}"/></pic:blipFill><pic:spPr/></pic:pic></a:graphicData></a:graphic></wp:inline></w:drawing></w:r></w:p>`; }
    return `<w:p>${b.style ? `<w:pPr><w:pStyle w:val="${b.style}"/></w:pPr>` : ''}<w:r><w:t xml:space="preserve">${xe(b.text)}</w:t></w:r></w:p>`;
  }).join('\n');
  const doc = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:document xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships" xmlns:wp="http://schemas.openxmlformats.org/drawingml/2006/wordprocessingDrawing"><w:body>\n${paras}\n<w:sectPr><w:pgSz w:w="11906" w:h="16838"/></w:sectPr></w:body></w:document>`;
  const rels = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>${Object.entries(media).map(([id, m]) => `<Relationship Id="${id}" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/image" Target="media/${m.name}"/>`).join('')}</Relationships>`;
  const styles = `<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<w:styles xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">${['Heading1', 'Heading2', 'Heading3', 'ListParagraph', 'Quote', 'Caption', 'Subtitle'].map((s) => `<w:style w:type="paragraph" w:styleId="${s}"><w:name w:val="${s}"/></w:style>`).join('')}</w:styles>`;
  const files = {
    '[Content_Types].xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/><Default Extension="png" ContentType="image/png"/><Override PartName="/word/document.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.document.main+xml"/><Override PartName="/word/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.wordprocessingml.styles+xml"/><Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>`),
    '_rels/.rels': strToU8('<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships"><Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="word/document.xml"/><Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>'),
    'word/document.xml': strToU8(doc), 'word/_rels/document.xml.rels': strToU8(rels), 'word/styles.xml': strToU8(styles),
    'docProps/core.xml': strToU8(`<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:title>${xe(title)}</dc:title><dc:creator>${xe(creator)}</dc:creator></cp:coreProperties>`),
  };
  for (const m of Object.values(media)) files[`word/media/${m.name}`] = new Uint8Array(m.image);
  return Buffer.from(zipSync(files, { level: 6, mtime: new Date('2026-11-30T00:00:00Z') }));
}

// ------------------------------------------------------------------ curriculum content
const H1 = (text) => ({ style: 'Heading1', text });
const H2 = (text) => ({ style: 'Heading2', text });
const H3 = (text) => ({ style: 'Heading3', text });
const P = (text) => ({ text });
const LI = (text) => ({ style: 'ListParagraph', text });
const Q = (text) => ({ style: 'Quote', text });
const CAP = (text) => ({ style: 'Caption', text });

function fractionsWorkbook({ defects = false } = {}) {
  const fig = { image: fractionBars(defects ? 1200 : 2400, defects ? 450 : 900), name: 'fraction-bars.png' };
  return [
    P('Subtitle: A hands-on workbook for curious young mathematicians'),
    P('Author: Amara Okafor'),
    P('Publisher: Polybees Learning Press'),
    H1('What Is a Fraction?'),
    H2('Equal Parts of a Whole'),
    P('Imagine you have one chocolate bar and a friend asks to share it. If you snap the bar into two pieces that are exactly the same size, each of you gets one half. Mathematicians call each of those equal pieces a fraction of the whole bar. The most important word in that sentence is equal: if one piece is bigger than the other, the pieces are not halves at all.'),
    P('A whole can be anything we choose to share: a pizza, a ribbon, a garden bed, a bag of marbles or even an hour of time. Before we name any fraction we must agree on what the whole is. A half of a small cookie and a half of a giant cookie are both one half, yet they are not the same amount of cookie. Always ask yourself, "A fraction of what?"'),
    Q('Tip: Fold a strip of paper in half, then in half again. Open it up and count the equal parts you made. Folding is a quick way to check that parts really are equal.'),
    P('When we cut a shape into equal parts, the number of parts tells us the name of each part. Two equal parts are halves, three equal parts are thirds, four equal parts are quarters or fourths, six equal parts are sixths and eight equal parts are eighths. Notice that the more equal parts we make, the smaller each part becomes.'),
    fig,
    CAP('Figure 1.1 — Fraction bars: one whole split into halves, thirds, quarters, sixths and eighths'),
    P('Look carefully at the fraction bars above. Every row is exactly the same length because every row shows the same whole. The top row is not cut at all. The next row is cut into two equal parts, so each part is one half. Run your finger along the rows and say the name of one part out loud each time.'),
    H2('Naming Fractions'),
    P('We write a fraction with two numbers, one above the other, separated by a short line. The bottom number is the denominator. It tells us how many equal parts the whole has been divided into. The top number is the numerator. It tells us how many of those equal parts we are talking about. In the fraction three quarters, the denominator is four and the numerator is three.'),
    P('Here is a helpful way to remember which is which: the denominator is down below, and the numerator counts the number of parts we take. When you read a fraction aloud you say the numerator first, then the name of the parts, so 2/5 is read as "two fifths" and 5/8 is read as "five eighths".'),
    CAP('Table 1.1 — Reading and writing common fractions'),
    { table: [['Fraction', 'In words', 'Parts in the whole', 'Parts taken'], ['1/2', 'one half', '2', '1'], ['1/3', 'one third', '3', '1'], ['3/4', 'three quarters', '4', '3'], ['2/6', 'two sixths', '6', '2'], ['5/8', 'five eighths', '8', '5']] },
    P('Fractions can also describe groups of objects. If a basket holds four apples and one of them is green, then one quarter of the apples are green. The whole is the group of four apples, each apple is one equal part, and the green apple is one of those parts. Thinking about groups this way helps us use fractions when sharing sweets, stickers or players on a team.'),
    ...(defects ? [P('Teacher resource code for the printable answer sheet: FRACTIONSTRIPACTIVITYWORKSHEETFRACTIONSTRIPACTIVITYWORKSHEETFRACTIONSTRIPACTIVITY')] : []),
    H3('Exercise 1: Name the Fraction'),
    P('Write the fraction for each description. Use a numerator and a denominator.'),
    LI('A pizza is cut into 4 equal slices and you eat 1 slice. What fraction did you eat? ____'),
    LI('A ribbon is cut into 3 equal pieces. What fraction is 2 of the pieces? ____'),
    LI('A garden is split into 6 equal beds and 5 are planted. What fraction is planted? ____'),
    LI('A clock face is divided into 2 equal halves. What fraction is one half? ____'),
    LI('A bag has 8 marbles and 3 are blue. What fraction of the marbles are blue? ____'),
    LI('Shade 3 of the 4 equal parts of a square and write the fraction you shaded.'),
    H1('Comparing Fractions'),
    H2('Same Denominator, Different Numerators'),
    P('When two fractions have the same denominator, their wholes are cut into the same number of equal parts. That makes comparing them simple: the fraction with more parts is the larger fraction. Three eighths is greater than two eighths because three pieces of the same size are more than two pieces of that size.'),
    P('You can picture this with a chocolate bar that has eight squares. If Leila eats three squares and Tom eats two squares, Leila has eaten more chocolate. We write 3/8 > 2/8 and read it as "three eighths is greater than two eighths". The symbol always opens towards the bigger amount, just like a hungry crocodile.'),
    P('The same idea works for any denominator. Five sixths is greater than one sixth, and four quarters makes a complete whole. When the numerator and denominator are equal, the fraction is the same as one whole, because we have taken every equal part.'),
    H2('Unit Fractions'),
    P('A unit fraction has a numerator of one, such as 1/2, 1/3, 1/4 or 1/10. Each unit fraction is a single equal part of a whole. Comparing unit fractions surprises many learners at first, because the fraction with the bigger denominator is actually the smaller fraction. Sharing a cake between ten people gives each person a much smaller slice than sharing it between two.'),
    Q('Warning: A bigger denominator does not mean a bigger fraction. One tenth of a cake is far less than one half of the same cake, even though ten is a bigger number than two.'),
    P('Line up the fraction bars again and find one half, one quarter and one eighth. One half is the longest piece, one quarter is half as long as one half, and one eighth is half as long again. Each time the denominator doubles, the size of a unit fraction is cut in half. Spotting this pattern is a powerful thinking tool.'),
    H3('Exercise 2: Greater or Smaller?'),
    P('Write >, < or = in each space to compare the fractions.'),
    LI('3/8 ____ 5/8'),
    LI('1/4 ____ 1/2'),
    LI('2/3 ____ 2/3'),
    LI('1/10 ____ 1/5'),
    LI('4/6 ____ 1/6'),
    LI('7/8 ____ 1/8'),
    H3('Practice 3: Order the Fractions'),
    P('Write each set of fractions in order from smallest to largest.'),
    LI('1/2, 1/8, 1/4 ____'),
    LI('3/5, 1/5, 4/5 ____'),
    LI('1/3, 1/6, 1/2 ____'),
    LI('2/8, 6/8, 4/8 ____'),
    H1('Fractions on a Number Line'),
    H2('Marking Halves and Quarters'),
    P('A number line helps us see that fractions are numbers, just like 1, 2 and 3. Draw a line and mark 0 at one end and 1 at the other. The space between 0 and 1 is our whole. To show halves, split that space into two equal jumps and mark the middle point as 1/2. Every fraction now has its own exact place on the line.'),
    P('To show quarters, split each half into two equal jumps. The marks now read 0, 1/4, 2/4, 3/4 and 4/4. Notice that 2/4 sits exactly where 1/2 was. Two quarters and one half are different names for the same point on the number line, and the same amount of any whole.'),
    P('Number lines can keep going past one. After 4/4 we reach 1, and the next quarter mark is 5/4, which is one whole and one quarter. Builders, bakers and scientists use marks like these on rulers, measuring jugs and thermometers every day, so practising them now is practising real-world measuring.'),
    H2('Equivalent Fractions'),
    P('Fractions that name the same amount are called equivalent fractions. We found that 1/2 and 2/4 are equivalent because they land on the same point of the number line. If we split every quarter into two equal parts we get eighths, and 4/8 lands on that same point too. Equivalent fractions look different but are worth exactly the same.'),
    CAP('Table 3.1 — Families of equivalent fractions'),
    { table: [['One half', 'One third', 'One quarter'], ['1/2', '1/3', '1/4'], ['2/4', '2/6', '2/8'], ['3/6', '3/9', '3/12'], ['4/8', '4/12', '4/16']] },
    P('A quick way to make an equivalent fraction is to multiply the numerator and the denominator by the same number. Multiplying both parts of 1/3 by two gives 2/6. The whole is cut into twice as many parts, and we take twice as many of them, so the amount does not change at all.'),
    H3('Exercise 4: Number Line Detective'),
    P('Use a number line from 0 to 1 to answer each question.'),
    LI('Which fraction is exactly halfway between 0 and 1? ____'),
    LI('Draw a number line and mark 1/4, 2/4 and 3/4 on it.'),
    LI('Write an equivalent fraction for 1/2 with a denominator of 8. ____'),
    LI('Is 3/4 closer to 0 or to 1? ____'),
    LI('Write an equivalent fraction for 2/3 with a denominator of 6. ____'),
    H1('Fractions in Everyday Life'),
    H2('Sharing Food Fairly'),
    P('Fractions help us share fairly. When a family of four shares two pizzas, each person can have half of a pizza, which is the same as two quarters. When a class of twenty-four children shares out tasks for a garden project, a third of the class might water the plants, a third might dig and a third might plant new seeds. That is eight children in each group.'),
    P('Fair sharing always starts with equal parts. Before you cut a cake, count the people who will share it, then cut the cake into that many equal slices. If more friends arrive, each slice must become smaller, because the same whole is now shared among more people. This is the same idea as the unit fractions you compared earlier.'),
    Q('Example: Six friends share three sandwiches equally. Each sandwich is cut in half, giving six halves, so each friend gets one half of a sandwich.'),
    H2('Measuring and Cooking'),
    P('Recipes are full of fractions. A recipe might ask for half a cup of milk, a quarter of a teaspoon of salt or three quarters of a cup of flour. Measuring cups and spoons are marked with these fractions so that cooks can measure accurately. If you double a recipe, you double every fraction too, so half a cup becomes a whole cup.'),
    P('Time is measured in fractions as well. Half an hour is thirty minutes, and a quarter of an hour is fifteen minutes. When the minute hand moves from the twelve to the three, a quarter of an hour has passed. When it reaches the six, half an hour has passed. Reading a clock is a fraction skill you already use.'),
    Q('Key concept: A fraction is a number that describes equal parts of a whole. The denominator names the parts and the numerator counts them.'),
    H3('Activity 5: Fractions Around Me'),
    P('Look around your home or classroom to complete these tasks.'),
    LI('Draw a pizza cut into 8 equal slices and shade 3/8 of it.'),
    LI('Draw a measuring cup filled to the 1/2 mark.'),
    LI('Draw a clock showing a quarter past three.'),
    LI('Write down one place you saw a fraction this week. ____'),
    H1('Review and Assessment'),
    H2('Putting It All Together'),
    P('You have learned that a fraction describes equal parts of a whole, that the denominator names the parts and the numerator counts them, and that fractions have exact places on the number line. You can compare fractions that share a denominator, order unit fractions and find equivalent fractions by multiplying the top and bottom by the same number.'),
    P('Before you start the final challenge, look back through the chapters and find one example you found tricky. Explain it to a friend or family member using a drawing. Teaching someone else is one of the best ways to make sure you really understand an idea, and it helps you notice anything you would like to practise again.'),
    H3('Challenge 6: Fraction Check-Up'),
    P('Answer each question. Show your thinking with a drawing if it helps.'),
    LI('What is the denominator in the fraction 5/6? ____'),
    LI('Which is greater, 1/3 or 1/8? ____'),
    LI('Write two fractions equivalent to 1/2. ____'),
    LI('A cake is cut into 8 equal slices and 6 are eaten. What fraction is left? ____'),
    LI('Draw a number line and mark 0, 1/2 and 1 on it.'),
    LI('Four friends share 2 pizzas equally. How much pizza does each friend get? ____'),
  ];
}

const ANSWERS = `exercise,item,answer
1,1,1/4
1,2,2/3
1,3,5/6
1,4,1/2
1,5,3/8
1,6,3/4 shaded
2,1,<
2,2,<
2,3,=
2,4,<
2,5,>
2,6,>
3,1,"1/8, 1/4, 1/2"
3,2,"1/5, 3/5, 4/5"
3,3,"1/6, 1/3, 1/2"
3,4,"2/8, 4/8, 6/8"
4,1,1/2
4,2,"Marks at 1/4, 2/4 and 3/4"
4,3,4/8
4,4,1
4,5,4/6
5,1,3 of 8 slices shaded
5,2,Cup filled to the 1/2 mark
5,3,Clock showing 3:15
5,4,Answers will vary
6,1,6
6,2,1/3
6,3,"2/4, 4/8"
6,4,2/8 (or 1/4)
6,5,"Marks at 0, 1/2 and 1"
6,6,1/2 of a pizza
`;

// ------------------------------------------------------------------ generated long-form curricula (Markdown)
function rng(seed) { let a = seed >>> 0; return () => { a = (a + 0x6D2B79F5) >>> 0; let t = a; t = Math.imul(t ^ (t >>> 15), t | 1); t ^= t + Math.imul(t ^ (t >>> 7), t | 61); return ((t ^ (t >>> 14)) >>> 0) / 4294967296; }; }
function generatedBook({ title, subject, topics, sectionsPer, parasPer, seed, exerciseEvery = 1 }) {
  const r = rng(seed);
  const pick = (a) => a[Math.floor(r() * a.length)];
  const verbs = ['explains', 'shows', 'reveals', 'demonstrates', 'suggests', 'illustrates', 'confirms'];
  const things = ['patterns', 'processes', 'measurements', 'observations', 'records', 'models', 'experiments', 'maps', 'samples'];
  const adj = ['careful', 'repeated', 'long-term', 'local', 'large-scale', 'simple', 'detailed', 'seasonal'];
  const out = [`# ${topics[0]}`];
  const lines = [`Subtitle: A ${subject} course reader`, '', 'Author: Book Factory Stress Suite', '', 'Publisher: Polybees Learning Press', ''];
  let ex = 0;
  topics.forEach((topic, ti) => {
    if (ti > 0) lines.push(`# ${topic}`, '');
    else lines.push(`# ${topic}`, '');
    for (let s = 1; s <= sectionsPer; s++) {
      lines.push(`## ${topic}: Part ${s}`, '');
      for (let p = 0; p < parasPer; p++) {
        const n = Math.floor(r() * 900) + 100;
        lines.push(`Study ${ti + 1}.${s}.${p + 1}: ${pick(adj)[0].toUpperCase() + pick(adj).slice(1)} work on ${topic.toLowerCase()} ${pick(verbs)} how ${pick(things)} change across ${n} cases. Learners compare ${pick(adj)} ${pick(things)} with earlier ${pick(things)}, record what stays the same and explain what differs. A ${pick(adj)} approach ${pick(verbs)} that evidence gathered over ${Math.floor(r() * 40) + 2} weeks is easier to trust than a single reading, especially when ${pick(things)} disagree. Discussing results with a partner helps everyone notice mistakes and improve the next investigation.`, '');
      }
      if (s === 1 && ti % 3 === 0) lines.push(`> Tip: Keep a notebook for ${topic.toLowerCase()} and date every entry so that you can compare observations later.`, '');
      if (s === 2 && ti % 4 === 1) lines.push(`| Measure | Week 1 | Week 2 | Week 3 |`, `|---|---|---|---|`, `| Reading A | ${Math.floor(r() * 99)} | ${Math.floor(r() * 99)} | ${Math.floor(r() * 99)} |`, `| Reading B | ${Math.floor(r() * 99)} | ${Math.floor(r() * 99)} | ${Math.floor(r() * 99)} |`, '');
    }
    if (exerciseEvery && ti % exerciseEvery === 0) {
      ex++;
      lines.push(`### Exercise ${ex}: Check Your Understanding`, '', 'Answer each question in a full sentence.', '');
      for (let q = 1; q <= 3; q++) lines.push(`- Question ${q} about ${topic.toLowerCase()}: what changed between the first and last observation? ____`);
      lines.push('');
    }
  });
  return { md: lines.join('\n'), exercises: ex };
}

function booklet() {
  return `Subtitle: Trace, colour and count!

Author: Book Factory Stress Suite

Publisher: Polybees Learning Press

# Circles and Squares

## Finding Circles

A circle is round like a ball, a coin or the sun. It has no corners and no straight sides. Look around the room and point to three round things you can see.

> Tip: Use your finger to trace around a cup. The path your finger makes is a circle.

### Activity 1: Circle Hunt

Find and draw the round shapes.

- Draw a circle as big as your hand.
- Draw three small circles in a row.
- Colour the biggest circle red.

## Finding Squares

A square has four straight sides that are all the same length and four corners. Windows, tiles and some crackers are squares.

### Activity 2: Square Builder

Use straight lines to make squares.

- Draw a square with a ruler.
- Draw a square inside a bigger square.

# Triangles and Rectangles

## Three Sides

A triangle has three straight sides and three corners. Roofs, slices of pizza and road signs can be triangles.

### Activity 3: Triangle Hats

- Draw a triangle hat on a smiling face.
- Colour two triangles yellow.

## Long and Short Sides

A rectangle has four straight sides and four corners. Two sides are long and two sides are short, like a door or a book.

# Shapes Everywhere

## Shape Pictures

We can build pictures with shapes. A house can be a square with a triangle roof, and a train can be rectangles with circle wheels.

### Activity 4: Shape Town

- Draw a house using a square and a triangle.
- Draw a train with rectangles and circles.
- Count the shapes in your drawing. ____
`;
}

// ------------------------------------------------------------------ main
function main() {
  const root = HERE;
  buildTheme(root);
  const cur = path.join(root, 'curricula');
  fs.rmSync(cur, { recursive: true, force: true });
  const hintsBase = { language: 'en-GB', target_group: 'primary-lower', trim_hint: 'A4', theme_pack_hint: 'theme-e2e-specimen' };
  write(path.join(cur, 'grade3-fractions', 'Grade3_Fractions_Workbook.docx'), buildDocx({ title: 'Fractions Around Us', creator: 'Amara Okafor', body: fractionsWorkbook() }));
  write(path.join(cur, 'grade3-fractions', 'answers.csv'), ANSWERS);
  write(path.join(cur, 'grade3-fractions', 'ingest-hints.json'), JSON.stringify({ title_hint: 'Fractions Around Us — Grade 3 Workbook', ...hintsBase, priority: 'high' }, null, 2) + '\n');
  write(path.join(cur, 'grade3-fractions-defects', 'Grade3_Fractions_Workbook_v2.docx'), buildDocx({ title: 'Fractions Around Us (draft 2)', creator: 'Amara Okafor', body: fractionsWorkbook({ defects: true }) }));
  write(path.join(cur, 'grade3-fractions-defects', 'answers.csv'), ANSWERS);
  write(path.join(cur, 'grade3-fractions-defects', 'ingest-hints.json'), JSON.stringify({ title_hint: 'Fractions Around Us — Grade 3 Workbook (Draft 2)', ...hintsBase, priority: 'normal' }, null, 2) + '\n');
  write(path.join(cur, 'grade3-fractions-template-theme', 'Grade3_Fractions_Workbook.docx'), buildDocx({ title: 'Fractions Around Us', creator: 'Amara Okafor', body: fractionsWorkbook() }));
  write(path.join(cur, 'grade3-fractions-template-theme', 'answers.csv'), ANSWERS);
  write(path.join(cur, 'grade3-fractions-template-theme', 'ingest-hints.json'), JSON.stringify({ title_hint: 'Fractions Around Us — Template Theme Probe', ...hintsBase, theme_pack_hint: 'theme-template-neutral', priority: 'low' }, null, 2) + '\n');
  write(path.join(cur, 'activity-booklet-a5', 'My_First_Shapes.md'), booklet());
  write(path.join(cur, 'activity-booklet-a5', 'ingest-hints.json'), JSON.stringify({ title_hint: 'My First Shapes Activity Booklet', language: 'en-GB', target_group: 'preschool', trim_hint: 'A5', theme_pack_hint: 'theme-e2e-specimen', priority: 'rush' }, null, 2) + '\n');
  const sci = ['Rocks and Minerals', 'Soil and Sediment', 'Weathering', 'Erosion by Water', 'Glaciers', 'Volcanoes', 'Earthquakes', 'Plate Tectonics', 'The Water Cycle', 'Weather Systems', 'Climate Zones', 'Oceans and Tides', 'Fossils', 'Earth in Space'];
  const t1 = generatedBook({ title: 'Foundations of Earth Science', subject: 'earth science', topics: sci, sectionsPer: 4, parasPer: 13, seed: 120 });
  write(path.join(cur, 'textbook-letter-120', 'Foundations_of_Earth_Science.md'), t1.md);
  write(path.join(cur, 'textbook-letter-120', 'ingest-hints.json'), JSON.stringify({ title_hint: 'Foundations of Earth Science', language: 'en-US', target_group: 'general', trim_hint: 'Letter', theme_pack_hint: 'theme-e2e-specimen', priority: 'normal' }, null, 2) + '\n');
  const eras = Array.from({ length: 40 }, (_, i) => `Era ${String(i + 1).padStart(2, '0')} ${['Rivers', 'Cities', 'Empires', 'Trade', 'Ideas', 'Science', 'Industry', 'Nations'][i % 8]}`);
  const t2 = generatedBook({ title: 'A Survey of World History', subject: 'world history', topics: eras, sectionsPer: 4, parasPer: 15, seed: 320, exerciseEvery: 2 });
  write(path.join(cur, 'textbook-a4-320', 'World_History_Survey.md'), t2.md);
  write(path.join(cur, 'textbook-a4-320', 'ingest-hints.json'), JSON.stringify({ title_hint: 'A Survey of World History', language: 'en-GB', target_group: 'general', trim_hint: 'A4', theme_pack_hint: 'theme-e2e-specimen', priority: 'low' }, null, 2) + '\n');
  for (const d of fs.readdirSync(cur)) process.stdout.write(`${d}: ${fs.readdirSync(path.join(cur, d)).join(', ')}\n`);
}
main();
