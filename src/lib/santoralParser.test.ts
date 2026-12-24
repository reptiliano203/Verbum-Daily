import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractCenturyOrDates,
  mergeSantoralLists,
  normalizeSaintHeading,
  parseVaticanNewsSaintDetail,
  parseVaticanNewsSantoralList,
} from './santoralParser';
import type { SaintEntry } from '../types/liturgy';

test('normalizeSaintHeading normalizes Spanish Vatican News prefixes cleanly', () => {
  assert.deepEqual(normalizeSaintHeading('s. Juan de Matha, sacerdote, fundador de los Trinitarios'), {
    name: 'San Juan de Matha',
    title: 'Sacerdote, fundador de los Trinitarios',
  });
  assert.deepEqual(normalizeSaintHeading('s. Adelaida, emperatriz'), {
    name: 'Santa Adelaida',
    title: 'Emperatriz',
  });
  assert.deepEqual(normalizeSaintHeading('ss. Ananías, Azarías y Misael'), {
    name: 'Santos Ananías, Azarías y Misael',
    title: 'Testigo del Martirologio Romano',
  });
  assert.deepEqual(normalizeSaintHeading('b. Jacinto Cormier, sacerdote dominico'), {
    name: 'Beato Jacinto Cormier',
    title: 'Sacerdote dominico',
  });
});

test('parseVaticanNewsSantoralList extracts saints, biographies, dates, and safe detail links', () => {
  const sampleHtml = `
    <main class="content">
      <section class="section section--evidence section--isStatic">
        <div class="section__head"><h2>s. David, rey y profeta</h2></div>
        <div class="section__wrapper"><div class="section__content">
          <p>Dios lo eligi&oacute; como rey de Israel (siglo X a. C.) mientras pastorea las ovejas. Compuso salmos de alabanza y s&uacute;plica.&nbsp;&nbsp;</p>
        </div></div>
      </section>
      <section class="section section--evidence section--isStatic">
        <div class="section__head"><h2>s. Francisco de As&iacute;s, fundador de la Orden franciscana</h2></div>
        <div class="section__wrapper"><div class="section__content">
          <p>Naci&oacute; en 1182 y muri&oacute; en 1226. Espos&oacute; la pobreza evang&eacute;lica y am&oacute; la creaci&oacute;n.&nbsp;&nbsp;</p>
          <a class="saintReadMore" href="/es/santos/10/04/s--francisco-de-asis.html"><b>Leer todo...</b></a>
        </div></div>
      </section>
      <section class="section section--evidence section--isStatic">
        <div class="section__head"><h2>s. Ejemplo inseguro</h2></div>
        <div class="section__wrapper"><div class="section__content">
          <p>Texto corto suficiente para probar validaci&oacute;n de enlaces externos no oficiales.</p>
          <a class="saintReadMore" href="https://evil.example/payload.html"><b>Leer todo...</b></a>
        </div></div>
      </section>
    </main>
  `;

  const saints = parseVaticanNewsSantoralList(
    sampleHtml,
    '2026-12-16',
    'https://www.vaticannews.va/es/santos/12/16.html'
  );

  assert.equal(saints.length, 3);
  assert.equal(saints[0].name, 'San David');
  assert.equal(saints[0].title, 'Rey y profeta');
  assert.equal(saints[0].century, 'Siglo X a. C.');
  assert.ok(saints[0].biography.includes('eligió como rey de Israel'));
  assert.equal(saints[0].detailUrl, undefined);

  assert.equal(saints[1].name, 'San Francisco de Asís');
  assert.equal(saints[1].century, '1182 – 1226');
  assert.equal(
    saints[1].detailUrl,
    'https://www.vaticannews.va/es/santos/10/04/s--francisco-de-asis.html'
  );

  // Rejects non-Vatican detail URLs cleanly
  assert.equal(saints[2].detailUrl, undefined);
  assert.equal(saints[2].sourceUrl, 'https://www.vaticannews.va/es/santos/12/16.html');
});

test('parseVaticanNewsSaintDetail extracts biography paragraphs and spiritual quote', () => {
  const detailHtml = `
    <main class="content">
      <div class="section__content santi--detail">
        <figure><img src="/img.jpg" /><span class="didascalia_img">San Francesco (© Musei Vaticani)</span></figure>
        <h2>Un joven con grandes aspiraciones</h2>
        <p>Hijo del mercader Pietro di Bernardone, naci&oacute; en 1182 en As&iacute;s y vivi&oacute; una honda conversi&oacute;n espiritual.</p>
        <h2>San Dami&aacute;n</h2>
        <p>Ante el crucifijo escuch&oacute;: &laquo;Francisco, ve y repara mi Iglesia, que como ves est&aacute; en ruinas&raquo; y obedeci&oacute; con alegr&iacute;a.</p>
      </div>
      <div class="article_banner" id="banner-donazioni"><p>Texto promocional que no debe incluirse.</p></div>
    </main>
  `;

  const detail = parseVaticanNewsSaintDetail(detailHtml);
  assert.equal(detail.biographyParagraphs.length, 2);
  assert.ok(detail.biographyParagraphs[0].includes('nació en 1182'));
  assert.equal(
    detail.spiritualQuote,
    '«Francisco, ve y repara mi Iglesia, que como ves está en ruinas»'
  );
});

test('mergeSantoralLists preserves CEM Mexican feast and avoids duplicate Virgin of Guadalupe', () => {
  const cem: SaintEntry[] = [
    {
      name: 'Nuestra Señora de Guadalupe',
      title: 'Patrona de México',
      rankLabel: 'Solemnidad (CEM)',
      century: 'Año 1531',
      patronage: 'México',
      biography: 'Aparición en el Tepeyac.',
      spiritualQuote: '«¿No estoy yo aquí, que soy tu madre?»',
      isMexicanOrCEM: true,
    },
  ];
  const live: SaintEntry[] = [
    {
      name: 'Nuestra Señora de Guadalupe (Bienaventurada Virgen María)',
      title: 'Estrella de la evangelización',
      rankLabel: 'Martirologio Romano · 12 de diciembre',
      century: 'Año 1531',
      patronage: 'Evangelización',
      biography: 'Resumen Vaticano.',
      spiritualQuote: '',
      isMexicanOrCEM: true,
      sourceUrl: 'https://www.vaticannews.va/es/santos/12/12/b--maria-virgen-de-guadalupe.html',
    },
    {
      name: 'San Simón Phan Dàc Hòa',
      title: 'Mártir',
      rankLabel: 'Martirologio Romano · 12 de diciembre',
      century: 'Año 1840',
      patronage: 'Fidelidad testimonial',
      biography: 'Mártir vietnamita del siglo XIX.',
      spiritualQuote: '',
      isMexicanOrCEM: false,
      sourceUrl: 'https://www.vaticannews.va/es/santos/12/12.html',
    },
  ];

  const merged = mergeSantoralLists(cem, live);
  assert.equal(merged.length, 2);
  assert.equal(merged[0].name, 'Nuestra Señora de Guadalupe');
  assert.equal(
    merged[0].sourceUrl,
    'https://www.vaticannews.va/es/santos/12/12/b--maria-virgen-de-guadalupe.html'
  );
  assert.equal(merged[1].name, 'San Simón Phan Dàc Hòa');
});

test('extractCenturyOrDates formats single years, lifespans, and centuries', () => {
  assert.equal(extractCenturyOrDates('Nace en 1154 en Francia y muere en Roma en 1213.'), '1154 – 1213');
  assert.equal(extractCenturyOrDates('Profeta del siglo VII a. C.'), 'Siglo VII a. C.');
  assert.equal(extractCenturyOrDates('Sin año explícito en el texto.'), 'Martirologio Romano');
});
