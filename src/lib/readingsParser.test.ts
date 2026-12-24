import test from 'node:test';
import assert from 'node:assert/strict';
import {
  decodeHtmlEntities,
  gdlPageMatchesDate,
  parseDominicosReadings,
  parseGuadalajaraReadings,
  parseVaticanNewsReadings,
} from './readingsParser';

test('decodeHtmlEntities converts Spanish accents and punctuation cleanly', () => {
  assert.equal(
    decodeHtmlEntities('Lectura del santo evangelio seg&uacute;n san Lucas: &laquo;&iquest;Eres t&uacute;?&raquo;'),
    'Lectura del santo evangelio según san Lucas: «¿Eres tú?»'
  );
});

test('parseVaticanNewsReadings extracts readings, second reading on Sunday, and Pope words', () => {
  const html = `
    <section class="section section--evidence section--isStatic">
      <div class="section__head"><h2>Lectura del D&iacute;a</h2></div>
      <div class="section__wrapper"><div class="section__content">
        <p>Primera lectura</p>
        <p>Lectura del segundo libro de Samuel 7, 1-5. 8b-12</p>
        <p>Tan pronto como el rey David se instal&oacute; en su palacio...</p>
        <p>Segunda lectura</p>
        <p>De la carta a los Romanos 16, 25-27</p>
        <p>Hermanos: Al que puede fortalecerlos...</p>
      </div></div>
    </section>
    <section class="section section--evidence section--isStatic">
      <div class="section__head"><h2>Evangelio del D&iacute;a</h2></div>
      <div class="section__wrapper"><div class="section__content">
        <p>Lectura del santo evangelio seg&uacute;n san Lucas</p>
        <p>Lucas 1, 26-38</p>
        <p>En aquel tiempo, el &aacute;ngel Gabriel fue enviado por Dios...</p>
      </div></div>
    </section>
    <section class="section section--evidence section--isStatic">
      <div class="section__head"><h2>Las palabras de los Papas</h2></div>
      <div class="section__wrapper"><div class="section__content">
        <p>Dios mismo toma la iniciativa y elige insertarse en nuestra historia.</p>
      </div></div>
    </section>
  `;

  const parsed = parseVaticanNewsReadings(
    html,
    '2026-12-20',
    'https://www.vaticannews.va/es/evangelio-de-hoy/2026/12/20.html'
  );
  assert.ok(parsed);
  assert.match(parsed.primeraLectura.citation, /Samuel 7/);
  assert.ok(parsed.segundaLectura);
  assert.match(parsed.segundaLectura.citation, /Romanos 16/);
  assert.match(parsed.evangelio.citation, /Lucas 1, 26-38/);
  assert.equal(parsed.sourceReflectionTitle, 'Las palabras de los Papas');
  assert.equal(parsed.sourceReflectionParagraphs?.length, 1);
});

test('parseDominicosReadings extracts readings, psalm response, and Dominican reflection', () => {
  const html = `
    <html><head><meta content="Hna. Mar&iacute;a Jos&eacute; Abad" name="author"/></head><body>
    <div class="contenido-dia">
      <h2>Primera lectura</h2>
      <h3>Lectura del libro de Isa&iacute;as 45, 6c-8. 18. 21b-25</h3>
      <p>&laquo;Yo soy el Se&ntilde;or, y no hay otro.&raquo;</p>
      <h2>Salmo de hoy</h2>
      <h3>Salmo 84, 9ab-10 R/. Cielos, destilad desde lo alto al Justo.</h3>
      <p>Voy a escuchar lo que dice el Se&ntilde;or.<br/>La salvaci&oacute;n est&aacute; cerca.</p>
      <h2>Evangelio del d&iacute;a</h2>
      <h3>Lectura del santo evangelio seg&uacute;n san Lucas 7, 19-23</h3>
      <p>Id y anunciad a Juan lo que hab&eacute;is visto y o&iacute;do.</p>
      <h2>Reflexi&oacute;n del Evangelio de hoy</h2>
      <h3>"Yo soy el Se&ntilde;or y no hay otro"</h3>
      <p>El profeta anuncia la consolaci&oacute;n definitiva de Dios.</p>
    </div></body></html>
  `;

  const parsed = parseDominicosReadings(
    html,
    '2026-12-16',
    'https://www.dominicos.org/predicacion/evangelio-del-dia/16-12-2026/'
  );
  assert.ok(parsed);
  assert.match(parsed.primeraLectura.citation, /Isaías 45/);
  assert.match(parsed.salmoResponsorial.response ?? '', /Cielos, destilad/);
  assert.match(parsed.evangelio.paragraphs[0], /Id y anunciad/);
  assert.equal(parsed.sourceReflectionTitle, '"Yo soy el Señor y no hay otro"');
  assert.equal(parsed.sourceReflectionAuthor, 'Hna. María José Abad');
});

test('parseGuadalajaraReadings checks page date and extracts CEM readings + euchology', () => {
  const html = `
    <div id="titu">16 de diciembre del 2026</div>
    <p>
      <strong>ANTÍFONA DE ENTRADA</strong> Cfr. Hab 2, 3<br>
      Ven, Señor, y no tardes.<br><br>
      <strong>ORACIÓN COLECTA</strong><br>
      Concédenos, Dios todopoderoso, tu auxilio.<br><br>
      <strong>PRIMERA LECTURA</strong><br>
      [<em>Dejen, cielos, caer su rocío.</em>]<br>
      <strong>Del libro del profeta Isaías</strong> 45, 6-8<br>
      Yo soy el Señor y no hay otro. <strong>Palabra de Dios.</strong><br><br>
      <strong>SALMO RESPONSORIAL</strong> del salmo 84<br>
      <strong>R. ¡Dejen, cielos, caer su rocío!</strong><br>
      Escucharé las palabras del Señor. <strong>R.</strong><br><br>
      <strong>ACLAMACIÓN ANTES DEL EVANGELIO</strong> Cfr. Is 40, 9<br>
      <strong>R. Aleluya, aleluya.</strong><br>
      Levanta tu voz para anunciar la buena nueva. <strong>R. Aleluya.</strong><br><br>
      <strong>EVANGELIO</strong><br>
      [<em>Vayan a contarle a Juan.</em>]<br>
      <strong>Del santo Evangelio según san Lucas</strong> 7, 19-23<br>
      Vayan a contarle a Juan lo que han visto y oído. <strong>Palabra del Señor.</strong><br><br>
      <strong>REFLEXIÓN:</strong> Jesús muestra los signos mesiánicos.<br><br>
      <strong>ORACIÓN SOBRE LAS OFRENDAS</strong><br>
      Que este sacrificio nos alcance tu salvación.<br><br>
      <strong>ANTÍFONA DE LA COMUNIÓN</strong> Cfr. Is 40, 10<br>
      El Señor vendrá con gran poder.<br><br>
      <strong>ORACIÓN DESPUÉS DE LA COMUNIÓN</strong><br>
      Imploramos, Señor, tu misericordia.<br>
    </p>
    <!-- ENLACES PRINCIPALES -->
  `;

  assert.equal(gdlPageMatchesDate(html, '2026-12-16'), true);
  assert.equal(gdlPageMatchesDate(html, '2026-04-03'), false);
  assert.equal(parseGuadalajaraReadings(html, '2026-04-03', 'https://arquidiocesisgdl.org/lectura_dia3.php'), null);

  const parsed = parseGuadalajaraReadings(
    html,
    '2026-12-16',
    'https://arquidiocesisgdl.org/lectura_dia16.php'
  );
  assert.ok(parsed);
  assert.match(parsed.readings.primeraLectura.citation, /Isaías 45, 6-8/);
  assert.match(parsed.readings.salmoResponsorial.response ?? '', /Dejen, cielos/);
  assert.match(parsed.readings.evangelio.paragraphs[0], /Vayan a contarle a Juan/);
  assert.equal(parsed.euchologyPatch.colecta, 'Concédenos, Dios todopoderoso, tu auxilio.');
  assert.equal(parsed.readings.sourceReflectionParagraphs?.length, 1);
});
