import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildLiturgyHourDownloadHtml,
  buildLiturgyHourPdf,
  buildReadingsPdf,
  buildRitualDownloadHtml,
  buildRitualOriginalPdfProxyUrl,
  buildRitualPdf,
  escapeHtml,
  sanitizeFilenameSlug,
  sanitizePdfText,
} from './downloadHelper';
import { buildDailyLiturgyBundle, buildEuchologyForDay, buildHourPreparation } from './liturgyEngine';

test('sanitizeFilenameSlug produces clean lowercase ASCII filename slugs', () => {
  assert.equal(sanitizeFilenameSlug('La Confirmación — Rito!'), 'la-confirmacion-rito');
  assert.equal(sanitizeFilenameSlug('Unción de los Enfermos'), 'uncion-de-los-enfermos');
});

test('escapeHtml neutralizes HTML special characters safely', () => {
  assert.equal(escapeHtml('<script>"alert"</script>'), '&lt;script&gt;&quot;alert&quot;&lt;/script&gt;');
});

test('buildRitualDownloadHtml creates self-contained HTML with red rubrics and Verbum Daily header', () => {
  const html = buildRitualDownloadHtml({
    id: 'test-ritual',
    title: 'La Confirmación',
    category: 'Sacramentos',
    url: 'https://liturgiapapal.org/index.php/manual-de-liturgia/sacramentos/876-la-confirmacion.html',
    sourceName: 'Liturgia Papal (liturgiapapal.org)',
    sections: [
      {
        rubricHeading: 'Rito de la crismación',
        paragraphs: ['1. El obispo extiende las manos sobre los confirmandos.', 'Texto completo del rito.'],
      },
    ],
  });
  assert.match(html, /<!doctype html>/i);
  assert.match(html, /Verbum Daily · Rituale Romanum · Sacramentos/);
  assert.match(html, /<h1>La Confirmación<\/h1>/);
  assert.match(html, /<h2 class="rubric">Rito de la crismación<\/h2>/);
  assert.match(html, /<span class="num">1\.<\/span>/);
});

test('buildLiturgyHourDownloadHtml outputs complete canonical hour content and custom notes', () => {
  const bundle = buildDailyLiturgyBundle('2026-12-18');
  const euchology = buildEuchologyForDay(bundle.day, 'feria');
  const hourPrep = buildHourPreparation(bundle.day, 'laudes', 'feria', euchology);
  const html = buildLiturgyHourDownloadHtml(
    bundle.day,
    'Feria',
    hourPrep,
    ['Por la Iglesia universal.'],
    'Recordar oración por las vocaciones.'
  );
  assert.match(html, /Verbum Daily · Liturgia de las Horas/);
  assert.match(html, /Laudes/);
  assert.match(html, /Salmodia y Antífonas/);
  assert.match(html, /Por la Iglesia universal\./);
  assert.match(html, /Recordar oración por las vocaciones\./);
});

test('sanitizePdfText preserves Spanish characters and normalizes unsupported punctuation', () => {
  assert.equal(
    sanitizePdfText('«Oración» del Niño — “Amén”…'),
    '«Oración» del Niño — "Amén"...'
  );
});

test('buildRitualPdf and buildLiturgyHourPdf generate valid binary PDFs with %PDF- magic header', () => {
  const ritualPdf = buildRitualPdf({
    id: 'test-pdf',
    title: 'Ritual del Matrimonio',
    category: 'Libros y Rituales',
    url: 'https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/1032-ritual-del-matrimonio.html',
    sourceName: 'Liturgia Papal (liturgiapapal.org)',
    sections: [
      {
        rubricHeading: 'Rito del consentimiento',
        paragraphs: ['1. El sacerdote interroga a los contrayentes.', 'V/. Oremos.'],
      },
    ],
  });
  const ritualBytes = Buffer.from(ritualPdf.output('arraybuffer'));
  assert.equal(ritualBytes.subarray(0, 5).toString('ascii'), '%PDF-');
  assert.ok(ritualBytes.length > 1000);

  const bundle = buildDailyLiturgyBundle('2026-12-18');
  const euchology = buildEuchologyForDay(bundle.day, 'feria');
  const hourPrep = buildHourPreparation(bundle.day, 'laudes', 'feria', euchology);
  const hourPdf = buildLiturgyHourPdf(bundle.day, 'Feria', hourPrep, ['Por los obispos.'], 'Nota pastoral.');
  const hourBytes = Buffer.from(hourPdf.output('arraybuffer'));
  assert.equal(hourBytes.subarray(0, 5).toString('ascii'), '%PDF-');
  assert.ok(hourBytes.length > 2000);
});

test('buildRitualOriginalPdfProxyUrl creates safe relative proxy URL', () => {
  const proxyUrl = buildRitualOriginalPdfProxyUrl(
    'https://liturgiapapal.org/attachments/article/1031/Praenotanda.pdf',
    'Ritual del Matrimonio — Introducción'
  );
  assert.equal(
    proxyUrl,
    '/api/rituales/pdf?url=https%3A%2F%2Fliturgiapapal.org%2Fattachments%2Farticle%2F1031%2FPraenotanda.pdf&filename=ritual-del-matrimonio-introduccion'
  );
});

test('buildReadingsPdf generates valid binary PDF with %PDF- magic header and honors toggles', () => {
  const bundle = buildDailyLiturgyBundle('2026-12-23');
  const fullPdf = buildReadingsPdf(bundle.day, bundle.readingsFeria, {
    sourceName: 'CEM · Appostolica',
    sourceUrl: 'https://arquidiocesisgdl.org/lectura_dia23.php',
  });
  const fullBytes = Buffer.from(fullPdf.output('arraybuffer'));
  assert.equal(fullBytes.subarray(0, 5).toString('ascii'), '%PDF-');
  assert.ok(fullBytes.length > 1200);

  const gospelOnlyPdf = buildReadingsPdf(bundle.day, bundle.readingsFeria, {
    includePrimera: false,
    includeSalmo: false,
    includeSegunda: false,
    includeEvangelio: true,
  });
  const gospelOnlyBytes = Buffer.from(gospelOnlyPdf.output('arraybuffer'));
  assert.equal(gospelOnlyBytes.subarray(0, 5).toString('ascii'), '%PDF-');
  assert.ok(gospelOnlyBytes.length < fullBytes.length);
});
