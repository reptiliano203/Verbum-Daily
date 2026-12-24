import test from 'node:test';
import assert from 'node:assert/strict';
import {
  extractVaticanEventPhoto,
  parseVaticanAngelusDocument,
  parseVaticanAngelusIndex,
  selectAngelusLinksForDate,
} from './angelusParser';

test('parseVaticanAngelusIndex and selectAngelusLinksForDate choose closest date on or before target', () => {
  const indexHtml = `
    <a href="/content/leo-xiv/es/angelus/2026/documents/20261213-angelus.html">13 dic</a>
    <a href="/content/leo-xiv/es/angelus/2026/documents/20261208-angelus.html">8 dic</a>
    <a href="/content/leo-xiv/es/angelus/2026/documents/20260412-regina-coeli.html">12 abr</a>
  `;

  const parsed = parseVaticanAngelusIndex(indexHtml);
  assert.equal(parsed.length, 3);
  assert.equal(parsed[0].dateCompact, '20261213');
  assert.equal(parsed[2].isReginaCaeli, true);

  const selectedDec10 = selectAngelusLinksForDate(parsed, '2026-12-10', 2);
  assert.equal(selectedDec10[0].dateCompact, '20261208');
});

test('parseVaticanAngelusDocument extracts speech points, quote, and multimedia URL', () => {
  const docHtml = `
    <html>
      <head><title>&Aacute;ngelus, 13 de diciembre de 2026</title></head>
      <body>
        <div class="documento">
          <div class="abstract text parbase vaticanrichtext">
            <p>PAPA LE&Oacute;N XIV</p>
            <p><i>&Aacute;NGELUS</i></p>
            <p>Plaza de San Pedro<br>Domingo, 13 de diciembre de 2026</p>
            <p>[<a href="https://www.vatican.va/content/leo-xiv/es/events/event.dir.html/content/vaticanevents/es/2026/12/13/angelus.html">Multimedia</a>]</p>
          </div>
          <div class="text parbase vaticanrichtext">
            <p>Queridos hermanos y hermanas, ¡buenos días!</p>
            <p>Hoy, tercer domingo de Adviento, llamado Gaudete, la liturgia nos invita a regocijarnos porque el Se&ntilde;or est&aacute; cerca.</p>
            <p>Juan el Bautista vino &laquo;para dar testimonio de la luz&raquo; y prepararnos para acoger a Cristo con un coraz&oacute;n atento.</p>
            <p>Recemos juntos por la paz entre las naciones y por quienes sufren a causa de los conflictos e inundaciones.</p>
          </div>
        </div>
      </body>
    </html>
  `;

  const result = parseVaticanAngelusDocument(
    docHtml,
    'https://www.vatican.va/content/leo-xiv/es/angelus/2026/documents/20261213-angelus.html'
  );
  assert.ok(result);
  assert.equal(result.entry.popeName, 'Papa León XIV');
  assert.equal(result.entry.summaryBullets.length, 3);
  assert.equal(result.entry.keyQuote, '«para dar testimonio de la luz»');
  assert.equal(
    result.multimediaUrl,
    'https://www.vatican.va/content/leo-xiv/es/events/event.dir.html/content/vaticanevents/es/2026/12/13/angelus.html'
  );
});

test('extractVaticanEventPhoto retrieves actual Pope gallery photo and skips logos', () => {
  const evHtml = `
    <img src="/etc/designs/vatican/logo-vatican.png" />
    <img src="/content/dam/leo-xiv/images/angelus-2026/angelus-13dic2026/1797159711500.JPG/_jcr_content/renditions/cq5dam.web.800.800.jpeg" />
  `;
  assert.equal(
    extractVaticanEventPhoto(evHtml),
    'https://www.vatican.va/content/dam/leo-xiv/images/angelus-2026/angelus-13dic2026/1797159711500.JPG/_jcr_content/renditions/cq5dam.web.800.800.jpeg'
  );
});
