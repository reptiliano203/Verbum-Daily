import test from 'node:test';
import assert from 'node:assert/strict';
import {
  adaptMonicionesLocally,
  buildDailyLiturgyBundle,
  buildEuchologyForDay,
  buildHourPreparation,
  buildReadingsSourcesForDate,
  computeEasterSunday,
  computeLiturgicalDay,
  extractJaculatoriasFromEuchology,
  formatIsoDate,
  formatPreparationAsText,
  getCanonicalHourForTime,
  getJaculatoriaMomentForHour,
  orderJaculatoriasByTime,
} from './liturgyEngine';

test('computeEasterSunday calculates known Easter dates accurately', () => {
  assert.equal(formatIsoDate(computeEasterSunday(2025)), '2025-04-20');
  assert.equal(formatIsoDate(computeEasterSunday(2026)), '2026-04-05');
  assert.equal(formatIsoDate(computeEasterSunday(2027)), '2027-03-28');
});

test('computeLiturgicalDay identifies CEM Mexican feasts and Advent seasons', () => {
  const guadalupe = computeLiturgicalDay('2026-12-12');
  assert.equal(guadalupe.defaultRank, 'solemnidad');
  assert.equal(guadalupe.color, 'Blanco');
  assert.match(guadalupe.celebrationTitle, /Guadalupe/i);

  const sanFelipe = computeLiturgicalDay('2026-02-05');
  assert.equal(sanFelipe.defaultRank, 'fiesta');
  assert.equal(sanFelipe.color, 'Rojo');
  assert.match(sanFelipe.celebrationTitle, /Felipe de Jesús/i);

  const nov15 = computeLiturgicalDay('2026-11-15');
  assert.equal(nov15.cycleSunday, 'A');

  const dec15 = computeLiturgicalDay('2026-12-15');
  assert.equal(dec15.season, 'Adviento');
  assert.equal(dec15.color, 'Morado');
  assert.equal(dec15.cycleSunday, 'B');
  assert.equal(dec15.cycleWeekday, 'Año I');
});

test('buildHourPreparation outputs complete canonical hours with full psalms, canticles, Te Deum, and Marian antiphon', () => {
  const day = computeLiturgicalDay('2026-12-15');
  const euchology = buildEuchologyForDay(day, 'solemnidad');

  const office = buildHourPreparation(day, 'oficio', 'solemnidad', euchology);
  assert.ok(office.invitatory && office.invitatory.stanzas.length >= 5);
  assert.ok(office.hymn.stanzas.length >= 3);
  assert.equal(office.psalms.length, 3);
  assert.ok(office.psalms.every((p) => p.stanzas.length >= 3 && p.doxology.length > 0));
  assert.ok(office.patristicReading && office.patristicReading.paragraphs.length >= 3);
  assert.ok(office.teDeum && office.teDeum.stanzas.length >= 5);

  const laudes = buildHourPreparation(day, 'laudes', 'feria', euchology);
  assert.ok(laudes.canticle && laudes.canticle.stanzas.length >= 4);
  assert.ok(laudes.lordsPrayer && laudes.lordsPrayer.length === 2);

  const completas = buildHourPreparation(day, 'completas', 'feria', euchology);
  assert.ok(completas.canticle && completas.canticle.name.includes('Nunc Dimittis'));
  assert.ok(completas.marianAntiphon && completas.marianAntiphon.text.length > 40);
});

test('buildDailyLiturgyBundle includes complete readings and 5 non-repeating news items per category', () => {
  const bundle = buildDailyLiturgyBundle('2026-12-15');

  assert.ok(bundle.readingsFeria.primeraLectura.paragraphs.length >= 3);
  assert.ok((bundle.readingsFeria.salmoResponsorial.stanzas?.length ?? 0) >= 3);
  assert.ok(bundle.readingsFeria.evangelio.paragraphs.length >= 3);

  const byCategory = {
    Vaticano: bundle.news.filter((n) => n.category === 'Vaticano'),
    'Iglesia en el Mundo': bundle.news.filter((n) => n.category === 'Iglesia en el Mundo'),
    CEM: bundle.news.filter((n) => n.category === 'CEM'),
    México: bundle.news.filter((n) => n.category === 'México'),
    'Veracruz Puerto': bundle.news.filter((n) => n.category === 'Veracruz Puerto'),
  };

  assert.equal(byCategory.Vaticano.length, 5);
  assert.equal(byCategory['Iglesia en el Mundo'].length, 5);
  assert.equal(byCategory.CEM.length, 5);
  assert.equal(byCategory.México.length, 5);
  assert.equal(byCategory['Veracruz Puerto'].length, 5);

  const titles = bundle.news.map((n) => n.title.toLowerCase().trim());
  assert.equal(new Set(titles).size, 25, 'Todas las noticias deben ser únicas sin repetirse');

  // Verify Mexico general news is distinct from CEM
  const cemText = byCategory.CEM.map((n) => n.title).join(' ');
  const mexText = byCategory.México.map((n) => n.title).join(' ');
  assert.doesNotMatch(mexText, /\b(episcopado|cem|guadalupano|seminarios)\b/i);
  assert.match(cemText, /CEM|Obispos|Seminarios|Cáritas|Liturgia/i);
});

test('extractJaculatoriasFromEuchology returns four moment-tagged prayers', () => {
  const day = computeLiturgicalDay('2026-12-12');
  const euchology = buildEuchologyForDay(day, 'solemnidad');
  const jaculatorias = extractJaculatoriasFromEuchology(day, euchology);

  assert.equal(jaculatorias.length, 4);
  assert.deepEqual(
    jaculatorias.map((j) => j.moment),
    ['Mañana', 'Mediodía', 'Tarde', 'Noche']
  );

  assert.equal(getJaculatoriaMomentForHour(8), 'Mañana');
  assert.equal(getJaculatoriaMomentForHour(13), 'Mediodía');
  assert.equal(getJaculatoriaMomentForHour(17), 'Tarde');
  assert.equal(getJaculatoriaMomentForHour(22), 'Noche');
  assert.equal(getJaculatoriaMomentForHour(2), 'Noche');

  const afternoon = new Date(2026, 11, 23, 18, 0, 0);
  assert.deepEqual(
    orderJaculatoriasByTime(jaculatorias, afternoon).map((j) => j.moment),
    ['Tarde', 'Noche', 'Mañana', 'Mediodía']
  );

  const night = new Date(2026, 11, 23, 21, 30, 0);
  assert.equal(orderJaculatoriasByTime(jaculatorias, night)[0].moment, 'Noche');

  for (const jac of jaculatorias) {
    assert.doesNotMatch(jac.text, /\b(seminarist|seminario|estudio)\b/i);
  }
});

test('buildDailyLiturgyBundle reflections are rich multi-paragraph Christian meditations', () => {
  const bundle = buildDailyLiturgyBundle('2026-12-23');
  assert.equal(bundle.reflections.length, 3);
  for (const ref of bundle.reflections) {
    assert.ok(ref.reflection.length >= 360, `Expected fuller reflection for ${ref.author}`);
    assert.ok(ref.reflection.split('\n\n').length >= 3, 'Expected 3 structured paragraphs');
    assert.doesNotMatch(ref.reflection, /\b(seminarist|seminario)\b/i);
  }
});

test('getCanonicalHourForTime maps local hours to the corresponding canonical hour', () => {
  assert.equal(getCanonicalHourForTime(new Date(2026, 11, 23, 2, 0)).hour, 'oficio');
  assert.equal(getCanonicalHourForTime(new Date(2026, 11, 23, 6, 30)).hour, 'laudes');
  assert.deepEqual(getCanonicalHourForTime(new Date(2026, 11, 23, 9, 45)), {
    hour: 'intermedia',
    subHour: 'tercia',
  });
  assert.deepEqual(getCanonicalHourForTime(new Date(2026, 11, 23, 12, 15)), {
    hour: 'intermedia',
    subHour: 'sexta',
  });
  assert.deepEqual(getCanonicalHourForTime(new Date(2026, 11, 23, 15, 0)), {
    hour: 'intermedia',
    subHour: 'nona',
  });
  assert.equal(getCanonicalHourForTime(new Date(2026, 11, 23, 18, 30)).hour, 'visperas');
  assert.equal(getCanonicalHourForTime(new Date(2026, 11, 23, 22, 0)).hour, 'completas');
});

test('adaptMonicionesLocally adapts to aniversario sacerdotal and custom context', () => {
  const bundle = buildDailyLiturgyBundle('2026-12-15');
  const adapted = adaptMonicionesLocally(
    bundle.day,
    bundle.readingsFeria,
    'Aniversario sacerdotal',
    '25 años del P. José María'
  );

  assert.match(adapted.entrada, /aniversario sacerdotal/i);
  assert.match(adapted.entrada, /25 años del P\. José María/);
  assert.match(adapted.evangelio, /Mt 21, 28-32/);
});

test('formatPreparationAsText outputs clean printable liturgical sheet', () => {
  const bundle = buildDailyLiturgyBundle('2026-12-15');
  const text = formatPreparationAsText({
    id: 'prep-1',
    savedAt: '2026-12-15T10:00:00Z',
    date: bundle.day.date,
    celebrationTitle: bundle.day.celebrationTitle,
    rank: 'feria',
    color: bundle.day.color,
    hour: 'laudes',
    readingsVariant: 'feria',
    occasion: 'Celebración ordinaria',
    selectedJaculatoria: bundle.jaculatorias[0].text,
    customNotes: 'Cantar himno en tono 1',
    euchologyColecta: bundle.euchology.colecta,
    precesCustom: ['Por las vocaciones'],
    moniciones: bundle.defaultMoniciones,
  });

  assert.match(text, /SEMI AL DÍA/);
  assert.match(text, /LAUDES/);
  assert.match(text, /Cantar himno en tono 1/);
});

test('buildReadingsSourcesForDate formats Vatican News date URL and returns exact source links', () => {
  const sundaySources = buildReadingsSourcesForDate('2026-12-20');
  assert.equal(sundaySources.length, 4);
  assert.equal(sundaySources[0].id, 'cem_appostolica');
  assert.equal(sundaySources[0].url, 'https://cem.org.mx/liturgia/');
  assert.equal(
    sundaySources[1].url,
    'https://www.vaticannews.va/es/evangelio-de-hoy/2026/12/20.html'
  );
  assert.equal(
    sundaySources[2].url,
    'https://www.dominicos.org/predicacion/homilia/20-12-2026/lecturas/'
  );
  assert.equal(sundaySources[3].url, 'https://arquidiocesisgdl.org/lectura_dia20.php');

  const weekdaySources = buildReadingsSourcesForDate('2026-12-16');
  assert.equal(weekdaySources[0].id, 'cem_appostolica');
  assert.equal(
    weekdaySources[2].url,
    'https://www.dominicos.org/predicacion/evangelio-del-dia/16-12-2026/'
  );
  assert.equal(weekdaySources[3].url, 'https://arquidiocesisgdl.org/lectura_dia16.php');
});

test('buildDailyLiturgyBundle includes Pope Angelus synthesis with concrete points and switches to Regina Caeli in Easter', () => {
  const advent = buildDailyLiturgyBundle('2026-12-15');
  assert.ok(advent.angelusEntries.length >= 2);
  assert.ok(advent.angelusEntries[0].summaryBullets.length >= 3);
  assert.equal(advent.angelusEntries[0].isReginaCaeli, false);

  const easter = buildDailyLiturgyBundle('2026-04-12');
  assert.equal(easter.angelusEntries[0].isReginaCaeli, true);
  assert.match(easter.angelusEntries[0].title, /Regina Caeli/i);
});

test('selectSacredArtworkForDay updates artwork and description based on selected liturgical day', () => {
  const guadalupe = buildDailyLiturgyBundle('2026-12-12');
  assert.match(guadalupe.artwork.imagePath, /artwork_guadalupe_tepeyac/);
  assert.match(guadalupe.artwork.title, /Guadalupe/i);

  const christmas = buildDailyLiturgyBundle('2026-12-25');
  assert.match(christmas.artwork.imagePath, /artwork_nativity_baroque/);
  assert.match(christmas.artwork.title, /Natividad/i);

  const goodFriday = buildDailyLiturgyBundle('2026-04-03');
  assert.match(goodFriday.artwork.imagePath, /artwork_passion_agony/);

  const easterSunday = buildDailyLiturgyBundle('2026-04-05');
  assert.match(easterSunday.artwork.imagePath, /artwork_easter_resurrection/);
  assert.match(easterSunday.artwork.title, /Resurrección/i);

  const dec15 = buildDailyLiturgyBundle('2026-12-15');
  const dec16 = buildDailyLiturgyBundle('2026-12-16');
  assert.notEqual(dec15.artwork.imagePath, dec16.artwork.imagePath);
  assert.notEqual(dec15.artwork.title, dec16.artwork.title);
});

