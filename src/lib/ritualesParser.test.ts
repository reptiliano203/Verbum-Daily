import test from 'node:test';
import assert from 'node:assert/strict';
import {
  filterAndGroupRituals,
  isSafeLiturgiaPapalPdfUrl,
  isSafeLiturgiaPapalUrl,
  normalizeSearchText,
  parseLiturgiaPapalCategoryList,
  parseLiturgiaPapalRitualArticle,
} from './ritualesParser';
import type { RitualSummary } from '../types/liturgy';

test('isSafeLiturgiaPapalUrl strictly allows liturgiapapal.org URLs only', () => {
  assert.equal(
    isSafeLiturgiaPapalUrl('/index.php/manual-de-liturgia/sacramentos/771-el-bautismo-de-niños.html'),
    'https://liturgiapapal.org/index.php/manual-de-liturgia/sacramentos/771-el-bautismo-de-ni%C3%B1os.html'
  );
  assert.equal(isSafeLiturgiaPapalUrl('https://evil.example.com/phishing'), undefined);
});

test('parseLiturgiaPapalCategoryList extracts unique ritual articles cleanly', () => {
  const html = `
    <main>
      <a href="/index.php/manual-de-liturgia/sacramentos/771-el-bautismo-de-niños.html">El Bautismo de niños</a>
      <a href="/index.php/manual-de-liturgia/sacramentos/876-la-confirmación.html">La Confirmación</a>
      <a href="/index.php/celebraciones-liturgicas/celebraciones-presididas-por-el-papa/2025-may-dic.html">2025</a>
    </main>
  `;
  const items = parseLiturgiaPapalCategoryList(html, 'Sacramentos');
  assert.equal(items.length, 2);
  assert.equal(items[0].title, 'El Bautismo de niños');
  assert.equal(items[1].category, 'Sacramentos');
});

test('parseLiturgiaPapalRitualArticle extracts rubric headings, paragraphs, and ritual image', () => {
  const html = `
    <html>
      <head><title>El Bautismo de niños</title></head>
      <body>
        <div class="com-content-article__body">
          <p><img src="/images/bautizoNinos.jpg" alt="Bautismo" /></p>
          <p>El ministro ordinario del Bautismo es el obispo, el presbítero y el diácono.</p>
          <p><span style="color: red; font-size: 24pt;">Rito de acogida</span></p>
          <p>El Bautismo de los niños comienza en la puerta de la iglesia.</p>
        </div>
        <dl class="article-info"></dl>
      </body>
    </html>
  `;
  const detail = parseLiturgiaPapalRitualArticle(
    html,
    'https://liturgiapapal.org/index.php/manual-de-liturgia/sacramentos/771-el-bautismo-de-ni%C3%B1os.html',
    'Sacramentos'
  );
  assert.ok(detail);
  assert.equal(detail.title, 'El Bautismo de niños');
  assert.equal(detail.imageUrl, 'https://liturgiapapal.org/images/bautizoNinos.jpg');
  assert.equal(detail.sections.length, 2);
  assert.equal(detail.sections[1].rubricHeading, 'Rito de acogida');
  assert.match(detail.sections[1].paragraphs[0], /puerta de la iglesia/i);
});

test('parseLiturgiaPapalRitualArticle strips trailing jsd-showcase related cards', () => {
  const html = `
    <html>
      <head><title>La Confirmación - Liturgia Papal</title></head>
      <body>
        <div class="com-content-article__body">
          <p>La Confirmación es el sacramento que imprime carácter.</p>
          <div id="jsd-showcase-744" class="jsd-showcase">
            <h2 class="jsd-section-heading__title">Sacramentos</h2>
            <article class="jsd-library-card">
              <h3 class="jsd-library-card__title">La antigua consagración de la patena y el cáliz</h3>
            </article>
          </div>
        </div>
      </body>
    </html>
  `;
  const detail = parseLiturgiaPapalRitualArticle(
    html,
    'https://liturgiapapal.org/index.php/manual-de-liturgia/sacramentos/876-la-confirmaci%C3%B3n.html',
    'Sacramentos'
  );
  assert.ok(detail);
  assert.equal(detail.title, 'La Confirmación');
  assert.equal(detail.sections.length, 1);
  assert.equal(detail.sections[0].rubricHeading, undefined);
});

test('isSafeLiturgiaPapalPdfUrl and parseLiturgiaPapalRitualArticle extract only article body PDFs', () => {
  assert.equal(
    isSafeLiturgiaPapalPdfUrl('http://liturgiapapal.org/attachments/article/668/Directorio.pdf'),
    'https://liturgiapapal.org/attachments/article/668/Directorio.pdf'
  );
  assert.equal(isSafeLiturgiaPapalPdfUrl('https://evil.example.com/a.pdf'), undefined);
  assert.equal(isSafeLiturgiaPapalPdfUrl('https://liturgiapapal.org/index.php/foo.html'), undefined);

  const html = `
    <html>
      <head><title>Ritual del Matrimonio</title></head>
      <body>
        <div class="com-content-article__body">
          <p><a href="/attachments/article/1031/Praenotanda.pdf">Introducci&oacute;n general</a></p>
          <p><a href="/attachments/article/1031/En%20Misa.pdf">Cap&iacute;tulo I. En la Misa</a></p>
          <p><a href="https://evil.example.com/mal.pdf">No permitido</a></p>
          <div class="jsd-showcase">
            <a href="https://liturgiapapal.org/attachments/article/1076/Indulgencias.pdf">Footer PDF</a>
          </div>
        </div>
      </body>
    </html>
  `;
  const detail = parseLiturgiaPapalRitualArticle(
    html,
    'https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/1032-ritual-del-matrimonio.html',
    'Libros y Rituales'
  );
  assert.ok(detail);
  assert.equal(detail.pdfAttachments?.length, 2);
  assert.deepEqual(detail.pdfAttachments, [
    {
      title: 'Introducción general',
      url: 'https://liturgiapapal.org/attachments/article/1031/Praenotanda.pdf',
    },
    {
      title: 'Capítulo I. En la Misa',
      url: 'https://liturgiapapal.org/attachments/article/1031/En%20Misa.pdf',
    },
  ]);
});

test('filterAndGroupRituals handles accent-insensitive search and canonical category grouping', () => {
  const sample: RitualSummary[] = [
    {
      id: '1',
      title: 'Ritual de la Unción de los enfermos',
      category: 'Sacramentos',
      url: 'https://liturgiapapal.org/1.html',
      sourceName: 'LP',
    },
    {
      id: '2',
      title: 'Bendicional',
      category: 'Sacramentales',
      url: 'https://liturgiapapal.org/2.html',
      sourceName: 'LP',
    },
    {
      id: '3',
      title: 'Ceremonial de los Obispos',
      category: 'Liturgia Episcopal',
      url: 'https://liturgiapapal.org/3.html',
      sourceName: 'LP',
    },
  ];

  assert.equal(normalizeSearchText('Unción'), 'uncion');

  const allGrouped = filterAndGroupRituals(sample, 'Todos', '');
  assert.equal(allGrouped.flat.length, 3);
  assert.deepEqual(
    allGrouped.groups.map((g) => g.category),
    ['Sacramentos', 'Sacramentales', 'Liturgia Episcopal']
  );

  const searchResult = filterAndGroupRituals(sample, 'Todos', 'uncion');
  assert.equal(searchResult.flat.length, 1);
  assert.equal(searchResult.flat[0].id, '1');

  const categoryFiltered = filterAndGroupRituals(sample, 'Sacramentales', '');
  assert.equal(categoryFiltered.groups.length, 1);
  assert.equal(categoryFiltered.groups[0].category, 'Sacramentales');
});

