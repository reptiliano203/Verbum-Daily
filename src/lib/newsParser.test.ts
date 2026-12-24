import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractEwtnArticleLinks,
  parseArticleOgAndLead,
  parseRssFeed,
  parseXeuVeracruzHtml,
} from './newsParser';

test('parseRssFeed extracts Vatican News & Desde la Fe items with corresponding images', () => {
  const xml = `
    <rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/">
      <channel>
        <item>
          <title><![CDATA[León XIV anima a los seminaristas]]></title>
          <link>https://www.vaticannews.va/es/vaticano/news/2026-12/ejemplo.html</link>
          <pubDate>Fri, 18 Dec 2026 12:00:00 +0100</pubDate>
          <description><![CDATA[<p>El Santo Padre dirigió un mensaje de esperanza. Invitó a cuidar la oración diaria.</p>]]></description>
          <media:content url="https://www.vaticannews.va/content/dam/vaticannews/foto1.jpg" width="750" height="422" />
        </item>
      </channel>
    </rss>
  `;

  const items = parseRssFeed(xml);
  assert.equal(items.length, 1);
  assert.equal(items[0].title, 'León XIV anima a los seminaristas');
  assert.equal(items[0].imageUrl, 'https://www.vaticannews.va/content/dam/vaticannews/foto1.jpg');
});

test('extractEwtnArticleLinks selects Spanish article slugs cleanly', () => {
  const html = `
    <a href="/es/vaticano">Hub</a>
    <a href="/es/vaticano/sinodo-respuestas-burnout-obispos">Art 1</a>
    <a href="/es/mundo/llama-belen-luz-cristo-navidad">Art 2</a>
    <a href="/es/vaticano/sinodo-respuestas-burnout-obispos">Dup</a>
  `;

  const links = extractEwtnArticleLinks(html);
  assert.deepEqual(links, [
    'https://www.ewtnnews.com/es/vaticano/sinodo-respuestas-burnout-obispos',
    'https://www.ewtnnews.com/es/mundo/llama-belen-luz-cristo-navidad',
  ]);
});

test('parseArticleOgAndLead extracts EWTN og:image, title, and bullets', () => {
  const articleHtml = `
    <html>
      <head>
        <meta property="og:title" content="Nuevo impulso misionero en Am&eacute;rica | ACI Prensa" />
        <meta property="og:image" content="https://cdn.ewtn.com/v1/ewtn-news/es/imagespp/mision.jpg?f=auto" />
        <meta property="og:description" content="Obispos y seminaristas de todo el continente se reunieron para renovar la pastoral." />
        <meta property="article:published_time" content="2026-12-18T10:00:00Z" />
      </head>
      <body>
        <p>Durante el encuentro se subray&oacute; la centralidad de la Palabra de Dios y de la caridad con los pobres.</p>
      </body>
    </html>
  `;

  const item = parseArticleOgAndLead(
    articleHtml,
    'https://www.ewtnnews.com/es/mundo/nuevo-impulso-misionero',
    'Iglesia en el Mundo',
    'EWTN News (ACI Prensa)'
  );
  assert.ok(item);
  assert.equal(item.title, 'Nuevo impulso misionero en América');
  assert.equal(item.imagePath, 'https://cdn.ewtn.com/v1/ewtn-news/es/imagespp/mision.jpg?f=auto');
  assert.equal(item.sourceName, 'EWTN News (ACI Prensa)');
  assert.ok(item.bullets.length >= 2);
});

test('parseRssFeed extracts media:thumbnail, upgrades BBC resolution, decodes &amp;, and filters generic logos', () => {
  const xml = `
    <rss version="2.0" xmlns:media="http://search.yahoo.com/mrss/">
      <channel>
        <item>
          <title>Nota BBC Mundo</title>
          <link>https://www.bbc.com/mundo/articles/ejemplo</link>
          <pubDate>Fri, 18 Dec 2026 09:00:00 GMT</pubDate>
          <description>Resumen breve de actualidad internacional y de México.</description>
          <media:thumbnail width="240" height="135" url="https://ichef.bbci.co.uk/ace/ws/240/cpsprodpb/abc/live/photo.jpg" />
        </item>
        <item>
          <title>Nota El Universal</title>
          <link>https://www.eluniversal.com.mx/nacion/ejemplo/</link>
          <pubDate>Fri, 18 Dec 2026 10:00:00 GMT</pubDate>
          <description>Actualidad nacional desde la Ciudad de México.</description>
          <media:content url="https://www.eluniversal.com.mx/resizer/v2/ABC.jpg?auth=1234&amp;width=1200" />
        </item>
        <item>
          <title>Nota La Jornada logo genérico</title>
          <link>https://www.jornada.com.mx/noticia/ejemplo</link>
          <pubDate>Fri, 18 Dec 2026 11:00:00 GMT</pubDate>
          <description>Texto de ejemplo sin fotografía editorial.</description>
          <enclosure url="https://www.jornada.com.mx/imagemeta/1200x630BN.jpg" type="image/jpeg" />
        </item>
      </channel>
    </rss>
  `;

  const items = parseRssFeed(xml);
  assert.equal(items.length, 3);
  assert.equal(
    items[0].imageUrl,
    'https://ichef.bbci.co.uk/ace/ws/800/cpsprodpb/abc/live/photo.jpg'
  );
  assert.equal(
    items[1].imageUrl,
    'https://www.eluniversal.com.mx/resizer/v2/ABC.jpg?auth=1234&width=1200'
  );
  assert.equal(items[2].imageUrl, undefined);
});

test('parseXeuVeracruzHtml extracts Veracruz Puerto articles with standard webp images and clean titles', () => {
  const html = `
    <article>
      <a href="https://xeu.mx/veracruz/1444192/cruz-roja-veracruz-advierte-pirotecnia">
        <img data-src="https://xeu.mx/contenidos/imagenes/noticias/thumb/2026/12/1444192xeu20261218124854.webp" />
      </a>
      <a href="https://xeu.mx/veracruz/1444192/cruz-roja-veracruz-advierte-pirotecnia">
        Cruz Roja Veracruz advierte&#x3a; un descuido podr&iacute;a causar lesiones &#128264;
      </a>
    </article>
    <article>
      <a href="/veracruz/1444121/servicio-de-agua-veracruz">
        <img src="https://xeu.mx/contenidos/imagenes/noticias/thumb/2026/12/1444121xeu20261217213949.webp" />
      </a>
      <a href="/veracruz/1444121/servicio-de-agua-veracruz">
        jueves 17 diciembre 2026 Toma precauciones; suspenderán servicio de agua en Veracruz
      </a>
    </article>
  `;

  const parsed = parseXeuVeracruzHtml(html);
  assert.equal(parsed.length, 2);
  assert.equal(
    parsed[0].title,
    'Cruz Roja Veracruz advierte: un descuido podría causar lesiones'
  );
  assert.equal(
    parsed[0].imageUrl,
    'https://xeu.mx/contenidos/imagenes/noticias/standard/2026/12/1444192xeu20261218124854.webp'
  );
  assert.equal(parsed[0].pubDate, '18 dic 2026');
  assert.equal(parsed[1].title, 'Toma precauciones; suspenderán servicio de agua en Veracruz');
  assert.equal(parsed[1].link, 'https://xeu.mx/veracruz/1444121/servicio-de-agua-veracruz');
  assert.equal(parsed[1].pubDate, '17 dic 2026');
});

