// server/apiApp.ts
import "dotenv/config";
import { randomUUID } from "node:crypto";
import express from "express";
import { GoogleGenAI } from "@google/genai";
import { PDFDocument } from "pdf-lib";

// src/lib/readingsParser.ts
var NAMED_ENTITIES = {
  aacute: "\xE1",
  eacute: "\xE9",
  iacute: "\xED",
  oacute: "\xF3",
  uacute: "\xFA",
  uuml: "\xFC",
  ntilde: "\xF1",
  Aacute: "\xC1",
  Eacute: "\xC9",
  Iacute: "\xCD",
  Oacute: "\xD3",
  Uacute: "\xDA",
  Uuml: "\xDC",
  Ntilde: "\xD1",
  iquest: "\xBF",
  iexcl: "\xA1",
  laquo: "\xAB",
  raquo: "\xBB",
  ldquo: "\u201C",
  rdquo: "\u201D",
  lsquo: "\u2018",
  rsquo: "\u2019",
  mdash: "\u2014",
  ndash: "\u2013",
  hellip: "\u2026",
  nbsp: " ",
  amp: "&",
  quot: '"',
  apos: "'",
  lt: "<",
  gt: ">"
};
var MONTHS_ES = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre"
];
function decodeHtmlEntities(input) {
  return input.replace(/&#x([0-9a-f]+);/gi, (_m, hex) => {
    const code = Number.parseInt(hex, 16);
    return Number.isFinite(code) ? String.fromCodePoint(code) : "";
  }).replace(/&#(\d+);/g, (_m, dec) => {
    const code = Number.parseInt(dec, 10);
    return Number.isFinite(code) ? String.fromCodePoint(code) : "";
  }).replace(/&nbsp\b;?/gi, " ").replace(/&([a-zA-Z]+);/g, (full, name) => NAMED_ENTITIES[name] ?? full);
}
function cleanInlineText(html) {
  return decodeHtmlEntities(html.replace(/<[^>]+>/g, " ")).replace(/\u00a0/g, " ").replace(/\s+/g, " ").trim();
}
function htmlToParagraphs(html) {
  const withoutScripts = html.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<style[\s\S]*?<\/style>/gi, "");
  const splitByParagraph = withoutScripts.replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n\n").replace(/<p[^>]*>/gi, "").replace(/<[^>]+>/g, " ");
  const decoded = decodeHtmlEntities(splitByParagraph).replace(/\u00a0/g, " ");
  return decoded.split(/\n{2,}/).map(
    (block) => block.split("\n").map((line) => line.replace(/\s+/g, " ").trim()).filter(Boolean).join(" ")
  ).filter(Boolean);
}
function htmlToLines(html) {
  const normalized = html.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<br\s*\/?>/gi, "\n").replace(/<\/(?:p|div|h[1-6]|li)>/gi, "\n").replace(/<[^>]+>/g, " ");
  return decodeHtmlEntities(normalized).replace(/\u00a0/g, " ").split("\n").map((line) => line.replace(/\s+/g, " ").trim()).filter(Boolean);
}
function splitVerseParagraphsPreservingStanzas(html) {
  const rawParagraphs = html.split(/<\/p>/i).map((p) => p.replace(/<p[^>]*>/gi, "").trim()).filter(Boolean);
  if (rawParagraphs.length === 0) {
    return htmlToParagraphs(html);
  }
  return rawParagraphs.map((p) => {
    const lines = p.replace(/<br\s*\/?>/gi, "\n").replace(/<[^>]+>/g, " ");
    return decodeHtmlEntities(lines).replace(/\u00a0/g, " ").split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter(Boolean).join("\n");
  }).filter(Boolean);
}
function parseReadingBlock(blockHtml, id, label, defaultTitle) {
  const paragraphs = htmlToParagraphs(blockHtml);
  let citation = "";
  let title = defaultTitle;
  let bodyStartIdx = 0;
  for (let i = 0; i < Math.min(3, paragraphs.length); i++) {
    const candidate = paragraphs[i];
    if (/^(primera|segunda)\s+lectura$/i.test(candidate)) {
      bodyStartIdx = i + 1;
      continue;
    }
    if (/^lectura\s+d/i.test(candidate) || /^de\s+la\s+carta/i.test(candidate) || /^del\s+(?:libro|santo|profeta)/i.test(candidate)) {
      title = candidate;
      const inlineCite = candidate.match(/([1-3]?\s*[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+\s+\d+[,:\s].*)$/);
      if (inlineCite && /\d/.test(inlineCite[1])) {
        citation = inlineCite[1].trim();
      }
      bodyStartIdx = i + 1;
      continue;
    }
    const isStandaloneCitation = /^(?:[1-3]\s*)?[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+(?:\s+(?:de|del|de\s+los)\s+[A-ZÁÉÍÓÚÑa-záéíóúñ]+)?\s+\d+\s*,\s*[\d\s.,;a-z\-–]+$/i.test(
      candidate
    ) && candidate.length < 90;
    if (isStandaloneCitation || !citation && /\d+\s*,\s*\d+/.test(candidate) && candidate.length < 90) {
      if (!citation || candidate.length <= citation.length + 12) {
        citation = candidate;
      }
      bodyStartIdx = i + 1;
      continue;
    }
    break;
  }
  const body = paragraphs.slice(bodyStartIdx);
  return {
    id,
    label,
    citation: citation || label,
    title,
    paragraphs: body.length > 0 ? body : paragraphs
  };
}
function parseVaticanNewsReadings(html, dateStr, sourceUrl, supplementalPsalm, supplementalAcclamation) {
  const sections = [
    ...html.matchAll(
      /<section[^>]*class="[^"]*section--evidence[^"]*"[^>]*>([\s\S]*?)<\/section>/gi
    )
  ].map((m) => m[1]);
  let readingHtml = "";
  let gospelHtml = "";
  let popeHtml = "";
  for (const sec of sections) {
    const h2 = cleanInlineText(sec.match(/<h2[^>]*>([\s\S]*?)<\/h2>/i)?.[1] ?? "");
    const contentMatch = sec.match(
      /<div[^>]*class="[^"]*section__content[^"]*"[^>]*>([\s\S]*?)<\/div>/i
    );
    const body = contentMatch ? contentMatch[1] : sec;
    if (/lecturas?\s+del\s+d[ií]a/i.test(h2)) {
      readingHtml = body;
    } else if (/evangelio\s+del\s+d[ií]a/i.test(h2)) {
      gospelHtml = body;
    } else if (/palabras\s+de\s+los\s+papas/i.test(h2)) {
      popeHtml = body;
    }
  }
  if (!readingHtml || !gospelHtml) {
    return null;
  }
  let primeraLectura;
  let segundaLectura;
  const segundaSplit = readingHtml.search(
    /<(?:p|h[2-4]|strong)[^>]*>\s*Segunda\s+lectura\b/i
  );
  if (segundaSplit !== -1) {
    const firstPart = readingHtml.slice(0, segundaSplit);
    const secondPart = readingHtml.slice(segundaSplit);
    primeraLectura = parseReadingBlock(
      firstPart,
      `vn-1-${dateStr}`,
      "Primera Lectura",
      "Primera Lectura (Vatican News)"
    );
    segundaLectura = parseReadingBlock(
      secondPart,
      `vn-2-${dateStr}`,
      "Segunda Lectura",
      "Segunda Lectura (Vatican News)"
    );
  } else {
    primeraLectura = parseReadingBlock(
      readingHtml,
      `vn-1-${dateStr}`,
      "Primera Lectura",
      "Lectura del d\xEDa (Vatican News)"
    );
  }
  const evangelio = parseReadingBlock(
    gospelHtml,
    `vn-ev-${dateStr}`,
    "Santo Evangelio",
    "Evangelio del d\xEDa (Vatican News)"
  );
  const popeParagraphs = popeHtml ? htmlToParagraphs(popeHtml) : [];
  const salmoResponsorial = supplementalPsalm ? {
    ...supplementalPsalm,
    label: "Salmo Responsorial (Leccionario del d\xEDa \xB7 complemento)"
  } : {
    id: `vn-salmo-${dateStr}`,
    label: "Salmo Responsorial",
    citation: "Leccionario del d\xEDa",
    title: "Salmo no publicado en la p\xE1gina de Vatican News",
    response: "Nota: Vatican News publica Lectura(s), Evangelio y Comentario Papal.",
    paragraphs: [
      'Para rezar el Salmo Responsorial completo de este d\xEDa, selecciona "Dominicos \u2014 Evangelio del d\xEDa" o "Arquidi\xF3cesis de Guadalajara".'
    ]
  };
  return {
    optionLabel: `Lecturas sincronizadas \xB7 Vatican News (${dateStr})`,
    primeraLectura,
    salmoResponsorial,
    ...segundaLectura ? { segundaLectura } : {},
    aclamacion: supplementalAcclamation || "Aleluya, aleluya. Escuchen la Palabra de Dios anunciada en este d\xEDa.",
    evangelio,
    euchologyNote: "Fuente activa: Vatican News \u2014 Evangelio de hoy (Santa Sede). Mantiene comuni\xF3n con la proclamaci\xF3n universal del d\xEDa.",
    sourceId: "vatican_news",
    sourceName: "Vatican News \u2014 Evangelio de hoy",
    sourceUrl,
    sourceSyncNote: supplementalPsalm ? "Lecturas y comentario papal tomados en directo de Vatican News; Salmo completado con el Leccionario oficial del mismo d\xEDa." : "Lecturas y comentario papal tomados en directo de Vatican News.",
    ...popeParagraphs.length > 0 ? {
      sourceReflectionTitle: "Las palabras de los Papas",
      sourceReflectionAuthor: "Vatican News \xB7 Magisterio Pontificio",
      sourceReflectionParagraphs: popeParagraphs
    } : {}
  };
}
function extractDominicosLecturasHref(html) {
  const m = html.match(/href="([^"]*\/predicacion\/homilia\/[^"]*\/lecturas\/)"/i);
  if (!m) return null;
  const href = m[1];
  return href.startsWith("http") ? href : `https://www.dominicos.org${href}`;
}
function parseDominicosReadings(html, dateStr, sourceUrl, homilyHtml) {
  const mainSlice = html.replace(/<div[^>]*class="[^"]*cinto-whats[^"]*"[\s\S]*?<a name="escuchar"><\/a>/gi, "").replace(/<div[^>]*class="[^"]*embed-responsive[^"]*"[\s\S]*?<\/div>/gi, "");
  const extractSection = (headingPattern) => {
    const h2Matches = [...mainSlice.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/gi)];
    for (let i = 0; i < h2Matches.length; i++) {
      const heading = cleanInlineText(h2Matches[i][1]);
      if (!headingPattern.test(heading)) continue;
      const start = (h2Matches[i].index ?? 0) + h2Matches[i][0].length;
      const end = i + 1 < h2Matches.length && h2Matches[i + 1].index !== void 0 ? h2Matches[i + 1].index : mainSlice.length;
      let segment = mainSlice.slice(start, end);
      const h3Match = segment.match(/^\s*<h3[^>]*>([\s\S]*?)<\/h3>/i);
      const h3 = h3Match ? cleanInlineText(h3Match[1]) : "";
      if (h3Match) {
        segment = segment.slice(h3Match[0].length);
      }
      const cutoff = segment.search(/<\/div>\s*<\/section>|<section|<footer/i);
      if (cutoff !== -1) segment = segment.slice(0, cutoff);
      return { h3, bodyHtml: segment };
    }
    return null;
  };
  const firstSec = extractSection(/^Primera\s+lectura/i);
  const psalmSec = extractSection(/^Salmo(?:\s+de\s+hoy)?/i);
  const secondSec = extractSection(/^Segunda\s+lectura/i);
  const gospelSec = extractSection(/^Evangelio\s+del\s+d[ií]a/i);
  if (!firstSec || !gospelSec) {
    return null;
  }
  const parseCitationAndTitle = (rawH3, fallbackLabel) => {
    if (!rawH3) return { citation: fallbackLabel, title: fallbackLabel };
    const citeMatch = rawH3.match(/([1-3]?\s*[A-ZÁÉÍÓÚÑ][a-záéíóúñ]+\s+\d+[^]*)$/);
    return {
      citation: citeMatch ? citeMatch[1].trim() : rawH3,
      title: rawH3
    };
  };
  const firstMeta = parseCitationAndTitle(firstSec.h3, "Primera Lectura");
  const firstParagraphs = htmlToParagraphs(firstSec.bodyHtml);
  let salmoResponsorial = {
    id: `dom-salmo-${dateStr}`,
    label: "Salmo Responsorial",
    citation: "Salmo del d\xEDa",
    title: "Salmo Responsorial",
    paragraphs: [],
    stanzas: []
  };
  if (psalmSec) {
    const respMatch = psalmSec.h3.match(/R\/?\.?\s*(.+)$/i);
    const citationPart = respMatch ? psalmSec.h3.slice(0, respMatch.index).trim() : psalmSec.h3;
    const responseText = respMatch ? `R/. ${respMatch[1].trim()}` : void 0;
    const stanzas = splitVerseParagraphsPreservingStanzas(psalmSec.bodyHtml);
    salmoResponsorial = {
      id: `dom-salmo-${dateStr}`,
      label: "Salmo Responsorial",
      citation: citationPart || "Salmo del d\xEDa",
      title: citationPart || "Salmo del d\xEDa",
      response: responseText,
      paragraphs: [],
      stanzas
    };
  }
  let segundaLectura;
  if (secondSec) {
    const secMeta = parseCitationAndTitle(secondSec.h3, "Segunda Lectura");
    const secParagraphs = htmlToParagraphs(secondSec.bodyHtml);
    if (secParagraphs.length > 0) {
      segundaLectura = {
        id: `dom-2-${dateStr}`,
        label: "Segunda Lectura",
        citation: secMeta.citation,
        title: secMeta.title,
        paragraphs: secParagraphs
      };
    }
  }
  const gospelMeta = parseCitationAndTitle(gospelSec.h3, "Santo Evangelio");
  const gospelParagraphs = htmlToParagraphs(gospelSec.bodyHtml);
  const reflectionSourceHtml = homilyHtml || mainSlice;
  const reflectionAuthorMatch = reflectionSourceHtml.match(
    /<meta[^>]*content="([^"]+)"[^>]*name="author"/i
  );
  const reflectionH2Matches = [
    ...reflectionSourceHtml.matchAll(/<h2[^>]*>([\s\S]*?)<\/h2>/gi)
  ];
  let reflectionTitle = "";
  let reflectionParagraphs = [];
  for (let i = 0; i < reflectionH2Matches.length; i++) {
    const headingText = cleanInlineText(reflectionH2Matches[i][1]);
    if (!/^(?:Reflexi[oó]n\s+del\s+Evangelio|Introducci[oó]n\s+a\s+la\s+homil[ií]a)/i.test(headingText)) {
      continue;
    }
    const start = (reflectionH2Matches[i].index ?? 0) + reflectionH2Matches[i][0].length;
    const end = i + 1 < reflectionH2Matches.length && reflectionH2Matches[i + 1].index !== void 0 ? reflectionH2Matches[i + 1].index : reflectionSourceHtml.length;
    let bodySeg = reflectionSourceHtml.slice(start, end);
    const h3M = bodySeg.match(/^\s*<h3[^>]*>([\s\S]*?)<\/h3>/i);
    if (h3M) {
      reflectionTitle = cleanInlineText(h3M[1]);
      bodySeg = bodySeg.slice(h3M[0].length);
    }
    const stopIdx = bodySeg.search(/<section|<div[^>]*class="[^"]*(?:autor|recomen)|<\/main>|<footer/i);
    if (stopIdx !== -1) bodySeg = bodySeg.slice(0, stopIdx);
    reflectionParagraphs = htmlToParagraphs(bodySeg).filter(
      (p) => !/whatsapp|youtube|suscribirme/i.test(p)
    );
    break;
  }
  return {
    optionLabel: `Lecturas sincronizadas \xB7 Dominicos (${dateStr})`,
    primeraLectura: {
      id: `dom-1-${dateStr}`,
      label: "Primera Lectura",
      citation: firstMeta.citation,
      title: firstMeta.title,
      paragraphs: firstParagraphs
    },
    salmoResponsorial,
    ...segundaLectura ? { segundaLectura } : {},
    aclamacion: "Aleluya, aleluya. Palabra del Se\xF1or proclamada por la Iglesia.",
    evangelio: {
      id: `dom-ev-${dateStr}`,
      label: "Santo Evangelio",
      citation: gospelMeta.citation,
      title: gospelMeta.title,
      paragraphs: gospelParagraphs
    },
    euchologyNote: "Fuente activa: Dominicos.org (Leccionario en espa\xF1ol con pauta b\xEDblica y homil\xE9tica de la Orden de Predicadores).",
    sourceId: "dominicos",
    sourceName: "Dominicos \u2014 Evangelio del d\xEDa",
    sourceUrl,
    sourceSyncNote: "Lecturas y comentario tomados en directo de Dominicos.org para la fecha seleccionada.",
    ...reflectionParagraphs.length > 0 ? {
      sourceReflectionTitle: reflectionTitle || "Reflexi\xF3n del Evangelio de hoy",
      sourceReflectionAuthor: reflectionAuthorMatch?.[1] ? decodeHtmlEntities(reflectionAuthorMatch[1]).trim() : "Orden de Predicadores (Dominicos)",
      sourceReflectionParagraphs: reflectionParagraphs
    } : {}
  };
}
function gdlPageMatchesDate(html, dateStr) {
  const mDate = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!mDate) return false;
  const year = mDate[1];
  const monthIdx = Number(mDate[2]) - 1;
  const dayNum = Number(mDate[3]);
  const monthName = MONTHS_ES[monthIdx];
  if (!monthName) return false;
  const tituMatch = html.match(/<div\s+id="titu">\s*(\d{1,2}\s+de\s+[a-záéíóú]+\s+del?\s+\d{4})\s*<\/div>/i);
  if (!tituMatch) return false;
  const header = cleanInlineText(tituMatch[1]).toLowerCase();
  return header.includes(`${dayNum} de ${monthName}`) && header.includes(year);
}
function parseGuadalajaraReadings(html, dateStr, sourceUrl) {
  if (!gdlPageMatchesDate(html, dateStr)) {
    return null;
  }
  const startIdx = html.indexOf('<div id="titu">');
  const trimmedStart = startIdx !== -1 ? html.slice(startIdx) : html;
  const endIdx = trimmedStart.indexOf("<!-- ENLACES PRINCIPALES -->");
  let contentHtml = endIdx !== -1 ? trimmedStart.slice(0, endIdx) : trimmedStart;
  const firstReadingPos = contentHtml.search(/<strong>\s*PRIMERA\s+LECTURA\s*<\/strong>/i);
  if (firstReadingPos !== -1) {
    const afterFirst = contentHtml.slice(firstReadingPos);
    const secondMassMarker = afterFirst.search(
      /(?:En\s+la\s+Misa\s+(?:Vespertina|de\s+la\s+Vigilia|de\s+medianoche|de\s+la\s+aurora|del\s+d[ií]a)|Misa\s+Vespertina\s+de\s+la\s+Vigilia|Misa\s+de\s+la\s+Vigilia)/i
    );
    if (secondMassMarker > 200) {
      contentHtml = contentHtml.slice(0, firstReadingPos + secondMassMarker);
    }
  }
  const markers = [
    "ANT\xCDFONA DE ENTRADA",
    "ORACI\xD3N COLECTA",
    "PRIMERA LECTURA",
    "SALMO RESPONSORIAL",
    "SEGUNDA LECTURA",
    "ACLAMACI\xD3N ANTES DEL EVANGELIO",
    "EVANGELIO",
    "REFLEXI\xD3N:",
    "ORACI\xD3N SOBRE LAS OFRENDAS",
    "ANT\xCDFONA DE LA COMUNI\xD3N",
    "ORACI\xD3N DESPU\xC9S DE LA COMUNI\xD3N"
  ];
  const found = [];
  for (const key of markers) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`<strong>\\s*${escaped}\\s*<\\/strong>`, "i");
    const m = re.exec(contentHtml);
    if (m && m.index !== void 0) {
      found.push({ key, idx: m.index, afterTagIdx: m.index + m[0].length });
    }
  }
  found.sort((a, b) => a.idx - b.idx);
  const getSectionHtml = (key) => {
    const pos = found.findIndex((f) => f.key === key);
    if (pos === -1) return "";
    const start = found[pos].afterTagIdx;
    const end = pos + 1 < found.length ? found[pos + 1].idx : contentHtml.length;
    return contentHtml.slice(start, end);
  };
  const firstHtml = getSectionHtml("PRIMERA LECTURA");
  const psalmHtml = getSectionHtml("SALMO RESPONSORIAL");
  const secondHtml = getSectionHtml("SEGUNDA LECTURA");
  const acclamHtml = getSectionHtml("ACLAMACI\xD3N ANTES DEL EVANGELIO");
  const gospelHtml = getSectionHtml("EVANGELIO");
  if (!firstHtml || !gospelHtml) {
    return null;
  }
  const parseGdlProse = (segHtml, id, label, defaultTitle) => {
    const lines = htmlToLines(segHtml);
    let introNote = "";
    let citation = "";
    let title = defaultTitle;
    const bodyLines = [];
    for (const line of lines) {
      if (/^Palabra\s+(?:de\s+Dios|del\s+Señor)\.?$/i.test(line)) continue;
      if (!introNote && !citation && line.startsWith("[") && line.endsWith("]")) {
        introNote = line.slice(1, -1).trim();
        continue;
      }
      if (!citation && bodyLines.length === 0 && /^(Del|De\s+la|Lectura|De\s+los)/i.test(line)) {
        title = introNote ? `${line} \u2014 \xAB${introNote}\xBB` : line;
        const citeMatch = line.match(/(\d+[\d,.\s\-a-d]+)$/);
        citation = citeMatch ? line.replace(/^(Del|De\s+la|De\s+los)\s+/i, "").trim() : line;
        continue;
      }
      bodyLines.push(line);
    }
    return {
      id,
      label,
      citation: citation || label,
      title,
      paragraphs: bodyLines.length > 0 ? bodyLines : lines
    };
  };
  const primeraLectura = parseGdlProse(
    firstHtml,
    `gdl-1-${dateStr}`,
    "Primera Lectura",
    "Primera Lectura (Leccionario CEM)"
  );
  const segundaLectura = secondHtml ? parseGdlProse(
    secondHtml,
    `gdl-2-${dateStr}`,
    "Segunda Lectura",
    "Segunda Lectura (Leccionario CEM)"
  ) : void 0;
  const evangelio = parseGdlProse(
    gospelHtml,
    `gdl-ev-${dateStr}`,
    "Santo Evangelio",
    "Santo Evangelio (Leccionario CEM)"
  );
  const psalmLines = htmlToLines(psalmHtml);
  let psalmCitation = "Salmo Responsorial";
  let psalmResponse = "";
  const psalmStanzas = [];
  for (const line of psalmLines) {
    if (psalmCitation === "Salmo Responsorial" && /^(?:del\s+)?salmo\b/i.test(line)) {
      psalmCitation = line.replace(/^del\s+/i, "").trim();
      continue;
    }
    if (!psalmResponse && /^R\.\s*/i.test(line)) {
      psalmResponse = line.replace(/^R\.\s*/i, "R/. ").trim();
      continue;
    }
    const cleanStanza = line.replace(/\s*R\.\s*$/i, "").trim();
    if (cleanStanza) {
      psalmStanzas.push(cleanStanza);
    }
  }
  const acclamLines = htmlToLines(acclamHtml).filter(
    (l) => !/^R\.\s*Aleluya\.?$/i.test(l)
  );
  const aclamacion = acclamLines.join(" ") || "R/. Aleluya, aleluya.";
  const reflectionParagraphs = htmlToParagraphs(getSectionHtml("REFLEXI\xD3N:"));
  const stripTrailingRef = (txt) => txt.replace(/^Cfr\.\s*[^\n]+\n?/i, "").trim();
  const entradaLines = htmlToLines(getSectionHtml("ANT\xCDFONA DE ENTRADA"));
  const entradaCfr = /^Cfr\./i.test(entradaLines[0] || "") ? entradaLines.slice(1) : entradaLines;
  const comunionLines = htmlToLines(getSectionHtml("ANT\xCDFONA DE LA COMUNI\xD3N"));
  const comunionCfr = /^Cfr\./i.test(comunionLines[0] || "") ? comunionLines.slice(1) : comunionLines;
  const colectaText = htmlToParagraphs(getSectionHtml("ORACI\xD3N COLECTA")).join(" ");
  const ofrendasText = htmlToParagraphs(getSectionHtml("ORACI\xD3N SOBRE LAS OFRENDAS")).join(" ");
  const despuesText = htmlToParagraphs(getSectionHtml("ORACI\xD3N DESPU\xC9S DE LA COMUNI\xD3N")).join(" ");
  const euchologyPatch = {
    ...entradaCfr.length > 0 ? { entradaAntiphon: stripTrailingRef(entradaCfr.join(" ")) } : {},
    ...colectaText ? { colecta: colectaText } : {},
    ...ofrendasText ? { sobreLasOfrendas: ofrendasText } : {},
    ...comunionCfr.length > 0 ? { comunionAntiphon: stripTrailingRef(comunionCfr.join(" ")) } : {},
    ...despuesText ? { despuesDeLaComunion: despuesText } : {},
    cemReference: `Misal Romano y Leccionario CEM \xB7 Arquidi\xF3cesis de Guadalajara (${dateStr})`
  };
  return {
    readings: {
      optionLabel: `Lecturas sincronizadas \xB7 Arquidi\xF3cesis de Guadalajara (${dateStr})`,
      primeraLectura,
      salmoResponsorial: {
        id: `gdl-salmo-${dateStr}`,
        label: "Salmo Responsorial",
        citation: psalmCitation,
        title: psalmCitation,
        response: psalmResponse || void 0,
        paragraphs: [],
        stanzas: psalmStanzas
      },
      ...segundaLectura ? { segundaLectura } : {},
      aclamacion,
      evangelio,
      euchologyNote: `Fuente activa: Arquidi\xF3cesis de Guadalajara (Leccionario oficial en M\xE9xico y Misal Romano CEM para el ${dateStr}).`,
      sourceId: "arquidiocesis_gdl",
      sourceName: "Arquidi\xF3cesis de Guadalajara",
      sourceUrl,
      sourceSyncNote: "Lecturas y eucolog\xEDa del Misal Romano CEM sincronizadas en directo desde Arquidi\xF3cesis de Guadalajara.",
      ...reflectionParagraphs.length > 0 ? {
        sourceReflectionTitle: "Reflexi\xF3n pastoral del d\xEDa",
        sourceReflectionAuthor: "Arquidi\xF3cesis de Guadalajara",
        sourceReflectionParagraphs: reflectionParagraphs
      } : {}
    },
    euchologyPatch
  };
}
function parseEvangelizoReadings(rawHtml, dateStr, sourceUrl, commentHtml) {
  if (/Error\s*:\s*wrong\s+param|Must\s+be\s+less\s+than\s+30\s+days/i.test(rawHtml)) {
    return null;
  }
  const cleanedLines = rawHtml.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<br\s*\/?>/gi, "\n").replace(/<\/(?:p|div|h[1-6])>/gi, "\n").replace(/<[^>]+>/g, " ");
  const lines = decodeHtmlEntities(cleanedLines).replace(/\u00a0/g, " ").split("\n").map((l) => l.replace(/\s+/g, " ").trim()).filter((l) => l.length > 0 && !/evangeliodeldia\.org|suscr[ií]bete|copyright/i.test(l));
  if (lines.length < 6) return null;
  const buckets = {
    first: { heading: "", lines: [] },
    psalm: { heading: "", lines: [] },
    second: { heading: "", lines: [] },
    gospel: { heading: "", lines: [] }
  };
  let active = null;
  let seenFirst = false;
  const isReadingHeader = (line) => {
    if (line.length > 140) return false;
    return /^(?:Lectura\s+d|De\s+la\s+carta|Del\s+libro|Del\s+profeta|De\s+los\s+Hechos|Del\s+Apocalipsis|Libro\s+de|Primera\s+lectura|Segunda\s+lectura|Salmo\b|Evangelio\b)/i.test(
      line
    );
  };
  for (const line of lines) {
    if (/^Palabra\s+(?:de\s+Dios|del\s+Señor)\.?$/i.test(line)) continue;
    if (/^(?:Lectura\s+del\s+santo\s+Evangelio|Evangelio\s+seg[úu]n)/i.test(line) && line.length < 160) {
      active = "gospel";
      buckets.gospel.heading = line;
      continue;
    }
    if (/^(?:Salmo(?:\s+responsorial)?\s+\d+|Libro\s+de\s+los\s+Salmos)/i.test(line) && line.length < 120) {
      active = "psalm";
      buckets.psalm.heading = line;
      continue;
    }
    if (active !== "gospel" && isReadingHeader(line) && (/\d+\s*[,.:\s]\s*\d+/.test(line) || /^(?:Primera|Segunda)\s+lectura/i.test(line))) {
      if (!seenFirst && !/^Segunda\s+lectura/i.test(line)) {
        seenFirst = true;
        active = "first";
        buckets.first.heading = line;
      } else if (active === "psalm" || /^Segunda\s+lectura/i.test(line)) {
        active = "second";
        buckets.second.heading = line;
      } else if (active === "first" && buckets.first.lines.length === 0) {
        buckets.first.heading = `${buckets.first.heading} ${line}`.trim();
      } else {
        active = "first";
        buckets.first.heading = line;
      }
      continue;
    }
    if (!active) {
      if (/^(?:Lunes|Martes|Miércoles|Jueves|Viernes|Sábado|Domingo|Tiempo|Semana|\d+\s+de\s+)/i.test(line)) {
        continue;
      }
      if (line.length > 50) {
        active = "first";
        seenFirst = true;
        buckets.first.lines.push(line);
      }
      continue;
    }
    buckets[active].lines.push(line);
  }
  if (buckets.first.lines.length === 0 || buckets.gospel.lines.length === 0) {
    return null;
  }
  const extractCitation = (heading, fallback) => {
    const match = heading.match(/([1-3]?\s*[A-ZÁÉÍÓÚÑa-záéíóúñ.]+\s+\d+[,\s.\d\-a-zA-Z]*)$/);
    return match ? match[1].trim() : heading || fallback;
  };
  let psalmResponse;
  const psalmStanzas = [];
  for (const line of buckets.psalm.lines) {
    if (!psalmResponse && /^(?:R\/?\.?\s*|Resp\.?\s*)/i.test(line)) {
      psalmResponse = line.replace(/^(?:R\/?\.?\s*|Resp\.?\s*)/i, "R/. ").trim();
      continue;
    }
    psalmStanzas.push(line);
  }
  const commentParagraphs = commentHtml ? htmlToParagraphs(commentHtml).filter(
    (p) => p.length > 25 && !/evangeliodeldia\.org|copyright/i.test(p)
  ) : [];
  return {
    optionLabel: `Lecturas del d\xEDa \xB7 CEM / Appostolica (${dateStr})`,
    primeraLectura: {
      id: `evz-1-${dateStr}`,
      label: "Primera Lectura",
      citation: extractCitation(buckets.first.heading, "Primera Lectura"),
      title: buckets.first.heading || "Primera Lectura",
      paragraphs: buckets.first.lines
    },
    salmoResponsorial: {
      id: `evz-salmo-${dateStr}`,
      label: "Salmo Responsorial",
      citation: extractCitation(buckets.psalm.heading, "Salmo Responsorial"),
      title: buckets.psalm.heading || "Salmo Responsorial",
      response: psalmResponse,
      paragraphs: [],
      stanzas: psalmStanzas
    },
    ...buckets.second.lines.length > 0 ? {
      segundaLectura: {
        id: `evz-2-${dateStr}`,
        label: "Segunda Lectura",
        citation: extractCitation(buckets.second.heading, "Segunda Lectura"),
        title: buckets.second.heading || "Segunda Lectura",
        paragraphs: buckets.second.lines
      }
    } : {},
    aclamacion: "Aleluya, aleluya.",
    evangelio: {
      id: `evz-ev-${dateStr}`,
      label: "Santo Evangelio",
      citation: extractCitation(buckets.gospel.heading, "Santo Evangelio"),
      title: buckets.gospel.heading || "Santo Evangelio",
      paragraphs: buckets.gospel.lines
    },
    euchologyNote: "Referencia CEM \xB7 Appostolica. Appostolica opera como aplicaci\xF3n m\xF3vil sin portal web p\xFAblico; se muestran las lecturas completas en espa\xF1ol del d\xEDa.",
    sourceId: "cem_appostolica",
    sourceName: "CEM \xB7 Appostolica",
    sourceUrl,
    sourceSyncNote: "Appostolica es una aplicaci\xF3n m\xF3vil de la CEM sin API web p\xFAblica; lecturas sincronizadas en espa\xF1ol para este d\xEDa.",
    ...commentParagraphs.length > 0 ? {
      sourceReflectionTitle: "Comentario espiritual del d\xEDa",
      sourceReflectionAuthor: "Tradici\xF3n patr\xEDstica / Evangelio del d\xEDa",
      sourceReflectionParagraphs: commentParagraphs
    } : {}
  };
}

// src/lib/santoralParser.ts
var MONTHS_ES2 = [
  "enero",
  "febrero",
  "marzo",
  "abril",
  "mayo",
  "junio",
  "julio",
  "agosto",
  "septiembre",
  "octubre",
  "noviembre",
  "diciembre"
];
var FEMININE_SAINT_NAMES = /* @__PURE__ */ new Set([
  "adelaida",
  "\xE1gueda",
  "agueda",
  "\xE1nge",
  "\xE1ngela",
  "angela",
  "ana",
  "anastasia",
  "antonia",
  "b\xE1rbara",
  "barbara",
  "beatriz",
  "benita",
  "bernadette",
  "br\xEDgida",
  "brigida",
  "catalina",
  "cecilia",
  "clara",
  "clotilde",
  "cristina",
  "dorotea",
  "eduarda",
  "elena",
  "elizabeth",
  "emma",
  "escol\xE1stica",
  "escolastica",
  "ester",
  "eugenia",
  "eulalia",
  "eva",
  "fabiola",
  "faustina",
  "felicidad",
  "francisca",
  "genoveva",
  "gertrudis",
  "helena",
  "hildegarda",
  "in\xE9s",
  "ines",
  "irene",
  "isabel",
  "jacinta",
  "josefina",
  "juana",
  "judit",
  "julia",
  "juliana",
  "julita",
  "justa",
  "laura",
  "leonor",
  "luc\xEDa",
  "lucia",
  "luisa",
  "magdalena",
  "margarita",
  "mar\xEDa",
  "maria",
  "marta",
  "matilde",
  "m\xF3nica",
  "monica",
  "natalia",
  "olga",
  "paula",
  "paulina",
  "perpetua",
  "petronila",
  "prisca",
  "raquel",
  "rebeca",
  "rita",
  "rosa",
  "rosal\xEDa",
  "rosalia",
  "rufina",
  "rut",
  "sabina",
  "salom\xE9",
  "salome",
  "sara",
  "sof\xEDa",
  "sofia",
  "susana",
  "teresa",
  "teresita",
  "\xFArsula",
  "ursula",
  "valeria",
  "ver\xF3nica",
  "veronica",
  "victoria",
  "zita"
]);
var FEMININE_TITLE_CLUES = /\b(virgen|mártir.*virgen|emperatriz|reina|religiosa|fundadora|viuda|abadesa|mística|monja|princesa|madre|esposa|hermanas|dama)\b/i;
function isSafeVaticanSantosUrl(rawHref) {
  if (!rawHref || typeof rawHref !== "string") return void 0;
  const trimmed = rawHref.trim();
  if (!trimmed) return void 0;
  try {
    const resolved = trimmed.startsWith("/") ? new URL(`https://www.vaticannews.va${trimmed}`) : new URL(trimmed);
    if (resolved.protocol === "https:" && resolved.hostname === "www.vaticannews.va" && resolved.pathname.startsWith("/es/santos/")) {
      return resolved.toString();
    }
  } catch {
    return void 0;
  }
  return void 0;
}
function capitalizeWordStart(text) {
  if (!text) return "";
  return text.charAt(0).toUpperCase() + text.slice(1);
}
function formatShortSpanishDate(isoDate) {
  const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate);
  if (!m) return isoDate;
  const day = Number(m[3]);
  const month = MONTHS_ES2[Number(m[2]) - 1] ?? m[2];
  return `${day} de ${month}`;
}
function normalizeSaintHeading(rawHeading) {
  const cleaned = cleanInlineText(rawHeading).replace(/\s+/g, " ").trim();
  let splitIdx = -1;
  for (let i = 0; i < cleaned.length; i++) {
    if (cleaned[i] !== ",") continue;
    const after = cleaned.slice(i + 1).trim();
    const firstWord = after.split(/[\s,]+/)[0] ?? "";
    const startsLowercase = /^[a-záéíóúñ]/.test(firstWord);
    const isPluralJoinList = /^(ss\.|bb\.|beatos)\s+/i.test(cleaned) && /^[A-ZÁÉÍÓÚÑ]/.test(firstWord) && /\sy\s+[A-ZÁÉÍÓÚÑ]/i.test(after);
    if (startsLowercase || !isPluralJoinList) {
      splitIdx = i;
      break;
    }
  }
  const rawNamePart = splitIdx >= 0 ? cleaned.slice(0, splitIdx).trim() : cleaned;
  const rawTitlePart = splitIdx >= 0 ? cleaned.slice(splitIdx + 1).trim() : "";
  let normalizedName = rawNamePart;
  if (/^ss\.\s+/i.test(rawNamePart)) {
    const rest = rawNamePart.replace(/^ss\.\s+/i, "").trim();
    normalizedName = `Santos ${rest}`;
  } else if (/^sta\.\s+/i.test(rawNamePart)) {
    const rest = rawNamePart.replace(/^sta\.\s+/i, "").trim();
    normalizedName = `Santa ${rest}`;
  } else if (/^s\.\s+/i.test(rawNamePart)) {
    const rest = rawNamePart.replace(/^s\.\s+/i, "").trim();
    const firstToken = rest.split(/[\s,]+/)[0]?.toLowerCase() ?? "";
    const isFemale = FEMININE_SAINT_NAMES.has(firstToken) || FEMININE_TITLE_CLUES.test(rawTitlePart) && !/^(juan|pedro|pablo|francisco|josé|luis)/i.test(firstToken);
    normalizedName = `${isFemale ? "Santa" : "San"} ${rest}`;
  } else if (/^b\.\s+/i.test(rawNamePart)) {
    const rest = rawNamePart.replace(/^b\.\s+/i, "").trim();
    if (/mar[ií]a\s+virgen\s+de\s+guadalupe/i.test(rest)) {
      normalizedName = "Nuestra Se\xF1ora de Guadalupe (Bienaventurada Virgen Mar\xEDa)";
    } else {
      const firstToken = rest.split(/[\s,]+/)[0]?.toLowerCase() ?? "";
      const isFemale = FEMININE_SAINT_NAMES.has(firstToken) || FEMININE_TITLE_CLUES.test(rawTitlePart);
      normalizedName = `${isFemale ? "Beata" : "Beato"} ${rest}`;
    }
  } else if (/^(bb\.|beatos)\s+/i.test(rawNamePart)) {
    const rest = rawNamePart.replace(/^(bb\.|beatos)\s+/i, "").trim();
    normalizedName = `Beatos ${rest}`;
  }
  let title = rawTitlePart ? capitalizeWordStart(rawTitlePart) : "Testigo del Martirologio Romano";
  if (!rawTitlePart) {
    const roleMatch = /^((?:San|Santa|Santos|Beato|Beata|Beatos)\s+\S+(?:\s+[A-ZÁÉÍÓÚÑ][^\s]+)*)\s+((?:obispo|sacerdote|presbítero|mártir|virgen|fundador|religioso|religiosa|papa|diácono|confesor|rey|profeta)\b[\s\S]*)$/i.exec(
      normalizedName
    );
    if (roleMatch) {
      normalizedName = roleMatch[1].trim();
      title = capitalizeWordStart(roleMatch[2].trim());
    }
  }
  return {
    name: normalizedName,
    title
  };
}
function extractCenturyOrDates(text) {
  const lifespan = /\b(?:nace en|nacido en|entre los siglos)\s+([^.;,]+)/i.exec(text);
  const years = [...text.matchAll(/\b(\d{3,4})\b/g)].map((m) => Number(m[1])).filter((y) => y >= 100 && y <= 2026);
  const centuryMatch = /\b(siglos?\s+[IVXLC]+(?:\s*(?:a\.\s*C\.|d\.\s*C\.|y\s+[IVXLC]+))?)/i.exec(
    text
  );
  if (years.length >= 2) {
    const min = Math.min(...years);
    const max = Math.max(...years);
    if (max > min && max - min <= 115) {
      return `${min} \u2013 ${max}`;
    }
  }
  if (centuryMatch) {
    return capitalizeWordStart(centuryMatch[1].replace(/\s+/g, " ").trim());
  }
  if (years.length === 1) {
    return `A\xF1o ${years[0]}`;
  }
  if (lifespan && lifespan[1].length < 28) {
    return capitalizeWordStart(lifespan[1].trim());
  }
  return "Martirologio Romano";
}
function inferPatronage(title, summary) {
  const combined = `${title} ${summary}`.toLowerCase();
  if (combined.includes("enferm") || combined.includes("hospital") || combined.includes("leproso")) {
    return "Enfermos, agentes sanitarios y obras de misericordia";
  }
  if (combined.includes("m\xE1rtir") || combined.includes("martiriz")) {
    return "Fidelidad testimonial, perseguidos por la fe y fortaleza cristiana";
  }
  if (combined.includes("sacerdot") || combined.includes("presb\xEDtero") || combined.includes("p\xE1rroco")) {
    return "Sacerdotes, seminaristas y ministerio pastoral";
  }
  if (combined.includes("obispo") || combined.includes("papa")) {
    return "Pastores de la Iglesia, di\xF3cesis y comuni\xF3n eclesial";
  }
  if (combined.includes("fundador") || combined.includes("orden") || combined.includes("congregaci\xF3n")) {
    return "Vida consagrada, comunidades religiosas y discernimiento vocacional";
  }
  if (combined.includes("profeta") || combined.includes("escritura") || combined.includes("evangelio")) {
    return "Lectura orante de la Sagrada Escritura y predicadores";
  }
  if (combined.includes("misioner") || combined.includes("evangelizaci")) {
    return "Misioneros y nueva evangelizaci\xF3n";
  }
  if (combined.includes("emperatriz") || combined.includes("rey") || combined.includes("reina")) {
    return "Gobernantes cristianos, justicia social y familias";
  }
  return "Vida cristiana, oraci\xF3n perseverante y caridad fraterna";
}
function extractVaticanSaintImage(block, fallbackCaption) {
  const imgMatch = /<img\b[^>]*>/i.exec(block);
  if (!imgMatch) return {};
  const tag = imgMatch[0];
  const origMatch = /data-original="([^"]+)"/i.exec(tag);
  const srcMatch = /src="([^"]+)"/i.exec(tag);
  let rawPath = origMatch?.[1] || srcMatch?.[1] || "";
  if (!rawPath || rawPath.startsWith("data:")) return {};
  if (rawPath.startsWith("/")) {
    rawPath = `https://www.vaticannews.va${rawPath}`;
  }
  rawPath = rawPath.replace(
    /\/_jcr_content\/renditions\/cq5dam\.thumbnail\.cropped\.\d+\.\d+\.(jpe?g|png|webp)$/i,
    "/_jcr_content/renditions/cq5dam.web.1280.1280.$1"
  );
  let imageUrl;
  try {
    const parsed = new URL(rawPath);
    if (parsed.protocol === "https:" && (parsed.hostname === "www.vaticannews.va" || parsed.hostname === "upload.wikimedia.org")) {
      imageUrl = parsed.toString();
    }
  } catch {
    return {};
  }
  if (!imageUrl) return {};
  const altMatch = /alt="([^"]+)"/i.exec(tag);
  const imageCaption = altMatch ? cleanInlineText(altMatch[1]) : fallbackCaption;
  return { imageUrl, imageCaption };
}
function parseVaticanNewsSantoralList(html, isoDate, pageUrl) {
  const sections = [
    ...html.matchAll(
      /<section[^>]*class="[^"]*section--isStatic[^"]*"[^>]*>([\s\S]*?)<\/section>/gi
    )
  ];
  const dateLabel = formatShortSpanishDate(isoDate);
  const results = [];
  for (const match of sections) {
    const block = match[1];
    const h2Match = /<h2[^>]*>([\s\S]*?)<\/h2>/i.exec(block);
    if (!h2Match) continue;
    const { name, title } = normalizeSaintHeading(h2Match[1]);
    if (!name) continue;
    const paragraphs = htmlToParagraphs(block.replace(/<div[^>]*class="section__head"[\s\S]*?<\/div>/i, ""));
    const filteredParagraphs = paragraphs.filter(
      (p) => !/^leer todo\.{0,3}$/i.test(p.trim()) && p.length > 20
    );
    const biography = filteredParagraphs.join(" ").trim();
    if (!biography) continue;
    const readMoreMatch = /<a[^>]*class="[^"]*saintReadMore[^"]*"[^>]*href="([^"]+)"/i.exec(block);
    const detailUrl = isSafeVaticanSantosUrl(readMoreMatch?.[1]);
    const { imageUrl, imageCaption } = extractVaticanSaintImage(block, name);
    const rankLabel = `Martirologio Romano \xB7 ${dateLabel}`;
    results.push({
      name,
      title,
      rankLabel,
      century: extractCenturyOrDates(biography),
      patronage: inferPatronage(title, biography),
      biography,
      biographyParagraphs: filteredParagraphs,
      spiritualQuote: "",
      isMexicanOrCEM: /guadalupe|juan diego|felipe de jesús|méxico/i.test(`${name} ${biography}`),
      sourceName: "Vatican News \xB7 Santo del D\xEDa",
      sourceUrl: detailUrl ?? pageUrl,
      ...imageUrl ? { imageUrl, imageCaption } : {},
      detailUrl
    });
  }
  return results;
}
function parseVaticanNewsSaintDetail(html) {
  const startIdx = html.search(/<div[^>]*class="[^"]*santi--detail[^"]*"[^>]*>/i);
  if (startIdx < 0) return { biographyParagraphs: [] };
  const afterStart = html.slice(startIdx);
  const endMarkers = [
    afterStart.indexOf("</main>"),
    afterStart.indexOf('class="article_banner"'),
    afterStart.indexOf('id="banner-donazioni"')
  ].filter((idx) => idx > 0);
  const endIdx = endMarkers.length > 0 ? Math.min(...endMarkers) : Math.min(afterStart.length, 25e3);
  const detailChunk = afterStart.slice(0, endIdx).replace(/<figure[\s\S]*?<\/figure>/gi, "");
  const rawParagraphs = [...detailChunk.matchAll(/<p[^>]*>([\s\S]*?)<\/p>/gi)].map((m) => cleanInlineText(m[1]).replace(/([¿¡])\s+/g, "$1")).filter((p) => p.length > 35 && !/©\s*Musei Vaticani|cookie|suscr[ií]bete/i.test(p));
  let spiritualQuote;
  for (const p of rawParagraphs) {
    const qMatch = /[«“]([^»”]{24,200})[»”]/.exec(p);
    if (qMatch) {
      spiritualQuote = `\xAB${qMatch[1].replace(/([¿¡])\s+/g, "$1").trim()}\xBB`;
      break;
    }
  }
  return {
    biographyParagraphs: rawParagraphs.slice(0, 6),
    spiritualQuote
  };
}
function isSafeHttpsHostUrl(rawHref, allowedHosts, requiredPathPrefix = "/") {
  if (!rawHref || typeof rawHref !== "string") return void 0;
  try {
    const parsed = new URL(rawHref.trim());
    if (parsed.protocol === "https:" && allowedHosts.includes(parsed.hostname) && parsed.pathname.startsWith(requiredPathPrefix)) {
      return parsed.toString();
    }
  } catch {
    return void 0;
  }
  return void 0;
}
function parseSantopediaSantoralList(html, isoDate, pageUrl) {
  const dateLabel = formatShortSpanishDate(isoDate);
  const results = [];
  const seen = /* @__PURE__ */ new Set();
  const anchorRegex = /<a[^>]*href=["'](https?:\/\/(?:www\.)?santopedia\.com\/santos\/[^"'#]+)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match;
  while ((match = anchorRegex.exec(html)) !== null) {
    const rawUrl = match[1].replace(/^http:/i, "https:");
    const safeUrl = isSafeHttpsHostUrl(rawUrl, ["www.santopedia.com", "santopedia.com"], "/santos/");
    const inner = match[2];
    const cleanText = cleanInlineText(inner);
    if (!cleanText || cleanText.length < 4 || /^ver m[áa]s|^leer/i.test(cleanText)) continue;
    const titleTagMatch = /<(?:h[2-4]|strong|b)[^>]*>([\s\S]*?)<\/(?:h[2-4]|strong|b)>/i.exec(inner);
    let rawHeading = titleTagMatch ? cleanInlineText(titleTagMatch[1]) : "";
    let restText = titleTagMatch ? cleanInlineText(inner.replace(titleTagMatch[0], " ")) : cleanText;
    if (!rawHeading) {
      const firstSplit = /^([^.(]{3,65}?)(?:\s*\(([^)]+)\))?\s+(?=[A-ZÁÉÍÓÚÑ][^,]{2,})/.exec(cleanText);
      if (firstSplit && cleanText.length > 90) {
        rawHeading = firstSplit[1].trim();
        restText = cleanText.slice(firstSplit[0].length - (firstSplit[0].endsWith(" ") ? 0 : 0)).trim();
      } else {
        rawHeading = cleanText.slice(0, 80).trim();
        restText = "";
      }
    }
    let cleanedHeading = rawHeading;
    const parenCenturyMatch = /\s*\(([^)]{1,28})\)\s*$/.exec(cleanedHeading);
    const parenMeta = parenCenturyMatch?.[1]?.trim() || "";
    if (parenCenturyMatch) {
      cleanedHeading = cleanedHeading.slice(0, parenCenturyMatch.index).trim();
    }
    const { name, title } = normalizeSaintHeading(cleanedHeading);
    if (!name || name.length < 4 || seen.has(name.toLowerCase())) continue;
    seen.add(name.toLowerCase());
    const biography = restText.length >= 25 ? restText.replace(/\s*\.\.\.$/, "\u2026").trim() : `Conmemorado en el santoral cat\xF3lico del ${dateLabel} seg\xFAn el registro hagiogr\xE1fico de Santopedia.`;
    const extractedCentury = parenMeta ? parenMeta.replace(/^s\.\s*/i, "Siglo ") : extractCenturyOrDates(`${rawHeading} ${biography}`);
    results.push({
      name,
      title: title === "Testigo del Martirologio Romano" ? "Santoral cat\xF3lico" : title,
      rankLabel: `Santoral \xB7 ${dateLabel}`,
      century: extractedCentury,
      patronage: inferPatronage(title, biography),
      biography,
      biographyParagraphs: [biography],
      spiritualQuote: "",
      isMexicanOrCEM: /guadalupe|juan diego|felipe de jesús|méxico|mexican/i.test(`${name} ${biography}`),
      sourceName: "Santopedia",
      sourceUrl: safeUrl ?? pageUrl
    });
  }
  return results;
}
function parseCatholicNetSantoralRss(xml, isoDate) {
  const dateLabel = formatShortSpanishDate(isoDate);
  const results = [];
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)];
  const stripCdata2 = (raw) => raw.replace(/^<!\[CDATA\[([\s\S]*?)\]\]>$/i, "$1").trim();
  for (const itemMatch of items) {
    const block = itemMatch[1];
    const titleRaw = /<title>([\s\S]*?)<\/title>/i.exec(block)?.[1];
    const descRaw = /<description>([\s\S]*?)<\/description>/i.exec(block)?.[1];
    const linkRaw = /<link>([\s\S]*?)<\/link>/i.exec(block)?.[1];
    if (!titleRaw) continue;
    const rawTitle = cleanInlineText(stripCdata2(titleRaw));
    if (!rawTitle || rawTitle.length < 3) continue;
    let normalizedHeading = rawTitle;
    const suffixMatch = /^(.+?),\s*(Santo|Santa|Beato|Beata|Santos|Beatos)\.?$/i.exec(rawTitle);
    if (suffixMatch) {
      const prefix = suffixMatch[2].toLowerCase() === "santo" ? "San" : capitalizeWordStart(suffixMatch[2].toLowerCase());
      normalizedHeading = `${prefix} ${suffixMatch[1].trim()}`;
    }
    const { name } = normalizeSaintHeading(normalizedHeading);
    if (!name || name.length < 4) continue;
    const description = descRaw ? cleanInlineText(stripCdata2(descRaw)) : "";
    const cleanedDesc = description.replace(/,?\s*\d{1,2}\s+(?:de\s+)?[a-záéíóú]+\s*$/i, "").trim();
    const safeUrl = isSafeHttpsHostUrl(
      linkRaw ? stripCdata2(linkRaw).replace(/^http:/i, "https:") : void 0,
      ["www.es.catholic.net", "es.catholic.net"],
      "/"
    );
    const roleTitle = cleanedDesc.length >= 4 && cleanedDesc.length <= 80 ? capitalizeWordStart(cleanedDesc) : "Santo del d\xEDa";
    const biography = cleanedDesc.length >= 12 ? `${name}, ${cleanedDesc.charAt(0).toLowerCase() + cleanedDesc.slice(1)}. Memoria recogida en el santoral del ${dateLabel} (Catholic.net).` : `${name}, conmemorado por la Iglesia el ${dateLabel} (Catholic.net).`;
    results.push({
      name,
      title: roleTitle,
      rankLabel: `Santoral \xB7 ${dateLabel}`,
      century: extractCenturyOrDates(`${rawTitle} ${description}`),
      patronage: inferPatronage(roleTitle, biography),
      biography,
      biographyParagraphs: [biography],
      spiritualQuote: "",
      isMexicanOrCEM: /guadalupe|juan diego|felipe de jesús|méxico|mexican/i.test(`${name} ${biography}`),
      sourceName: "Catholic.net",
      sourceUrl: safeUrl ?? "https://es.catholic.net/op/santoral/"
    });
  }
  return results;
}
function parseEvangelizoSaintsList(html, isoDate, pageUrl) {
  const dateLabel = formatShortSpanishDate(isoDate);
  const results = [];
  const seen = /* @__PURE__ */ new Set();
  const anchorRegex = /<a[^>]*href=["']([^"']*display_saint\.php[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi;
  let match;
  while ((match = anchorRegex.exec(html)) !== null) {
    const rawHref = match[1].trim();
    const absUrl = rawHref.startsWith("http") ? rawHref.replace(/^http:/i, "https:") : `https://feed.evangelizo.org${rawHref.startsWith("/") ? "" : "/"}${rawHref}`;
    const safeUrl = isSafeHttpsHostUrl(
      absUrl,
      ["feed.evangelizo.org"],
      "/v2/"
    );
    const rawName = cleanInlineText(match[2]);
    if (!rawName || rawName.length < 4) continue;
    const { name, title } = normalizeSaintHeading(rawName);
    const low = name.toLowerCase();
    if (!name || seen.has(low)) continue;
    seen.add(low);
    results.push({
      name,
      title: title === "Testigo del Martirologio Romano" ? "Memoria del d\xEDa" : title,
      rankLabel: `Santoral \xB7 ${dateLabel}`,
      century: "Martirologio Romano",
      patronage: inferPatronage(title, name),
      biography: `${name}, inscrito en el santoral del ${dateLabel} (Evangelizo \xB7 Martirologio Romano).`,
      biographyParagraphs: [
        `${name}, inscrito en el santoral del ${dateLabel} (Evangelizo \xB7 Martirologio Romano).`
      ],
      spiritualQuote: "",
      isMexicanOrCEM: /guadalupe|juan diego|felipe de jesús|méxico|mexican/i.test(name),
      sourceName: "Evangelizo",
      sourceUrl: safeUrl ?? pageUrl
    });
  }
  return results;
}
function normalizeComparisonKey(name) {
  return name.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(
    /\b(nuestra senora|bienaventurada virgen maria|virgen|san|santa|santos|beato|beata|beatos|martir|martires|y companeros|del|de|la|los|las|el|en|von|van|st)\b/g,
    " "
  ).replace(/\b(kety|kanti)\b/g, "cancio").replace(/\b(juan\s+de\s+kety|juan\s+cancio)\b/g, "juan cancio").replace(/[^a-z0-9]+/g, " ").trim();
}
function keysReferToSameSaint(a, b) {
  if (!a || !b) return false;
  if (a === b) return true;
  const tokA = a.split(" ").filter((t) => t.length >= 3);
  const tokB = b.split(" ").filter((t) => t.length >= 3);
  if (tokA.length === 0 || tokB.length === 0) return false;
  if (tokA.length === 1 && tokB.length === 1) return tokA[0] === tokB[0];
  const setB = new Set(tokB);
  const overlap = tokA.filter((t) => setB.has(t));
  const minLen = Math.min(tokA.length, tokB.length);
  if (minLen === 1) {
    const solo = tokA.length === 1 ? tokA[0] : tokB[0];
    const GENERIC_GIVEN_NAMES = /* @__PURE__ */ new Set([
      "juan",
      "jose",
      "maria",
      "pedro",
      "pablo",
      "ana",
      "luis",
      "carlos",
      "francisco",
      "antonio",
      "manuel",
      "andres",
      "tomas",
      "miguel",
      "diego",
      "felipe",
      "santiago",
      "mateo",
      "marcos",
      "lucas",
      "martin",
      "nicolas",
      "gregorio",
      "agustin",
      "bernardo",
      "benito",
      "victoria",
      "teresa",
      "rosa",
      "clara",
      "catalina",
      "isabel",
      "margarita",
      "ines",
      "lucia",
      "marta"
    ]);
    return solo.length >= 6 && !GENERIC_GIVEN_NAMES.has(solo) && overlap.length === 1;
  }
  return overlap.length >= 2 && overlap.length >= minLen;
}
function mergeSantoralLists(cemSaints, ...sourceLists) {
  const onlyCem = cemSaints.filter((s) => s.isMexicanOrCEM);
  const merged = [];
  const mergedKeys = [];
  const absorb = (candidate) => {
    const key = normalizeComparisonKey(candidate.name);
    const existingIdx = key ? mergedKeys.findIndex((existingKey) => keysReferToSameSaint(existingKey, key)) : -1;
    if (existingIdx >= 0) {
      const current = merged[existingIdx];
      const shouldEnrichBio = candidate.biography.length > current.biography.length + 30 && !current.imageUrl;
      merged[existingIdx] = {
        ...current,
        ...current.imageUrl ? {} : candidate.imageUrl ? { imageUrl: candidate.imageUrl, imageCaption: candidate.imageCaption } : {},
        ...current.sourceUrl ? {} : candidate.sourceUrl ? { sourceUrl: candidate.sourceUrl, sourceName: candidate.sourceName } : {},
        ...shouldEnrichBio ? {
          biography: candidate.biography,
          biographyParagraphs: candidate.biographyParagraphs,
          century: candidate.century !== "Martirologio Romano" ? candidate.century : current.century,
          title: candidate.title !== "Memoria del d\xEDa" ? candidate.title : current.title
        } : {}
      };
      return;
    }
    if (key) mergedKeys.push(key);
    merged.push(candidate);
  };
  for (const saint of onlyCem) absorb(saint);
  for (const list of sourceLists) {
    for (const saint of list) absorb(saint);
  }
  return merged.length > 0 ? merged : cemSaints;
}

// src/lib/angelusParser.ts
function isSafeVaticanDomainUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return void 0;
  try {
    const resolved = rawUrl.startsWith("/") ? new URL(`https://www.vatican.va${rawUrl}`) : new URL(rawUrl);
    if (resolved.protocol === "https:" && (resolved.hostname === "www.vatican.va" || resolved.hostname === "www.vaticannews.va")) {
      return resolved.toString();
    }
  } catch {
    return void 0;
  }
  return void 0;
}
function parseVaticanAngelusIndex(html) {
  const matches = [
    ...html.matchAll(
      /href="(\/content\/(?:leo-xiv|francesco)\/es\/(?:angelus|regina_coeli)\/\d{4}\/documents\/(\d{8})-[^"]+\.html)"/gi
    )
  ];
  const seen = /* @__PURE__ */ new Set();
  const links = [];
  for (const m of matches) {
    const path = m[1];
    const dateCompact = m[2];
    const safeUrl = isSafeVaticanDomainUrl(path);
    if (!safeUrl || seen.has(safeUrl)) continue;
    seen.add(safeUrl);
    links.push({
      dateCompact,
      url: safeUrl,
      isReginaCaeli: /regina[-_]?c(?:o|a)eli/i.test(path)
    });
  }
  return links.sort((a, b) => b.dateCompact.localeCompare(a.dateCompact));
}
function selectAngelusLinksForDate(links, isoDate, maxCount = 3) {
  const targetCompact = isoDate.replace(/-/g, "");
  const onOrBefore = links.filter((l) => l.dateCompact <= targetCompact);
  if (onOrBefore.length > 0) {
    return onOrBefore.slice(0, maxCount);
  }
  return links.slice(0, maxCount);
}
function extractMultimediaHref(html) {
  const match = /href="([^"]*\/events\/event\.dir\.html\/content\/vaticanevents\/[^"]+\.html)"/i.exec(html) || /href="(https:\/\/www\.vatican\.va\/content\/[^"]*vaticanevents[^"]+\.html)"/i.exec(html);
  return isSafeVaticanDomainUrl(match?.[1]);
}
function extractVaticanEventPhoto(html) {
  const imgMatches = [...html.matchAll(/<img[^>]+src="([^"]+)"/gi)].map((m) => m[1]);
  for (const raw of imgMatches) {
    if (/\/content\/dam\/(?:leo-xiv|francesco|vaticannews)\/images\/.*\.(?:jpe?g|png|webp)/i.test(raw) || /\/content\/dam\/.*\.(?:jpe?g|png|webp)/i.test(raw)) {
      if (/logo|icon|print|zoom/i.test(raw)) continue;
      const safe = isSafeVaticanDomainUrl(raw);
      if (safe) return safe;
    }
  }
  return void 0;
}
function parseVaticanAngelusDocument(html, docUrl, isReginaCaeliFallback = false) {
  const docStart = html.indexOf('class="documento"');
  const slice = docStart >= 0 ? html.slice(docStart, docStart + 45e3) : html;
  const multimediaUrl = extractMultimediaHref(slice);
  const titleTagMatch = /<title>([\s\S]*?)<\/title>/i.exec(html);
  const titleFromHead = titleTagMatch ? cleanInlineText(decodeHtmlEntities(titleTagMatch[1])) : "";
  const textContainerMatch = /<div class="text parbase vaticanrichtext">([\s\S]*?)(?:<!--\s*\/TESTO|<!--\s*FINE TESTO|<div class="translation-field"|<footer|<\/div>\s*<\/div>|<\/div>)/i.exec(
    slice
  );
  const bodyHtml = textContainerMatch ? textContainerMatch[1] : slice;
  const rawParagraphs = htmlToParagraphs(bodyHtml).filter(
    (p) => p.length > 38 && !/^Queridos hermanos y hermanas,?\s*¡?buenos días!?$/i.test(p) && !/^Después del (?:Ángelus|Regina Caeli)/i.test(p) && !/^Les deseo a todos un buen domingo/i.test(p) && !/copyright|multimedia|AR\s*-\s*DE\s*-\s*EN/i.test(p)
  );
  if (rawParagraphs.length === 0) return null;
  const abstractMatch = /<div class="abstract text parbase vaticanrichtext">([\s\S]*?)<\/div>/i.exec(slice);
  const abstractLines = abstractMatch ? abstractMatch[1].replace(/<br\s*\/?>/gi, "\n").replace(/<\/p>/gi, "\n").replace(/<[^>]+>/g, " ").split("\n").map((l) => cleanInlineText(l)).filter((l) => l && !/^_+$/.test(l) && !/Multimedia/i.test(l)) : [];
  const rawPopeLine = abstractLines.find((l) => /PAPA/i.test(l));
  const popeName = rawPopeLine ? /LE[ÓO]N\s+XIV/i.test(rawPopeLine) ? "Papa Le\xF3n XIV" : /FRANCISCO/i.test(rawPopeLine) ? "Papa Francisco" : rawPopeLine.replace(/^PAPA\s+/i, "Papa ") : /leo-xiv/i.test(docUrl) ? "Papa Le\xF3n XIV" : "Santo Padre";
  const dateLabel = abstractLines.find((l) => /\d{4}/.test(l) && !/PAPA/i.test(l)) || titleFromHead.replace(/^(?:Ángelus|Regina Caeli),\s*/i, "") || "Domingo reciente";
  const occasionLine = abstractLines.find((l) => /Plaza de San Pedro|Basílica|Castel Gandolfo/i.test(l)) || "Plaza de San Pedro \xB7 Santa Sede";
  const isRegina = isReginaCaeliFallback || /regina/i.test(titleFromHead + abstractLines.join(" "));
  const summaryBullets = rawParagraphs.slice(0, 4).map((p) => {
    const clean = p.replace(/\s+/g, " ").trim();
    if (clean.length <= 420) return clean;
    const trimmed = clean.slice(0, 415);
    const sentenceEnd = Math.max(trimmed.lastIndexOf(". "), trimmed.lastIndexOf("! "), trimmed.lastIndexOf("? "));
    if (sentenceEnd > 140) return trimmed.slice(0, sentenceEnd + 1).trim();
    return `${trimmed.replace(/\s+\S*$/, "")}\u2026`;
  });
  let keyQuote = "";
  for (const p of rawParagraphs) {
    const q = /[«“]([^»”]{24,220})[»”]/.exec(p);
    if (q) {
      keyQuote = `\xAB${q[1].trim()}\xBB`;
      break;
    }
  }
  if (!keyQuote) {
    const firstSentence = rawParagraphs[0].split(/(?<=[.!?])\s+/)[0] || rawParagraphs[0];
    keyQuote = `\xAB${firstSentence.length > 220 ? `${firstSentence.slice(0, 215).replace(/\s+\S*$/, "")}\u2026` : firstSentence}\xBB`;
  }
  const lastMeaningful = (rawParagraphs[rawParagraphs.length - 1] || "").replace(/\s+/g, " ").trim();
  const prayerIntention = lastMeaningful.length > 35 && rawParagraphs.length > 2 ? lastMeaningful.length > 280 ? `${lastMeaningful.slice(0, 275).replace(/\s+\S*$/, "")}\u2026` : lastMeaningful : "Por la paz en el mundo, los que sufren y la fidelidad al Evangelio.";
  const headline = titleFromHead || `${isRegina ? "Regina Caeli" : "\xC1ngelus"} del ${popeName} (${dateLabel})`;
  const dateCompactMatch = /\/(\d{8})-[^/]+\.html/i.exec(docUrl);
  return {
    entry: {
      id: `vat-angelus-${docUrl.split("/").pop() || Date.now()}`,
      dateLabel,
      liturgicalOccasion: occasionLine.replace(dateLabel, "").replace(/\s+/g, " ").trim() || "Plaza de San Pedro",
      title: headline,
      popeName,
      summaryBullets,
      keyQuote,
      prayerIntention,
      sourceName: "Santa Sede (vatican.va)",
      sourceUrl: docUrl,
      isReginaCaeli: isRegina,
      ...dateCompactMatch ? { dateCompact: dateCompactMatch[1] } : {}
    },
    multimediaUrl
  };
}

// src/lib/newsParser.ts
var GENERIC_IMAGE_PATTERN = /1200x630BN\.jpg|default[-_]?og|\/(?:logo|favicon|avatar|placeholder)(?:[-_.]|$)|J6_coFbogxhRI9iM864NL_liGXvsQp2AupsKei7z0cNNfDvGUmWUy20nuUhkREQyrpY4bEeIBuc/i;
function normalizeNewsImageUrl(raw) {
  if (!raw) return void 0;
  const decoded = decodeHtmlEntities(raw).trim();
  const safe = isSafeHttpUrl(decoded);
  if (!safe) return void 0;
  if (GENERIC_IMAGE_PATTERN.test(safe)) return void 0;
  return safe.replace(
    /https?:\/\/ichef\.bbci\.co\.uk\/ace\/ws\/(?:240|320|400|480)\//i,
    "https://ichef.bbci.co.uk/ace/ws/800/"
  );
}
function stripCdata(raw) {
  return raw.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/gi, "$1").trim();
}
function isSafeHttpUrl(raw) {
  if (!raw || typeof raw !== "string") return void 0;
  try {
    const u = new URL(raw.trim());
    if (u.protocol === "https:" || u.protocol === "http:") {
      return u.toString();
    }
  } catch {
    return void 0;
  }
  return void 0;
}
function formatRssDateEs(rawDate) {
  const parsed = new Date(rawDate);
  if (Number.isNaN(parsed.getTime())) {
    return cleanInlineText(rawDate) || "Reciente";
  }
  const day = parsed.getDate();
  const months = [
    "ene",
    "feb",
    "mar",
    "abr",
    "may",
    "jun",
    "jul",
    "ago",
    "sep",
    "oct",
    "nov",
    "dic"
  ];
  return `${day} ${months[parsed.getMonth()]} ${parsed.getFullYear()}`;
}
function summaryToBullets(title, rawText) {
  const clean = cleanInlineText(rawText).replace(/\bLeer todo\b\.?/gi, "").replace(/\s+/g, " ").trim();
  const sentences = clean.split(/(?<=[.!?])\s+/).map((s) => s.trim()).filter((s) => s.length > 22);
  if (sentences.length >= 2) {
    return sentences.slice(0, 3);
  }
  if (sentences.length === 1) {
    return [sentences[0], `Nota informativa publicada sobre: ${title}.`];
  }
  return [`Informaci\xF3n completa disponible en la nota original: ${title}.`];
}
function parseRssFeed(xml, limit = 12) {
  const items = [...xml.matchAll(/<item>([\s\S]*?)<\/item>/gi)];
  const parsed = [];
  for (const match of items.slice(0, limit)) {
    const block = match[1];
    const titleRaw = (/<title>([\s\S]*?)<\/title>/i.exec(block) || [])[1] ?? "";
    const linkRaw = (/<link>([\s\S]*?)<\/link>/i.exec(block) || [])[1] ?? "";
    const pubDateRaw = (/<pubDate>([\s\S]*?)<\/pubDate>/i.exec(block) || [])[1] ?? "";
    const descRaw = (/<description>([\s\S]*?)<\/description>/i.exec(block) || [])[1] ?? "";
    const contentRaw = (/<content:encoded>([\s\S]*?)<\/content:encoded>/i.exec(block) || [])[1] ?? "";
    const catRaw = (/<category>([\s\S]*?)<\/category>/i.exec(block) || [])[1] ?? "";
    const mediaMatch = /<media:content[^>]+url="([^"]+)"/i.exec(block) || /<media:thumbnail[^>]+url="([^"]+)"/i.exec(block) || /<enclosure[^>]+url="([^"]+)"/i.exec(block);
    const inlineImgMatch = /<img[^>]+src="([^"]+)"/i.exec(`${descRaw} ${contentRaw}`);
    const title = cleanInlineText(stripCdata(titleRaw));
    const link = isSafeHttpUrl(stripCdata(linkRaw));
    if (!title || !link) continue;
    const rawImg = mediaMatch?.[1] || inlineImgMatch?.[1];
    const imageUrl = normalizeNewsImageUrl(rawImg);
    const summary = cleanInlineText(stripCdata(descRaw || contentRaw));
    parsed.push({
      title,
      link,
      pubDate: formatRssDateEs(stripCdata(pubDateRaw)),
      summary,
      ...imageUrl ? { imageUrl } : {},
      ...catRaw ? { categoryHint: cleanInlineText(stripCdata(catRaw)) } : {}
    });
  }
  return parsed;
}
function extractEwtnArticleLinks(html, limit = 14) {
  const matches = [
    ...html.matchAll(
      /href="(\/es\/(?:vaticano|mundo|iglesia|iglesia-y-estado|tradicion-y-vida|familia|fe|entrevistas|especial)\/[^"?#]{12,})"/gi
    )
  ];
  const seen = /* @__PURE__ */ new Set();
  const urls = [];
  for (const m of matches) {
    const path = m[1];
    if (!path.includes("-")) continue;
    const full = `https://www.ewtnnews.com${path}`;
    if (seen.has(full)) continue;
    seen.add(full);
    urls.push(full);
    if (urls.length >= limit) break;
  }
  return urls;
}
function parseArticleOgAndLead(html, articleUrl, defaultCategory, sourceName) {
  const ogTitle = (/<meta[^>]+property="og:title"[^>]+content="([^"]+)"/i.exec(html) || /<meta[^>]+content="([^"]+)"[^>]+property="og:title"/i.exec(html) || /<h1[^>]*>([\s\S]*?)<\/h1>/i.exec(html) || /<title>([\s\S]*?)<\/title>/i.exec(html))?.[1] ?? "";
  const title = cleanInlineText(ogTitle).replace(/\s*\|\s*(?:ACI Prensa|EWTN News).*$/i, "").trim();
  if (!title) return null;
  const ogImage = (/<meta[^>]+property="og:image"[^>]+content="([^"]+)"/i.exec(html) || /<meta[^>]+content="([^"]+)"[^>]+property="og:image"/i.exec(html))?.[1];
  const ogDesc = (/<meta[^>]+(?:property="og:description"|name="description")[^>]+content="([^"]+)"/i.exec(html) || /<meta[^>]+content="([^"]+)"[^>]+(?:property="og:description"|name="description")/i.exec(html))?.[1] ?? "";
  const pubTime = (/<meta[^>]+property="article:published_time"[^>]+content="([^"]+)"/i.exec(html) || /<time[^>]+datetime="([^"]+)"/i.exec(html))?.[1] ?? "";
  const bodyParas = htmlToParagraphs(html).filter(
    (p) => p.length > 50 && !/cookie|suscr[ií]bete|bolet[ií]n|derechos reservados|copyright|compartir/i.test(p)
  );
  const bulletPool = [cleanInlineText(ogDesc), ...bodyParas].filter((t) => t.length > 35).slice(0, 3);
  const bullets = bulletPool.length > 0 ? bulletPool.map((b) => b.length > 220 ? `${b.slice(0, 215).replace(/\s+\S*$/, "")}\u2026` : b) : [`Nota completa en ${sourceName}: ${title}.`];
  const imageUrl = normalizeNewsImageUrl(ogImage);
  const dateLabel = pubTime ? formatRssDateEs(pubTime) : "Reciente";
  const inferredCategory = /\/es\/vaticano\//i.test(articleUrl) ? "Vaticano" : /\/es\/mundo\/america\/mexico/i.test(articleUrl) ? "CEM" : defaultCategory;
  return {
    id: `${sourceName.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${title.slice(0, 24)}-${articleUrl.length}`,
    category: inferredCategory,
    title,
    date: dateLabel,
    sourceName,
    sourceUrl: articleUrl,
    bullets,
    ...imageUrl ? { imagePath: imageUrl, imageAlt: title } : {}
  };
}
var SPANISH_MONTHS_SHORT = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "sep",
  "oct",
  "nov",
  "dic"
];
function extractXeuDate(titleRaw, imageUrl) {
  const esDate = /\b(\d{1,2})\s+(?:de\s+)?(enero|febrero|marzo|abril|mayo|junio|julio|agosto|septiembre|octubre|noviembre|diciembre)\s+(?:de\s+)?(\d{4})/i.exec(
    titleRaw
  );
  if (esDate) {
    return `${esDate[1]} ${esDate[2].slice(0, 3).toLowerCase()} ${esDate[3]}`;
  }
  if (imageUrl) {
    const fnDate = /xeu(\d{4})(\d{2})(\d{2})\d{6}/i.exec(imageUrl);
    if (fnDate) {
      const mIdx = Number.parseInt(fnDate[2], 10) - 1;
      const month = SPANISH_MONTHS_SHORT[mIdx] || fnDate[2];
      return `${Number.parseInt(fnDate[3], 10)} ${month} ${fnDate[1]}`;
    }
  }
  return "Reciente";
}
function cleanXeuTitle(raw) {
  return cleanInlineText(raw).replace(
    /^(?:lunes|martes|mi[eé]rcoles|jueves|viernes|s[aá]bado|domingo)\s+\d{1,2}\s+(?:de\s+)?[a-záéíóú]+\s+(?:de\s+)?\d{4}\s*/i,
    ""
  ).replace(/[\u{1F300}-\u{1FAFF}\u{2600}-\u{27BF}]/gu, "").replace(/\s+/g, " ").trim();
}
function parseXeuVeracruzHtml(html, limit = 10) {
  const matches = [
    ...html.matchAll(/<a[^>]+href="([^"]*\/veracruz\/\d+\/[^"?#]+)"[^>]*>([\s\S]*?)<\/a>/gi)
  ];
  const byUrl = /* @__PURE__ */ new Map();
  for (const m of matches) {
    const rawHref = m[1].trim();
    const fullUrl = isSafeHttpUrl(
      rawHref.startsWith("http") ? rawHref : `https://xeu.mx${rawHref.startsWith("/") ? "" : "/"}${rawHref}`
    );
    if (!fullUrl || !/xeu\.mx\/veracruz\/\d+\//i.test(fullUrl)) continue;
    const existing = byUrl.get(fullUrl) ?? { url: fullUrl, rawTitle: "" };
    const textCandidate = cleanInlineText(m[2]);
    if (textCandidate.length > existing.rawTitle.length) {
      existing.rawTitle = textCandidate;
    }
    if (!existing.rawImg) {
      const imgMatch = /(?:data-src|src)="([^"]+\.(?:webp|jpg|jpeg|png)(?:\?[^"]*)?)"/i.exec(m[2]);
      if (imgMatch?.[1]) {
        const absImg = imgMatch[1].startsWith("http") ? imgMatch[1] : `https://xeu.mx${imgMatch[1].startsWith("/") ? "" : "/"}${imgMatch[1]}`;
        existing.rawImg = absImg.replace("/thumb/", "/standard/");
      }
    }
    byUrl.set(fullUrl, existing);
  }
  const articles = [];
  for (const entry of byUrl.values()) {
    const title = cleanXeuTitle(entry.rawTitle);
    if (!title || title.length < 18) continue;
    const imageUrl = normalizeNewsImageUrl(entry.rawImg);
    const pubDate = extractXeuDate(entry.rawTitle, imageUrl);
    articles.push({
      title,
      link: entry.url,
      pubDate,
      summary: `Reporte local de XEU Noticias en Veracruz Puerto: ${title}.`,
      ...imageUrl ? { imageUrl } : {}
    });
    if (articles.length >= limit) break;
  }
  return articles;
}

// src/lib/ritualesParser.ts
function isSafeLiturgiaPapalUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return void 0;
  try {
    const resolved = rawUrl.startsWith("/") ? new URL(`https://liturgiapapal.org${rawUrl}`) : new URL(rawUrl);
    if (resolved.protocol === "https:" && (resolved.hostname === "liturgiapapal.org" || resolved.hostname === "www.liturgiapapal.org")) {
      return resolved.toString();
    }
  } catch {
    return void 0;
  }
  return void 0;
}
function isSafeLiturgiaPapalImageUrl(rawSrc) {
  if (!rawSrc || typeof rawSrc !== "string") return void 0;
  const cleaned = rawSrc.split("#")[0].trim();
  const safe = isSafeLiturgiaPapalUrl(cleaned);
  if (!safe) return void 0;
  if (/logo|icon|favicon|spinner/i.test(safe)) return void 0;
  return safe;
}
function isSafeLiturgiaPapalPdfUrl(rawUrl) {
  if (!rawUrl || typeof rawUrl !== "string") return void 0;
  const trimmed = decodeHtmlEntities(rawUrl).trim();
  if (!trimmed) return void 0;
  let candidate = trimmed;
  if (/^http:\/\/(?:www\.)?liturgiapapal\.org\//i.test(candidate)) {
    candidate = candidate.replace(/^http:\/\//i, "https://");
  }
  const safe = isSafeLiturgiaPapalUrl(candidate);
  if (!safe) return void 0;
  try {
    const parsed = new URL(safe);
    if (!parsed.pathname.toLowerCase().endsWith(".pdf")) return void 0;
    return parsed.toString();
  } catch {
    return void 0;
  }
}
function extractLiturgiaPapalPdfAttachments(bodySlice) {
  const seen = /* @__PURE__ */ new Set();
  const attachments = [];
  for (const match of bodySlice.matchAll(/<a[^>]+href=["']([^"']*\.pdf[^"']*)["'][^>]*>([\s\S]*?)<\/a>/gi)) {
    const safePdfUrl = isSafeLiturgiaPapalPdfUrl(match[1]);
    if (!safePdfUrl || seen.has(safePdfUrl)) continue;
    seen.add(safePdfUrl);
    const rawText = cleanInlineText(
      decodeHtmlEntities(match[2].replace(/<[^>]+>/g, " ").replace(/&nbsp;/gi, " "))
    );
    const derivedName = (() => {
      try {
        const lastSegment = new URL(safePdfUrl).pathname.split("/").pop() || "ritual.pdf";
        return decodeURIComponent(lastSegment).replace(/\.pdf$/i, "").replace(/[_-]+/g, " ").trim();
      } catch {
        return "Documento PDF original";
      }
    })();
    const title = rawText && rawText.length >= 3 ? rawText : derivedName;
    attachments.push({ title, url: safePdfUrl });
  }
  return attachments;
}
function parseLiturgiaPapalRitualArticle(html, sourceUrl, fallbackCategory = "Sacramentos") {
  const titleMatch = /<h[12][^>]*class="[^"]*article-title[^"]*"[^>]*>([\s\S]*?)<\/h[12]>/i.exec(html) || /<h[12][^>]*itemprop="headline"[^>]*>([\s\S]*?)<\/h[12]>/i.exec(html) || /<title>([\s\S]*?)<\/title>/i.exec(html);
  const rawTitle = titleMatch ? cleanInlineText(decodeHtmlEntities(titleMatch[1].replace(/<[^>]+>/g, " "))) : "Ritual eclesial";
  const title = rawTitle.replace(/\s*[-|·]\s*Liturgia Papal.*$/i, "").trim() || "Ritual eclesial";
  const bodyStart = html.lastIndexOf("com-content-article__body");
  if (bodyStart < 0) {
    return null;
  }
  const afterStart = html.slice(bodyStart);
  const bodyEndMatch = /<div[^>]+class="[^"]*(?:jsd-showcase|jsd-section-heading|relateditems|mod-articles|com-content-article__navigation)[^"]*"|<article[^>]+class="[^"]*jsd-library-card|<\/div>\s*(?:<ul class="pager"|<dl class="article-info"|<div class="tags|<\/article>|<section|<footer)/i.exec(
    afterStart
  );
  const bodySlice = bodyEndMatch ? afterStart.slice(0, bodyEndMatch.index) : afterStart.slice(0, 8e4);
  const imgMatch = /<img[^>]+src="([^"]+)"/i.exec(bodySlice);
  const imageUrl = isSafeLiturgiaPapalImageUrl(imgMatch?.[1]);
  const blockMatches = [
    ...bodySlice.matchAll(/<(p|h2|h3|h4|li)[^>]*>([\s\S]*?)<\/\1>/gi)
  ];
  const IGNORED_SITE_HEADINGS = /^(?:sacramentos|sacramentales|liturgia episcopal|libros litúrgicos|ritos durante el año|manual de liturgia|recursos litúrgicos|también te puede interesar|artículos relacionados)$/i;
  const sections = [];
  let currentBlock = { paragraphs: [] };
  const pushCurrentIfValid = () => {
    if (currentBlock.paragraphs.length > 0) {
      sections.push(currentBlock);
    }
  };
  for (const bm of blockMatches) {
    const tag = bm[1].toLowerCase();
    const innerHtml = bm[2];
    const cleanText = cleanInlineText(decodeHtmlEntities(innerHtml.replace(/<[^>]+>/g, " ")));
    if (!cleanText || cleanText.length < 3) continue;
    if (/^(?:\s|\u00a0)+$/.test(cleanText)) continue;
    const isRedOrHeadingSpan = tag === "h2" || tag === "h3" || tag === "h4" || /color:\s*(?:red|#800000|#9e|#a\d|#b\d|#c\d|#808000)/i.test(innerHtml) && cleanText.length <= 120 && !/[.!?]$/.test(cleanText) || /^(?:<strong>|<b>)\s*[^<]{3,90}\s*(?:<\/strong>|<\/b>)$/i.test(innerHtml.trim()) && !/[.!?]$/.test(cleanText);
    if (isRedOrHeadingSpan) {
      const normalizedHeading = cleanText.replace(/:$/, "").trim();
      if (IGNORED_SITE_HEADINGS.test(normalizedHeading)) continue;
      pushCurrentIfValid();
      currentBlock = {
        rubricHeading: normalizedHeading,
        paragraphs: []
      };
    } else {
      currentBlock.paragraphs.push(cleanText);
    }
  }
  pushCurrentIfValid();
  if (sections.length === 0) {
    const paras = htmlToParagraphs(bodySlice).filter((p) => p.length > 12);
    if (paras.length === 0) return null;
    sections.push({ paragraphs: paras.slice(0, 45) });
  }
  const pdfAttachments = extractLiturgiaPapalPdfAttachments(bodySlice);
  return {
    id: `ritual-detail-${Buffer.from(sourceUrl).toString("base64url").slice(0, 14)}`,
    title,
    category: fallbackCategory,
    url: sourceUrl,
    sourceName: "Liturgia Papal (liturgiapapal.org)",
    ...imageUrl ? { imageUrl } : {},
    ...pdfAttachments.length > 0 ? { pdfAttachments } : {},
    sections
  };
}

// src/lib/ritualesSeed.ts
var LITURGIA_PAPAL_RITUALS_SEED = [
  {
    "id": "lp-pdf-1",
    "title": "Ritual del Bautismo de ni\xF1os",
    "category": "Sacramentos",
    "url": "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/613-ritual-del-bautismo-de-ni%C3%B1os.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Orientaciones doctrinales y pastorales",
        "url": "https://liturgiapapal.org/attachments/article/612/1%20Parte.pdf"
      },
      {
        "title": "Cap\xEDtulo I. Bautismo de varios ni\xF1os",
        "url": "https://liturgiapapal.org/attachments/article/612/2%20Parte.pdf"
      },
      {
        "title": "Cap\xEDtulo II. Bautismo de un solo ni\xF1o",
        "url": "https://liturgiapapal.org/attachments/article/612/3%20Parte.pdf"
      },
      {
        "title": "Cap\xEDtulo III. Bautismo de un ni\xF1o en peligro de muerte",
        "url": "https://liturgiapapal.org/attachments/article/612/4%20Parte.pdf"
      },
      {
        "title": "Cap\xEDtulo IV. Para recibir en la iglesia a un ni\xF1o ya bautizado",
        "url": "https://liturgiapapal.org/attachments/article/612/5%20Parte.pdf"
      }
    ]
  },
  {
    "id": "lp-pdf-2",
    "title": "Ritual de la Iniciaci\xF3n Cristiana de Adultos (RICA)",
    "category": "Sacramentos",
    "url": "https://liturgiapapal.org/attachments/article/563/Ritual%20Iniciacion%20Cristiana.pdf",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Ritual de la Iniciaci\xF3n Cristiana de Adultos",
        "url": "https://liturgiapapal.org/attachments/article/563/Ritual%20Iniciacion%20Cristiana.pdf"
      }
    ]
  },
  {
    "id": "lp-pdf-3",
    "title": "Ritual para la Confirmaci\xF3n",
    "category": "Sacramentos",
    "url": "https://liturgiapapal.org/attachments/article/757/Confirmacio%CC%81n.pdf",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Ritual para la Confirmaci\xF3n",
        "url": "https://liturgiapapal.org/attachments/article/757/Confirmacio%CC%81n.pdf"
      }
    ]
  },
  {
    "id": "lp-pdf-4",
    "title": "Ritual de la Penitencia",
    "category": "Sacramentos",
    "url": "https://liturgiapapal.org/attachments/article/844/Ritual%20de%20la%20Penitencia.pdf",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Ritual de la Penitencia",
        "url": "https://liturgiapapal.org/attachments/article/844/Ritual%20de%20la%20Penitencia.pdf"
      }
    ]
  },
  {
    "id": "lp-pdf-5",
    "title": "Celebraciones penitenciales (Ritual de la Penitencia)",
    "category": "Sacramentos",
    "url": "https://liturgiapapal.org/index.php/manual-de-liturgia/sacramentos/843-celebraciones-penitenciales.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Ritual de la Penitencia",
        "url": "https://liturgiapapal.org/attachments/article/844/Ritual%20de%20la%20Penitencia.pdf"
      }
    ]
  },
  {
    "id": "lp-pdf-6",
    "title": "Rito de la Comuni\xF3n y Culto a la Eucarist\xEDa fuera de Misa",
    "category": "Sacramentos",
    "url": "https://liturgiapapal.org/attachments/article/518/Culto%20fuera.pdf",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Rito de la Comuni\xF3n y Culto a la Eucarist\xEDa fuera de Misa",
        "url": "https://liturgiapapal.org/attachments/article/518/Culto%20fuera.pdf"
      }
    ]
  },
  {
    "id": "lp-pdf-7",
    "title": "Ritual de la Unci\xF3n y cuidado pastoral de los enfermos",
    "category": "Sacramentos",
    "url": "https://liturgiapapal.org/attachments/article/762/Ritual%20Uncio%CC%81n.pdf",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Ritual de la Unci\xF3n y cuidado pastoral de los enfermos",
        "url": "https://liturgiapapal.org/attachments/article/762/Ritual%20Uncio%CC%81n.pdf"
      }
    ]
  },
  {
    "id": "lp-pdf-8",
    "title": "Ritual del Matrimonio",
    "category": "Sacramentos",
    "url": "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/1032-ritual-del-matrimonio.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Introducci\xF3n general (Ed. breve)",
        "url": "https://liturgiapapal.org/attachments/article/1031/Praenotanda.pdf"
      },
      {
        "title": "Cap\xEDtulo I. Matrimonio dentro de la Misa (Ed. breve)",
        "url": "https://liturgiapapal.org/attachments/article/1031/En%20Misa.pdf"
      },
      {
        "title": "Cap\xEDtulo II. Matrimonio fuera de la Misa (Ed. breve)",
        "url": "https://liturgiapapal.org/attachments/article/1031/Fuera%20de%20Misa.pdf"
      },
      {
        "title": "Cap\xEDtulo III. Matrimonio ante un asistente laico",
        "url": "https://liturgiapapal.org/attachments/article/1031/Asistente%20laico.pdf"
      },
      {
        "title": "Introducci\xF3n general",
        "url": "https://liturgiapapal.org/attachments/article/1031/Introduccio%CC%81n%20general.pdf"
      },
      {
        "title": "Cap\xEDtulo I. Celebraci\xF3n del Matrimonio dentro de la Misa",
        "url": "https://liturgiapapal.org/attachments/article/1031/Capi%CC%81tulo%20I.pdf"
      },
      {
        "title": "Cap\xEDtulo II. Celebraci\xF3n del Matrimonio fuera de la Misa",
        "url": "https://liturgiapapal.org/attachments/article/1031/Capi%CC%81tulo%20II.pdf"
      },
      {
        "title": "Cap\xEDtulo III. Matrimonio entre parte cat\xF3lica y catec\xFAmena o no cristiana",
        "url": "https://liturgiapapal.org/attachments/article/1031/Capitulo%20III.pdf"
      }
    ]
  },
  {
    "id": "lp-pdf-9",
    "title": "Ritual de \xD3rdenes (Diaconado, Presbiterado y Episcopado)",
    "category": "Sacramentos",
    "url": "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/946-ritual-de-%C3%B3rdenes.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Introducci\xF3n general",
        "url": "https://liturgiapapal.org/attachments/article/945/Introduccio%CC%81n.pdf"
      },
      {
        "title": "Ordenaci\xF3n del obispo",
        "url": "https://liturgiapapal.org/attachments/article/945/Episcopal.pdf"
      },
      {
        "title": "Ordenaci\xF3n de presb\xEDteros",
        "url": "https://liturgiapapal.org/attachments/article/945/Presbitaral.pdf"
      },
      {
        "title": "Ordenaci\xF3n de di\xE1conos",
        "url": "https://liturgiapapal.org/attachments/article/945/Diaconal.pdf"
      }
    ]
  },
  {
    "id": "lp-pdf-10",
    "title": "Misal Romano (Edici\xF3n M\xE9xico)",
    "category": "Libros y Rituales",
    "url": "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/604-misal-romano.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Ordinario completo",
        "url": "https://liturgiapapal.org/attachments/article/1030/Ordinario%20de%20la%20Misa%20Me%CC%81xico.pdf"
      },
      {
        "title": "Ritos iniciales",
        "url": "https://liturgiapapal.org/attachments/article/1030/Iniciales.pdf"
      },
      {
        "title": "Liturgia de la Palabra",
        "url": "https://liturgiapapal.org/attachments/article/1030/Palabra.pdf"
      },
      {
        "title": "Preparaci\xF3n y presentaci\xF3n de los dones",
        "url": "https://liturgiapapal.org/attachments/article/1030/LiturgiaEucaristica.pdf"
      },
      {
        "title": "Prefacios",
        "url": "https://liturgiapapal.org/attachments/article/1030/Prefacios.pdf"
      },
      {
        "title": "Plegaria Eucar\xEDstica I",
        "url": "https://liturgiapapal.org/attachments/article/1030/PEI.pdf"
      },
      {
        "title": "Plegaria Eucar\xEDstica II",
        "url": "https://liturgiapapal.org/attachments/article/1030/PEII.pdf"
      },
      {
        "title": "Plegaria Eucar\xEDstica III",
        "url": "https://liturgiapapal.org/attachments/article/1030/PEIII.pdf"
      },
      {
        "title": "Plegaria Eucar\xEDstica IV",
        "url": "https://liturgiapapal.org/attachments/article/1030/PEIV.pdf"
      },
      {
        "title": "Rito de la Comuni\xF3n",
        "url": "https://liturgiapapal.org/attachments/article/1030/Comunion.pdf"
      },
      {
        "title": "Rito de conclusi\xF3n",
        "url": "https://liturgiapapal.org/attachments/article/1030/Conclusion.pdf"
      },
      {
        "title": "Tiempo de Adviento",
        "url": "https://liturgiapapal.org/attachments/article/1030/Adviento.pdf"
      },
      {
        "title": "Tiempo de Navidad",
        "url": "https://liturgiapapal.org/attachments/article/1030/Navidad.pdf"
      },
      {
        "title": "Tiempo de Cuaresma",
        "url": "https://liturgiapapal.org/attachments/article/1030/Cuaresma.pdf"
      },
      {
        "title": "Sagrado Triduo Pascual",
        "url": "https://liturgiapapal.org/attachments/article/1030/Triduo.pdf"
      },
      {
        "title": "Tiempo de Pascua",
        "url": "https://liturgiapapal.org/attachments/article/1030/Pascua.pdf"
      },
      {
        "title": "Tiempo Ordinario",
        "url": "https://liturgiapapal.org/attachments/article/1030/Ordinario.pdf"
      },
      {
        "title": "Ordinario completo",
        "url": "https://liturgiapapal.org/attachments/article/1029/Ordinario%20de%20la%20Misa%20Espan%CC%83a.pdf"
      },
      {
        "title": "Ritos iniciales",
        "url": "https://liturgiapapal.org/attachments/article/1029/Iniciales.pdf"
      },
      {
        "title": "Liturgia de la Palabra",
        "url": "https://liturgiapapal.org/attachments/article/1029/Palabra.pdf"
      },
      {
        "title": "Preparaci\xF3n y presentaci\xF3n de los dones",
        "url": "https://liturgiapapal.org/attachments/article/1029/LiturgiaEucaristica.pdf"
      },
      {
        "title": "Prefacios",
        "url": "https://liturgiapapal.org/attachments/article/1029/Prefacios.pdf"
      },
      {
        "title": "Plegaria Eucar\xEDstica I",
        "url": "https://liturgiapapal.org/attachments/article/1029/PEI.pdf"
      },
      {
        "title": "Plegaria Eucar\xEDstica II",
        "url": "https://liturgiapapal.org/attachments/article/1029/PEII.pdf"
      },
      {
        "title": "Plegaria Eucar\xEDstica III",
        "url": "https://liturgiapapal.org/attachments/article/1029/PEIII.pdf"
      },
      {
        "title": "Plegaria Eucar\xEDstica IV",
        "url": "https://liturgiapapal.org/attachments/article/1029/PEIV.pdf"
      },
      {
        "title": "Rito de la Comuni\xF3n",
        "url": "https://liturgiapapal.org/attachments/article/1029/Comunion.pdf"
      },
      {
        "title": "Rito de conclusi\xF3n",
        "url": "https://liturgiapapal.org/attachments/article/1029/Conclusion.pdf"
      },
      {
        "title": "Tiempo de Adviento",
        "url": "https://liturgiapapal.org/attachments/article/1029/Adviento.pdf"
      },
      {
        "title": "Tiempo de Navidad",
        "url": "https://liturgiapapal.org/attachments/article/1029/Navidad.pdf"
      },
      {
        "title": "Tiempo de Cuaresma",
        "url": "https://liturgiapapal.org/attachments/article/1029/Cuaresma.pdf"
      },
      {
        "title": "Sagrado Triduo Pascual",
        "url": "https://liturgiapapal.org/attachments/article/1029/Triduo.pdf"
      },
      {
        "title": "Tiempo de Pascua",
        "url": "https://liturgiapapal.org/attachments/article/1029/Pascua.pdf"
      },
      {
        "title": "Tiempo Ordinario",
        "url": "https://liturgiapapal.org/attachments/article/1029/Ordinario.pdf"
      }
    ]
  },
  {
    "id": "lp-pdf-11",
    "title": "Missale Romanum (Edici\xF3n latina)",
    "category": "Libros y Rituales",
    "url": "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/745-missale-romanum.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Institutio Generalis Missalis Romani",
        "url": "https://liturgiapapal.org/attachments/article/744/Institutio%20Generalis.pdf"
      },
      {
        "title": "ORDO MISS&AElig;",
        "url": "https://liturgiapapal.org/attachments/article/744/ORDE%20MISS%C3%86.pdf"
      },
      {
        "title": "Ritus initiales",
        "url": "https://liturgiapapal.org/attachments/article/744/Ritus%20initiales.pdf"
      },
      {
        "title": "Liturgia verbi",
        "url": "https://liturgiapapal.org/attachments/article/744/Liturgia%20verbi.pdf"
      },
      {
        "title": "Liturgia eucharistica",
        "url": "https://liturgiapapal.org/attachments/article/744/Liturgia%20eucharistica.pdf"
      },
      {
        "title": "Praefationibus",
        "url": "https://liturgiapapal.org/attachments/article/744/Praefatios.pdf"
      },
      {
        "title": "Prex Eucharistica I seu Canon Romanus",
        "url": "https://liturgiapapal.org/attachments/article/744/Prex%20I.pdf"
      },
      {
        "title": "Prex Eucharistica II",
        "url": "https://liturgiapapal.org/attachments/article/744/Prex%20II.pdf"
      },
      {
        "title": "Prex Eucharistica III",
        "url": "https://liturgiapapal.org/attachments/article/744/Prex%20III.pdf"
      },
      {
        "title": "Prex Eucharistica IV",
        "url": "https://liturgiapapal.org/attachments/article/744/Prex%20IV.pdf"
      },
      {
        "title": "Ritus communionis",
        "url": "https://liturgiapapal.org/attachments/article/744/Communionis.pdf"
      },
      {
        "title": "Ritus conclusionis",
        "url": "https://liturgiapapal.org/attachments/article/744/Conclusionis.pdf"
      }
    ]
  },
  {
    "id": "lp-pdf-12",
    "title": "Instrucci\xF3n General del Misal Romano (IGMR)",
    "category": "Libros y Rituales",
    "url": "https://liturgiapapal.org/attachments/article/396/IGMR1.pdf",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Instrucci\xF3n General del Misal Romano (IGMR)",
        "url": "https://liturgiapapal.org/attachments/article/396/IGMR1.pdf"
      }
    ]
  },
  {
    "id": "lp-pdf-13",
    "title": "Ordenaci\xF3n de las Lecturas de la Misa",
    "category": "Libros y Rituales",
    "url": "https://liturgiapapal.org/attachments/article/731/Ordenacion%20Lecturas%20Misa.pdf",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Ordenaci\xF3n de las Lecturas de la Misa",
        "url": "https://liturgiapapal.org/attachments/article/731/Ordenacion%20Lecturas%20Misa.pdf"
      }
    ]
  },
  {
    "id": "lp-pdf-14",
    "title": "Ordenaci\xF3n General de la Liturgia de las Horas (OGLH)",
    "category": "Libros y Rituales",
    "url": "https://liturgiapapal.org/attachments/article/602/OGLH.pdf",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Ordenaci\xF3n General de la Liturgia de las Horas (OGLH)",
        "url": "https://liturgiapapal.org/attachments/article/602/OGLH.pdf"
      }
    ]
  },
  {
    "id": "lp-pdf-15",
    "title": "Bendicional (De benedictionibus)",
    "category": "Libros y Rituales",
    "url": "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/736-bendicional.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "ORIENTACIONES GENERALES",
        "url": "https://liturgiapapal.org/attachments/article/966/ORIENTACIONES%20GENERALES.pdf"
      },
      {
        "title": "PRIMERA PARTE: BENDICIONES QUE SE REFIEREN DIRECTAMENTE A LAS PERSONAS",
        "url": "https://liturgiapapal.org/attachments/article/966/I%20Parte.pdf"
      },
      {
        "title": "Bendici\xF3n de las familias y de sus miembros",
        "url": "https://liturgiapapal.org/attachments/article/966/Familias%20Completo.pdf"
      },
      {
        "title": "Bendici\xF3n de las familias",
        "url": "https://liturgiapapal.org/attachments/article/966/Familias.pdf"
      },
      {
        "title": "Bendici\xF3n anual de las familias en sus propias casas",
        "url": "https://liturgiapapal.org/attachments/article/966/Anual%20familias.pdf"
      },
      {
        "title": "Bendiciones de los esposos",
        "url": "https://liturgiapapal.org/attachments/article/966/Esposos.pdf"
      },
      {
        "title": "Bendiciones de los ni\xF1os",
        "url": "https://liturgiapapal.org/attachments/article/966/Nin%CC%83os.pdf"
      },
      {
        "title": "Bendici\xF3n de los hijos",
        "url": "https://liturgiapapal.org/attachments/article/966/Hijos.pdf"
      },
      {
        "title": "Bendici\xF3n de los prometidos",
        "url": "https://liturgiapapal.org/attachments/article/966/Prometidos.pdf"
      },
      {
        "title": "Bendici\xF3n de la mujer antes o desp\xFAes del parto",
        "url": "https://liturgiapapal.org/attachments/article/966/Parto.pdf"
      },
      {
        "title": "Bendici\xF3n de los ancianos que ya no salen de casa",
        "url": "https://liturgiapapal.org/attachments/article/966/Ancianos.pdf"
      },
      {
        "title": "Bendici\xF3n de los enfermos",
        "url": "https://liturgiapapal.org/attachments/article/966/Enfermos.pdf"
      },
      {
        "title": "Bendici\xF3n de los que son enviados a anunciar el evangelio",
        "url": "https://liturgiapapal.org/attachments/article/966/Anunciar.pdf"
      },
      {
        "title": "Bendiciones relativas a la catequesis y a la oraci\xF3n en com\xFAn",
        "url": "https://liturgiapapal.org/attachments/article/966/Catequesis.pdf"
      },
      {
        "title": "Bendici\xF3n para diversos ministerios eclesi\xE1sticos",
        "url": "https://liturgiapapal.org/attachments/article/966/Ministerios1.pdf"
      },
      {
        "title": "Bendici\xF3n de ac\xF3litos",
        "url": "https://liturgiapapal.org/attachments/article/966/Acolitos.pdf"
      },
      {
        "title": "Bendici\xF3n de ministros de la caridad",
        "url": "https://liturgiapapal.org/attachments/article/966/Caridad.pdf"
      },
      {
        "title": "Bendici\xF3n de las asociaciones de ayuda en las necesidades p\xFAblicas",
        "url": "https://liturgiapapal.org/attachments/article/966/Asociac.pdf"
      },
      {
        "title": "Bendici\xF3n de los peregrinos",
        "url": "https://liturgiapapal.org/attachments/article/966/Peregrinos.pdf"
      },
      {
        "title": "Bendici\xF3n de los que van a emprender un viaje",
        "url": "https://liturgiapapal.org/attachments/article/966/Viaje.pdf"
      },
      {
        "title": "SEGUNDA PARTE: BENDICIONES QUE ATA\xF1EN A LAS CONSTRUCCIONES Y A LAS DIVERSAS ACTIVIDADES DE LOS CRISTIANOS",
        "url": "https://liturgiapapal.org/attachments/article/967/II%20Parte.pdf"
      },
      {
        "title": "Bendici\xF3n de los trabajos que preparan la estructura de un nuevo edificio",
        "url": "https://liturgiapapal.org/attachments/article/967/Primera%20piedra.pdf"
      },
      {
        "title": "Bendici\xF3n de una nueva casa",
        "url": "https://liturgiapapal.org/attachments/article/967/Casa2.pdf"
      },
      {
        "title": "Bendici\xF3n de un nuevo seminario",
        "url": "https://liturgiapapal.org/attachments/article/967/Seminario.pdf"
      },
      {
        "title": "Bendici\xF3n de una nueva casa religiosa",
        "url": "https://liturgiapapal.org/attachments/article/967/Casareligiosa.pdf"
      },
      {
        "title": "Bendici\xF3n de una nueva escuela o universidad",
        "url": "https://liturgiapapal.org/attachments/article/967/Escuela.pdf"
      },
      {
        "title": "Bendici\xF3n de una nueva biblioteca",
        "url": "https://liturgiapapal.org/attachments/article/967/Biblioteca.pdf"
      },
      {
        "title": "Bendici\xF3n de un nuevo hospital o de cualquier centro destinado al cuidado de los enfermos",
        "url": "https://liturgiapapal.org/attachments/article/967/Hospital.pdf"
      },
      {
        "title": "Bendici\xF3n de un laboratorio, un taller o una tienda de comercio",
        "url": "https://liturgiapapal.org/attachments/article/967/Taller.pdf"
      },
      {
        "title": "Bendici\xF3n de locales destinados a los medios de comunicaci\xF3n social",
        "url": "https://liturgiapapal.org/attachments/article/967/COmunicacion.pdf"
      },
      {
        "title": "Bendici\xF3n de gimnasios y otras instalaciones deportivas",
        "url": "https://liturgiapapal.org/attachments/article/967/Depote.pdf"
      },
      {
        "title": "Bendici\xF3n de todo lo relacionado con los desplazamientos humanos",
        "url": "https://liturgiapapal.org/attachments/article/967/Desplazamiento.pdf"
      },
      {
        "title": "Bendici\xF3n de algunos instrumentos t\xE9cnicos",
        "url": "https://liturgiapapal.org/attachments/article/967/Te%CC%81cnicos.pdf"
      },
      {
        "title": "Bendici\xF3n de los instrumentos de trabajo",
        "url": "https://liturgiapapal.org/attachments/article/967/Instumentos%20trabajo.pdf"
      },
      {
        "title": "Bendici\xF3n de una bandera",
        "url": "https://liturgiapapal.org/attachments/article/967/Bandera.pdf"
      },
      {
        "title": "Bendici\xF3n de los animales",
        "url": "https://liturgiapapal.org/attachments/article/967/Animales.pdf"
      },
      {
        "title": "Bendici\xF3n de los campos, las tierras de cultivo y los terrenos de pasto",
        "url": "https://liturgiapapal.org/attachments/article/967/Campo.pdf"
      },
      {
        "title": "Bendici\xF3n de los t\xE9rminos de una poblaci\xF3n",
        "url": "https://liturgiapapal.org/attachments/article/967/Poblacio%CC%81n.pdf"
      },
      {
        "title": "Bendici\xF3n en la presentaci\xF3n de los nuevos frutos",
        "url": "https://liturgiapapal.org/attachments/article/967/Frutos.pdf"
      },
      {
        "title": "Bendici\xF3n de la mesa",
        "url": "https://liturgiapapal.org/attachments/article/967/Mesa.pdf"
      },
      {
        "title": "TERCERA PARTE: BENDICI\xF3N DE LAS COSAS QUE EN LAS IGLESIAS SE DESTINAN AL USO LIT\xFARGICO O A LAS PR\xE1CTICAS DE DEVOCI\xF3N",
        "url": "https://liturgiapapal.org/attachments/article/968/III%20Parte.pdf"
      },
      {
        "title": "Bendici\xF3n del baptisterio o de la nueva pila bautismal",
        "url": "https://liturgiapapal.org/attachments/article/968/Bautismal.pdf"
      },
      {
        "title": "Bendiciones con ocasi\xF3n de la inauguraci\xF3n de una c\xE1tedra o una sede presidencial, de un amb\xF3n, de un sagrario o de una sede para la celebraci\xF3n del sacramento de la penitencia",
        "url": "https://liturgiapapal.org/attachments/article/968/PartesIglesia.pdf"
      },
      {
        "title": "C\xE1tedra o una sede presidencial",
        "url": "https://liturgiapapal.org/attachments/article/968/Sede.pdf"
      },
      {
        "title": "Amb\xF3n",
        "url": "https://liturgiapapal.org/attachments/article/968/Ambo%CC%81n.pdf"
      },
      {
        "title": "Sagrario",
        "url": "https://liturgiapapal.org/attachments/article/968/Sagrario.pdf"
      },
      {
        "title": "Sede para la celebraci\xF3n del sacramento de la penitencia",
        "url": "https://liturgiapapal.org/attachments/article/968/Confesionario.pdf"
      },
      {
        "title": "Bendici\xF3n de una nueva puerta de la Iglesia",
        "url": "https://liturgiapapal.org/attachments/article/968/Puerta.pdf"
      },
      {
        "title": "Bendici\xF3n de una nueva cruz que se ha de exponer a la p\xFAblica veneraci\xF3n",
        "url": "https://liturgiapapal.org/attachments/article/968/Cruz.pdf"
      },
      {
        "title": "Bendici\xF3n de las im\xE1genes que se exponen a la p\xFAblica veneraci\xF3n de los fieles",
        "url": "https://liturgiapapal.org/attachments/article/968/Ima%CC%81genes.pdf"
      },
      {
        "title": "Bendici\xF3n de una campana",
        "url": "https://liturgiapapal.org/attachments/article/968/Campana.pdf"
      },
      {
        "title": "Bendici\xF3n de un \xF3rgano",
        "url": "https://liturgiapapal.org/attachments/article/968/Organo.pdf"
      },
      {
        "title": "Bendici\xF3n de objetos que se usan en las celebraciones lit\xFArgicas",
        "url": "https://liturgiapapal.org/attachments/article/968/Celebrac.pdf"
      },
      {
        "title": "Bendici\xF3n del agua fuera de la celebraci\xF3n de la misa",
        "url": "https://liturgiapapal.org/attachments/article/968/Agua.pdf"
      },
      {
        "title": "Bendici\xF3n de la corona de Adviento",
        "url": "https://liturgiapapal.org/attachments/article/968/Adviento.pdf"
      },
      {
        "title": "Bendici\xF3n del Bel\xE9n navide\xF1o",
        "url": "https://liturgiapapal.org/attachments/article/968/Belen.pdf"
      },
      {
        "title": "Bendici\xF3n del \xE1rbol de Navidad",
        "url": "https://liturgiapapal.org/attachments/article/968/Arbol1.pdf"
      },
      {
        "title": "Bendici\xF3n de las estaciones del v\xEDa crucis",
        "url": "https://liturgiapapal.org/attachments/article/968/Via%20Crucis.pdf"
      },
      {
        "title": "Bendici\xF3n de un cementerio",
        "url": "https://liturgiapapal.org/attachments/article/968/Cementerio.pdf"
      },
      {
        "title": "CUARTA PARTE: BENDICI\xF3N DE CIERTOS OBJETOS DE DEVOCI\xF3N DEL PUEBLO CRISTIANO",
        "url": "https://liturgiapapal.org/attachments/article/968/IV%20Parte.pdf"
      },
      {
        "title": "Bendici\xF3n de bebidas, comestibles u otras cosas por motivos de devoci\xF3n",
        "url": "https://liturgiapapal.org/attachments/article/968/Comestibles.pdf"
      },
      {
        "title": "Bendici\xF3n de los objetos destinados a ejercitar la piedad y la devoci\xF3n",
        "url": "https://liturgiapapal.org/attachments/article/968/Devocion.pdf"
      },
      {
        "title": "Bendici\xF3n de los rosarios",
        "url": "https://liturgiapapal.org/attachments/article/968/Rosario.pdf"
      },
      {
        "title": "Bendici\xF3n e imposici\xF3n del escapulario",
        "url": "https://liturgiapapal.org/attachments/article/968/Escapulario.pdf"
      },
      {
        "title": "Bendici\xF3n de un h\xE1bito",
        "url": "https://liturgiapapal.org/attachments/article/968/Habito.pdf"
      },
      {
        "title": "QUINTA PARTE: BENDICIONES PARA DIVERSAS CIRCUNSTANCIAS",
        "url": "https://liturgiapapal.org/attachments/article/968/V%20Parte.pdf"
      },
      {
        "title": "Bendici\xF3n en la acci\xF3n de gracias por los beneficios recibidos",
        "url": "https://liturgiapapal.org/attachments/article/968/Gracias.pdf"
      },
      {
        "title": "Bendici\xF3n para diversas ocasiones",
        "url": "https://liturgiapapal.org/attachments/article/968/Diversas.pdf"
      },
      {
        "title": "Parte 3",
        "url": "https://liturgiapapal.org/attachments/article/737/Parte%203.pdf"
      }
    ]
  },
  {
    "id": "lp-pdf-16",
    "title": "Ritual de dedicaci\xF3n de iglesias y altares",
    "category": "Libros y Rituales",
    "url": "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/1046-ritual-de-dedicaci%C3%B3n-de-iglesias-y-altares.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "I. Colocaci\xF3n de la primera piedra o comienzo de la construcci\xF3n de una iglesia",
        "url": "https://liturgiapapal.org/attachments/article/1045/COLOCACIO%CC%81N%20DE%20LA%20PRIMERA%20PIEDRA%20O%20COMIENZO%20DE%20LA%20CONSTRUCCIO%CC%81N%20DE%20UNA%20IGLESIA.pdf"
      },
      {
        "title": "II. Dedicaci\xF3n de una iglesia",
        "url": "https://liturgiapapal.org/attachments/article/1045/DEDICACIO%CC%81N%20DE%20UNA%20IGLESIA.pdf"
      },
      {
        "title": "III. Dedicaci\xF3n de una iglesia en la cual ya se celebran habitualmente los Sagrados Misterios",
        "url": "https://liturgiapapal.org/attachments/article/1045/Donde%20ya%20se%20celebra.pdf"
      },
      {
        "title": "IV. Dedicaci\xF3n de un altar",
        "url": "https://liturgiapapal.org/attachments/article/1045/Dedicacion%20de%20un%20altar.pdf"
      },
      {
        "title": "V. Bendici\xF3n de un altar m\xF3vil",
        "url": "https://liturgiapapal.org/attachments/article/1045/BENDICIO%CC%81N%20DE%20UN%20ALTAR.pdf"
      }
    ]
  },
  {
    "id": "lp-pdf-17",
    "title": "Ritual de exequias",
    "category": "Libros y Rituales",
    "url": "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/756-ritual-de-exequias.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Praenotanda",
        "url": "https://liturgiapapal.org/attachments/article/755/Praenotanda.pdf"
      },
      {
        "title": "Preces para antes de las exequias",
        "url": "https://liturgiapapal.org/attachments/article/755/Preces%20para%20antes%20de%20las%20exequias.pdf"
      },
      {
        "title": "Forma t\xEDpica de las exequias con tres estaciones",
        "url": "https://liturgiapapal.org/attachments/article/755/Forma%20ti%CC%81pica%20de%20las%20exequias.pdf"
      },
      {
        "title": "Rito simplificado de las exequias con una sola estaci\xF3n en la iglesia",
        "url": "https://liturgiapapal.org/attachments/article/755/Rito%20simplificado%20de%20exequias.pdf"
      },
      {
        "title": "Celebraci\xF3n de las exequias ante la urna de las cenizas",
        "url": "https://liturgiapapal.org/attachments/article/755/Exequias%20ante%20cenizas.pdf"
      }
    ]
  },
  {
    "id": "lp-pdf-18",
    "title": "Oraciones para revestirse (Ad induendas vestes)",
    "category": "Libros y Rituales",
    "url": "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/566-oraciones-para-revestirse.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Oraciones Misa",
        "url": "https://liturgiapapal.org/attachments/article/518/Oraciones%20Misa.pdf"
      },
      {
        "title": "Oraciones que puede rezar el di\xE1cono",
        "url": "https://liturgiapapal.org/attachments/article/518/Oraciones%20diacono.pdf"
      },
      {
        "title": "Oraciones que puede rezar el presb\xEDtero",
        "url": "https://liturgiapapal.org/attachments/article/518/Oraciones%20presbitero.pdf"
      },
      {
        "title": "Oraciones que puede rezar el obispo",
        "url": "https://liturgiapapal.org/attachments/article/518/Oraciones%20obispo.pdf"
      }
    ]
  },
  {
    "id": "lp-pdf-19",
    "title": "Constituci\xF3n Sacrosanctum Concilium",
    "category": "Libros y Rituales",
    "url": "https://liturgiapapal.org/files/Sacrosanctum%20Concilium.pdf",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Constituci\xF3n Sacrosanctum Concilium",
        "url": "https://liturgiapapal.org/files/Sacrosanctum%20Concilium.pdf"
      }
    ]
  },
  {
    "id": "lp-pdf-20",
    "title": "Directorio Homil\xE9tico",
    "category": "Libros y Rituales",
    "url": "https://liturgiapapal.org/attachments/article/495/Directorio%20Homilietico.pdf",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Directorio Homil\xE9tico",
        "url": "https://liturgiapapal.org/attachments/article/495/Directorio%20Homilietico.pdf"
      }
    ]
  },
  {
    "id": "lp-pdf-21",
    "title": "Rito para instituir Catequistas",
    "category": "Sacramentales",
    "url": "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/1149-rito-para-instituir-catequistas.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Versi\xF3n t\xEDpica latina",
        "url": "https://liturgiapapal.org/attachments/article/1148/CATECHISTARUM.pdf"
      },
      {
        "title": "Traducci\xF3n al espa\xF1ol",
        "url": "https://liturgiapapal.org/attachments/article/1148/Catequistas.pdf"
      }
    ]
  },
  {
    "id": "lp-pdf-22",
    "title": "Rito para la instituci\xF3n de Lectores y Ac\xF3litos",
    "category": "Sacramentales",
    "url": "https://liturgiapapal.org/attachments/article/1083/Lectores%20y%20acolitos.pdf",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Rito para la instituci\xF3n de Lectores y Ac\xF3litos",
        "url": "https://liturgiapapal.org/attachments/article/1083/Lectores%20y%20acolitos.pdf"
      }
    ]
  },
  {
    "id": "lp-pdf-23",
    "title": "Manual de indulgencias",
    "category": "Sacramentales",
    "url": "https://liturgiapapal.org/attachments/article/1076/Indulgencias.pdf",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Manual de indulgencias",
        "url": "https://liturgiapapal.org/attachments/article/1076/Indulgencias.pdf"
      }
    ]
  },
  {
    "id": "lp-pdf-24",
    "title": "Directorio para celebraciones en ausencia de presb\xEDtero",
    "category": "Sacramentales",
    "url": "https://liturgiapapal.org/attachments/article/668/Directorio%20Ausencia%20Presbitero%20.pdf",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Directorio para celebraciones en ausencia de presb\xEDtero",
        "url": "https://liturgiapapal.org/attachments/article/668/Directorio%20Ausencia%20Presbitero%20.pdf"
      }
    ]
  },
  {
    "id": "lp-pdf-25",
    "title": "La bendici\xF3n de la Corona de Adviento",
    "category": "Sacramentales",
    "url": "https://liturgiapapal.org/index.php/manual-de-liturgia/sacramentales/1037-la-bendici%C3%B3n-de-la-corona-de-adviento.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Bendici\xF3n de la Corona de Adviento (PDF original)",
        "url": "https://liturgiapapal.org/attachments/article/968/Adviento.pdf"
      }
    ]
  },
  {
    "id": "lp-pdf-26",
    "title": "La bendici\xF3n del \xABbel\xE9n\xBB o \xABnacimiento\xBB",
    "category": "Sacramentales",
    "url": "https://liturgiapapal.org/index.php/manual-de-liturgia/sacramentales/1042-la-bendici%C3%B3n-del-%C2%ABbel%C3%A9n%C2%BB-o-%C2%ABnacimiento%C2%BB.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Bendici\xF3n del Bel\xE9n o Nacimiento (PDF original)",
        "url": "https://liturgiapapal.org/attachments/article/968/Belen.pdf"
      }
    ]
  },
  {
    "id": "lp-pdf-27",
    "title": "Bendici\xF3n del \xE1rbol de Navidad",
    "category": "Sacramentales",
    "url": "https://liturgiapapal.org/index.php/manual-de-liturgia/sacramentales/1043-bendici%C3%B3n-del-%C3%A1rbol-de-navidad.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Bendici\xF3n del \xE1rbol de Navidad (PDF original)",
        "url": "https://liturgiapapal.org/attachments/article/968/Arbol1.pdf"
      }
    ]
  },
  {
    "id": "lp-pdf-28",
    "title": "Bendici\xF3n de los animales",
    "category": "Sacramentales",
    "url": "https://liturgiapapal.org/index.php/manual-de-liturgia/sacramentales/1144-bendici%C3%B3n-de-los-animales.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Bendici\xF3n de los animales (PDF original)",
        "url": "https://liturgiapapal.org/attachments/article/967/Animales.pdf"
      }
    ]
  },
  {
    "id": "lp-pdf-29",
    "title": "Ceremonial de los Obispos",
    "category": "Liturgia Episcopal",
    "url": "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/502-ceremonial-de-los-obispos.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Proemio",
        "url": "https://liturgiapapal.org/attachments/article/1015/PROEMIO.pdf"
      },
      {
        "title": "Parte I: La liturgia episcopal en general",
        "url": "https://liturgiapapal.org/attachments/article/1015/1%20Parte.pdf"
      },
      {
        "title": "I. \xCDndole e importancia de la liturgia episcopal",
        "url": "https://liturgiapapal.org/attachments/article/1015/1.1.pdf"
      },
      {
        "title": "II. Oficios y ministerios en la liturgia episcopal",
        "url": "https://liturgiapapal.org/attachments/article/1015/1.2.pdf"
      },
      {
        "title": "III. La iglesia catedral",
        "url": "https://liturgiapapal.org/attachments/article/1015/1.3.pdf"
      },
      {
        "title": "IV. Algunas normas m\xE1s generales",
        "url": "https://liturgiapapal.org/attachments/article/1015/1.4.pdf"
      },
      {
        "title": "Parte II: La Misa",
        "url": "https://liturgiapapal.org/attachments/article/1015/2%20Parte.pdf"
      },
      {
        "title": "I. La Misa estacional del obispo diocesano",
        "url": "https://liturgiapapal.org/attachments/article/1015/2.1.pdf"
      },
      {
        "title": "II. Otras Misas celebradas por el obispo",
        "url": "https://liturgiapapal.org/attachments/article/1015/2.2.pdf"
      },
      {
        "title": "III. Misa presidida por el obispo sin que celebre la eucarist\xEDa",
        "url": "https://liturgiapapal.org/attachments/article/1015/2.3.pdf"
      },
      {
        "title": "Parte III: Liturgia de las Horas y celebraciones de la Palabra de Dios",
        "url": "https://liturgiapapal.org/attachments/article/1015/3%20Parte.pdf"
      },
      {
        "title": "I. Celebraci\xF3n de v\xEDsperas en las principales solemnidades",
        "url": "https://liturgiapapal.org/attachments/article/1015/3.1.pdf"
      },
      {
        "title": "II. V\xEDsperas celebradas en forma m\xE1s simple",
        "url": "https://liturgiapapal.org/attachments/article/1015/3.2.pdf"
      },
      {
        "title": "III. Laudes matutinas",
        "url": "https://liturgiapapal.org/attachments/article/1015/3.3.pdf"
      },
      {
        "title": "IV. Oficio de lectura",
        "url": "https://liturgiapapal.org/attachments/article/1015/3.4.pdf"
      },
      {
        "title": "V. Tercia, sexta, nona",
        "url": "https://liturgiapapal.org/attachments/article/1015/3.5.pdf"
      },
      {
        "title": "VI. Completas.",
        "url": "https://liturgiapapal.org/attachments/article/1015/3.6.pdf"
      },
      {
        "title": "VII. Celebraciones de la Palabra de Dios.VII. Celebraciones de la Palabra de Dios",
        "url": "https://liturgiapapal.org/attachments/article/1015/3.7.pdf"
      },
      {
        "title": "Parte IV. Celebraci\xF3n de los Misterios del Se\xF1or durante el a\xF1o lit\xFArgico",
        "url": "https://liturgiapapal.org/attachments/article/1015/4%20parte.pdf"
      },
      {
        "title": "I. Tiempo de Adviento y de Navidad",
        "url": "https://liturgiapapal.org/attachments/article/1015/4.1.pdf"
      },
      {
        "title": "II. Fiesta de la Presentaci\xF3n del Se\xF1or",
        "url": "https://liturgiapapal.org/attachments/article/1015/4.2.pdf"
      },
      {
        "title": "III. Tiempo de Cuaresma",
        "url": "https://liturgiapapal.org/attachments/article/1015/4.3.pdf"
      },
      {
        "title": "IV. Mi\xE9rcoles de Ceniza",
        "url": "https://liturgiapapal.org/attachments/article/1015/4.4.pdf"
      },
      {
        "title": "V. Asambleas cuaresmales",
        "url": "https://liturgiapapal.org/attachments/article/1015/4.5.pdf"
      },
      {
        "title": "VI. Domingo de Ramos en la Pasi\xF3n del Se\xF1or",
        "url": "https://liturgiapapal.org/attachments/article/1015/4.6.pdf"
      },
      {
        "title": "VII. Misa Crismal",
        "url": "https://liturgiapapal.org/attachments/article/1015/4.7.pdf"
      },
      {
        "title": "VIII. Sagrado Triduo Pascual",
        "url": "https://liturgiapapal.org/attachments/article/1015/4.8.pdf"
      },
      {
        "title": "IX. Misa en la Cena del Se\xF1or",
        "url": "https://liturgiapapal.org/attachments/article/1015/4.9.pdf"
      },
      {
        "title": "X. Celebraci\xF3n de la Pasi\xF3n del Se\xF1or",
        "url": "https://liturgiapapal.org/attachments/article/1015/4.10.pdf"
      },
      {
        "title": "XI. Vigilia Pascual",
        "url": "https://liturgiapapal.org/attachments/article/1015/4.11.pdf"
      },
      {
        "title": "XII. Tiempo Pascual",
        "url": "https://liturgiapapal.org/attachments/article/1015/4.12.pdf"
      },
      {
        "title": "XIII. Tiempo durante el a\xF1o",
        "url": "https://liturgiapapal.org/attachments/article/1015/4.13.pdf"
      },
      {
        "title": "XIV. Rogativas y cuatro t\xE9mporas del a\xF1o",
        "url": "https://liturgiapapal.org/attachments/article/1015/4.14.pdf"
      },
      {
        "title": "XV. Solemnidad del Sant\xEDsimo Cuerpo y Sangre de Cristo",
        "url": "https://liturgiapapal.org/attachments/article/1015/4.15.pdf"
      },
      {
        "title": "XVI. Conmemoraci\xF3n de todos los fieles difuntos",
        "url": "https://liturgiapapal.org/attachments/article/1015/4.16.pdf"
      },
      {
        "title": "Parte V. Los Sacramentos",
        "url": "https://liturgiapapal.org/attachments/article/1015/5%20Parte.pdf"
      },
      {
        "title": "I. Iniciaci\xF3n cristiana",
        "url": "https://liturgiapapal.org/attachments/article/1015/5.1.pdf"
      },
      {
        "title": "II. Sacramento del orden",
        "url": "https://liturgiapapal.org/attachments/article/1015/5.2.pdf"
      },
      {
        "title": "III. Sacramento del matrimonio",
        "url": "https://liturgiapapal.org/attachments/article/1015/5.3.pdf"
      },
      {
        "title": "IV. Sacramento de la penitencia",
        "url": "https://liturgiapapal.org/attachments/article/1015/5.4.pdf"
      },
      {
        "title": "V. El sacramento de la unci\xF3n de los enfermos",
        "url": "https://liturgiapapal.org/attachments/article/1015/5.5.pdf"
      },
      {
        "title": "Parte VI. Sacramentales",
        "url": "https://liturgiapapal.org/attachments/article/1015/6%20Parte.pdf"
      },
      {
        "title": "I. Bendici\xF3n de un abad",
        "url": "https://liturgiapapal.org/attachments/article/1015/6.1.pdf"
      },
      {
        "title": "II. Bendici\xF3n de una abadesa",
        "url": "https://liturgiapapal.org/attachments/article/1015/6.2.pdf"
      },
      {
        "title": "III. Consagraci\xF3n de v\xEDrgenes",
        "url": "https://liturgiapapal.org/attachments/article/1015/6.3.pdf"
      },
      {
        "title": "IV. Profesi\xF3n perpetua de los religiosos",
        "url": "https://liturgiapapal.org/attachments/article/1015/6.4.pdf"
      },
      {
        "title": "V. Profesi\xF3n perpetua de religiosas",
        "url": "https://liturgiapapal.org/attachments/article/1015/6.5.pdf"
      },
      {
        "title": "VI. Instituci\xF3n de lectores y de ac\xF3litos",
        "url": "https://liturgiapapal.org/attachments/article/1015/6.6.pdf"
      },
      {
        "title": "VII. Exequias presididas por el obispo",
        "url": "https://liturgiapapal.org/attachments/article/1015/6.7.pdf"
      },
      {
        "title": "VIII. Colocaci\xF3n de la primera piedra o comienzo de la construcci\xF3n de una iglesia",
        "url": "https://liturgiapapal.org/attachments/article/1015/6.8.pdf"
      },
      {
        "title": "IX. Dedicaci\xF3n de una iglesia",
        "url": "https://liturgiapapal.org/attachments/article/1015/6.9.pdf"
      },
      {
        "title": "X. Dedicaci\xF3n de una iglesia en la cual ya se celebran habitualmente los sagrados misterios",
        "url": "https://liturgiapapal.org/attachments/article/1015/6.10.pdf"
      },
      {
        "title": "XI. Dedicaci\xF3n de un altar",
        "url": "https://liturgiapapal.org/attachments/article/1015/6.11.pdf"
      },
      {
        "title": "XII. Bendici\xF3n de una iglesia",
        "url": "https://liturgiapapal.org/attachments/article/1015/6.12.pdf"
      },
      {
        "title": "XIII. Bendici\xF3n de un altar",
        "url": "https://liturgiapapal.org/attachments/article/1015/6.13.pdf"
      },
      {
        "title": "XIV. Bendici\xF3n del c\xE1liz y de la patena",
        "url": "https://liturgiapapal.org/attachments/article/1015/6.14.pdf"
      },
      {
        "title": "XV. Bendici\xF3n de una nueva fuente bautismal",
        "url": "https://liturgiapapal.org/attachments/article/1015/6.15.pdf"
      },
      {
        "title": "XVI. Bendici\xF3n de una cruz nueva para exponerla a la veneraci\xF3n publica",
        "url": "https://liturgiapapal.org/attachments/article/1015/6.16.pdf"
      },
      {
        "title": "XVII. Bendici\xF3n de la campana",
        "url": "https://liturgiapapal.org/attachments/article/1015/6.17.pdf"
      },
      {
        "title": "XVIII. Ritual de la coronaci\xF3n de una imagen de la Sant\xEDsima Virgen Mar\xEDa",
        "url": "https://liturgiapapal.org/attachments/article/1015/6.18.pdf"
      },
      {
        "title": "XIX. Bendici\xF3n de un cementerio",
        "url": "https://liturgiapapal.org/attachments/article/1015/6.19.pdf"
      },
      {
        "title": "XX. Rogativa p\xFAblica que debe hacerse cuando se ha inferido una grave injuria a una iglesia",
        "url": "https://liturgiapapal.org/attachments/article/1015/6.20.pdf"
      },
      {
        "title": "XXI. Procesiones",
        "url": "https://liturgiapapal.org/attachments/article/1015/6.21.pdf"
      },
      {
        "title": "XXII. Exposici\xF3n y bendici\xF3n Eucar\xEDstica",
        "url": "https://liturgiapapal.org/attachments/article/1015/6.22.pdf"
      },
      {
        "title": "XXIII. Bendiciones que da el obispo",
        "url": "https://liturgiapapal.org/attachments/article/1015/6.23.pdf"
      },
      {
        "title": "Parte VII. D\xEDas notables de la vida del obispo",
        "url": "https://liturgiapapal.org/attachments/article/1015/7%20Parte.pdf"
      },
      {
        "title": "I. Elecci\xF3n del obispo",
        "url": "https://liturgiapapal.org/attachments/article/1015/7.1.pdf"
      },
      {
        "title": "II. Ordenaci\xF3n del obispo",
        "url": "https://liturgiapapal.org/attachments/article/1015/7.2.pdf"
      },
      {
        "title": "III. Toma de posesi\xF3n de la di\xF3cesis",
        "url": "https://liturgiapapal.org/attachments/article/1015/7.3.pdf"
      },
      {
        "title": "IV. Recepci\xF3n del obispo en su iglesia catedral",
        "url": "https://liturgiapapal.org/attachments/article/1015/7.4.pdf"
      },
      {
        "title": "V. Imposici\xF3n del palio",
        "url": "https://liturgiapapal.org/attachments/article/1015/7.5.pdf"
      },
      {
        "title": "VI. Traslado de un obispo a otra sede o renuncia de un obispo",
        "url": "https://liturgiapapal.org/attachments/article/1015/7.6.pdf"
      },
      {
        "title": "VII. Muerte y exequias del obispo",
        "url": "https://liturgiapapal.org/attachments/article/1015/7.7.pdf"
      },
      {
        "title": "VIII. Sede episcopal vacante",
        "url": "https://liturgiapapal.org/attachments/article/1015/7.8.pdf"
      },
      {
        "title": "IX. Celebraci\xF3n de algunos aniversarios",
        "url": "https://liturgiapapal.org/attachments/article/1015/7.9.pdf"
      },
      {
        "title": "Parte VIII. Celebraciones lit\xFArgicas unidas con actos solemnes de gobierno episcopal",
        "url": "https://liturgiapapal.org/attachments/article/1015/8%20Parte.pdf"
      },
      {
        "title": "I. Concilios plenarios o concilios provinciales y s\xEDnodos diocesanos",
        "url": "https://liturgiapapal.org/attachments/article/1015/8.1.pdf"
      },
      {
        "title": "II. Visita pastoral",
        "url": "https://liturgiapapal.org/attachments/article/1015/8.2.pdf"
      },
      {
        "title": "III. Introducci\xF3n del nuevo p\xE1rroco",
        "url": "https://liturgiapapal.org/attachments/article/1015/8.3.pdf"
      },
      {
        "title": "Ap\xE9ndices",
        "url": "https://liturgiapapal.org/attachments/article/1015/Apendices.pdf"
      },
      {
        "title": "I. Vestiduras de los prelados",
        "url": "https://liturgiapapal.org/attachments/article/1015/A1.pdf"
      },
      {
        "title": "II. Tabla de los d\xEDas lit\xFArgicos",
        "url": "https://liturgiapapal.org/attachments/article/1015/A2.pdf"
      },
      {
        "title": "III. Tabla de las Misas rituales, para diversas circunstancias, votivas y de las Misas por los difuntos",
        "url": "https://liturgiapapal.org/attachments/article/1015/A3.pdf"
      }
    ]
  },
  {
    "id": "lp-pdf-30",
    "title": "Instrucci\xF3n Ut sive sollicite (Vestimentas episcopales)",
    "category": "Liturgia Episcopal",
    "url": "https://liturgiapapal.org/attachments/article/804/Ut%20sivi.pdf",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Instrucci\xF3n Ut sive sollicite",
        "url": "https://liturgiapapal.org/attachments/article/804/Ut%20sivi.pdf"
      }
    ]
  },
  {
    "id": "lp-pdf-31",
    "title": "Misal de Semana Santa",
    "category": "Ritos del A\xF1o",
    "url": "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/231-celebraciones-de-semana-santa.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Versi\xF3n espa\xF1ola",
        "url": "https://liturgiapapal.org/attachments/article/857/Misal%20SS%20Esp%201.pdf"
      },
      {
        "title": "Versi\xF3n mexicana",
        "url": "https://liturgiapapal.org/attachments/article/857/Misal%20SS%20MX%201.pdf"
      },
      {
        "title": "Versi\xF3n espa\xF1ola",
        "url": "https://liturgiapapal.org/attachments/article/855/LECCIONARIO%20SS%20-%20Esp.pdf"
      },
      {
        "title": "Versi\xF3n mexicana",
        "url": "https://liturgiapapal.org/attachments/article/855/LECCIONARIO%20SS%20-%20Mex.pdf"
      }
    ]
  },
  {
    "id": "lp-pdf-32",
    "title": "Leccionario de Semana Santa",
    "category": "Ritos del A\xF1o",
    "url": "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/246-leccionario-de-semana-santa.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Versi\xF3n espa\xF1ola",
        "url": "https://liturgiapapal.org/attachments/article/855/LECCIONARIO%20SS%20-%20Esp.pdf"
      },
      {
        "title": "Versi\xF3n mexicana",
        "url": "https://liturgiapapal.org/attachments/article/855/LECCIONARIO%20SS%20-%20Mex.pdf"
      }
    ]
  },
  {
    "id": "lp-pdf-33",
    "title": "Normas para la preparaci\xF3n y celebraci\xF3n de la Semana Santa",
    "category": "Ritos del A\xF1o",
    "url": "https://liturgiapapal.org/attachments/article/841/Normas%20preparacion%20Semana%20Santa.pdf",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Normas para la preparaci\xF3n y celebraci\xF3n de la Semana Santa",
        "url": "https://liturgiapapal.org/attachments/article/841/Normas%20preparacion%20Semana%20Santa.pdf"
      }
    ]
  },
  {
    "id": "lp-pdf-34",
    "title": "Normas Universales sobre el A\xF1o Lit\xFArgico y el Calendario",
    "category": "Ritos del A\xF1o",
    "url": "https://liturgiapapal.org/attachments/article/563/Nuevas%20Normas%20Universales%20Calendario.pdf",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Normas Universales sobre el A\xF1o Lit\xFArgico y el Calendario",
        "url": "https://liturgiapapal.org/attachments/article/563/Nuevas%20Normas%20Universales%20Calendario.pdf"
      }
    ]
  },
  {
    "id": "lp-pdf-35",
    "title": "Semana Santa en casa",
    "category": "Ritos del A\xF1o",
    "url": "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/996-semana-santa-en-casa.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Domingo de Ramos",
        "url": "https://liturgiapapal.org/attachments/article/995/Ramos1.pdf"
      },
      {
        "title": "Jueves Santo",
        "url": "https://liturgiapapal.org/attachments/article/995/Jueves.pdf"
      },
      {
        "title": "Viernes Santo",
        "url": "https://liturgiapapal.org/attachments/article/995/Viernes2.pdf"
      },
      {
        "title": "S\xE1bado Santo",
        "url": "https://liturgiapapal.org/attachments/article/995/Sabado.pdf"
      },
      {
        "title": "Domingo de Pascua",
        "url": "https://liturgiapapal.org/attachments/article/995/Resurreccio%CC%81n.pdf"
      }
    ]
  },
  {
    "id": "lp-pdf-36",
    "title": "Navidad en casa",
    "category": "Ritos del A\xF1o",
    "url": "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/1051-navidad-en-casa.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "La Natividad de nuestro Se\xF1or Jesucristo",
        "url": "https://liturgiapapal.org/attachments/article/1050/Natividad.pdf"
      },
      {
        "title": "Santa Mar\xEDa Madre de Dios",
        "url": "https://liturgiapapal.org/attachments/article/1050/Mari%CC%81a.pdf"
      },
      {
        "title": "La Epifan\xEDa del Se\xF1or",
        "url": "https://liturgiapapal.org/attachments/article/1050/Epifania.pdf"
      },
      {
        "title": "El Bautismo del Se\xF1or",
        "url": "https://liturgiapapal.org/attachments/article/1050/Bautismo.pdf"
      }
    ]
  },
  {
    "id": "lp-pdf-37",
    "title": "El Oficio de Tinieblas",
    "category": "Ritos del A\xF1o",
    "url": "https://liturgiapapal.org/index.php/manual-de-liturgia/ritos-durante-el-a%C3%B1o/236-el-oficio-de-tibieblas.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Texto del Jueves Santo",
        "url": "https://liturgiapapal.org/attachments/article/1175/Tinieblas%20Jueves.pdf"
      },
      {
        "title": "Texto del Viernes Santo",
        "url": "https://liturgiapapal.org/attachments/article/1175/Tinieblas%20Viernes.pdf"
      },
      {
        "title": "Texto del S\xE1bado Santo",
        "url": "https://liturgiapapal.org/attachments/article/1175/Tinieblas%20Sa%CC%81bado.pdf"
      }
    ]
  },
  {
    "id": "lp-pdf-38",
    "title": "La Vigilia de Pentecost\xE9s",
    "category": "Ritos del A\xF1o",
    "url": "https://liturgiapapal.org/index.php/manual-de-liturgia/ritos-durante-el-a%C3%B1o/269-la-vigilia-de-pentecost%C3%A9s.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Textos de la vigilia para M\xE9xico",
        "url": "https://liturgiapapal.org/attachments/article/1030/DOMINGO%20DE%20PENTECOSTE%CC%81S.pdf"
      }
    ]
  },
  {
    "id": "lp-pdf-39",
    "title": "Misa del Jubileo 2025",
    "category": "Ritos del A\xF1o",
    "url": "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/1402-misa-del-jubileo-2025.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "VERSI\xD3N DE M\xC9XICO",
        "url": "https://liturgiapapal.org/attachments/article/1175/IUBIL25MEX.pdf"
      },
      {
        "title": "VERSI\xD3N DE ESPA\xD1A",
        "url": "https://liturgiapapal.org/attachments/article/1175/IUBIL25ESP.pdf"
      }
    ]
  },
  {
    "id": "lp-pdf-40",
    "title": "Rito de apertura de la Puerta de la Misericordia",
    "category": "Ritos del A\xF1o",
    "url": "https://liturgiapapal.org/attachments/article/36/RITO%20DE%20APERTURA.pdf",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Rito de apertura de la Puerta de la Misericordia",
        "url": "https://liturgiapapal.org/attachments/article/36/RITO%20DE%20APERTURA.pdf"
      }
    ]
  },
  {
    "id": "lp-pdf-41",
    "title": "Rito de Conclusi\xF3n del Jubileo en cada di\xF3cesis",
    "category": "Ritos del A\xF1o",
    "url": "https://liturgiapapal.org/attachments/article/318/rito%20conclusion%20jubileo.pdf",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Rito de Conclusi\xF3n del Jubileo en cada di\xF3cesis",
        "url": "https://liturgiapapal.org/attachments/article/318/rito%20conclusion%20jubileo.pdf"
      }
    ]
  },
  {
    "id": "lp-pdf-42",
    "title": "Misa en tiempo de pandemia",
    "category": "Ritos del A\xF1o",
    "url": "https://liturgiapapal.org/attachments/article/995/EN%20TIEMPO%20DE%20PANDEMIA%201.pdf",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Misa en tiempo de pandemia",
        "url": "https://liturgiapapal.org/attachments/article/995/EN%20TIEMPO%20DE%20PANDEMIA%201.pdf"
      }
    ]
  },
  {
    "id": "lp-pdf-43",
    "title": "Gu\xEDa de Semana Santa en tiempos de pandemia",
    "category": "Ritos del A\xF1o",
    "url": "https://liturgiapapal.org/index.php/manual-de-liturgia/ritos-durante-el-a%C3%B1o/997-guia-de-las-celebraciones-de-semana-santa-en-tiempo-del-coronavirus.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Gu\xEDa de Semana Santa en tiempos de pandemia (PDF original)",
        "url": "https://liturgiapapal.org/attachments/article/995/OratioUniversalis2020.pdf"
      }
    ]
  }
];
var LITURGIA_PAPAL_RITUAL_DETAILS_BY_URL = {
  "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/613-ritual-del-bautismo-de-ni%C3%B1os.html": {
    "id": "lp-pdf-1-detail",
    "title": "Ritual del Bautismo de ni\xF1os",
    "category": "Sacramentos",
    "url": "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/613-ritual-del-bautismo-de-ni%C3%B1os.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Orientaciones doctrinales y pastorales",
        "url": "https://liturgiapapal.org/attachments/article/612/1%20Parte.pdf"
      },
      {
        "title": "Cap\xEDtulo I. Bautismo de varios ni\xF1os",
        "url": "https://liturgiapapal.org/attachments/article/612/2%20Parte.pdf"
      },
      {
        "title": "Cap\xEDtulo II. Bautismo de un solo ni\xF1o",
        "url": "https://liturgiapapal.org/attachments/article/612/3%20Parte.pdf"
      },
      {
        "title": "Cap\xEDtulo III. Bautismo de un ni\xF1o en peligro de muerte",
        "url": "https://liturgiapapal.org/attachments/article/612/4%20Parte.pdf"
      },
      {
        "title": "Cap\xEDtulo IV. Para recibir en la iglesia a un ni\xF1o ya bautizado",
        "url": "https://liturgiapapal.org/attachments/article/612/5%20Parte.pdf"
      }
    ],
    "sections": []
  },
  "https://liturgiapapal.org/attachments/article/563/Ritual%20Iniciacion%20Cristiana.pdf": {
    "id": "lp-pdf-2-detail",
    "title": "Ritual de la Iniciaci\xF3n Cristiana de Adultos (RICA)",
    "category": "Sacramentos",
    "url": "https://liturgiapapal.org/attachments/article/563/Ritual%20Iniciacion%20Cristiana.pdf",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Ritual de la Iniciaci\xF3n Cristiana de Adultos",
        "url": "https://liturgiapapal.org/attachments/article/563/Ritual%20Iniciacion%20Cristiana.pdf"
      }
    ],
    "sections": []
  },
  "https://liturgiapapal.org/attachments/article/757/Confirmacio%CC%81n.pdf": {
    "id": "lp-pdf-3-detail",
    "title": "Ritual para la Confirmaci\xF3n",
    "category": "Sacramentos",
    "url": "https://liturgiapapal.org/attachments/article/757/Confirmacio%CC%81n.pdf",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Ritual para la Confirmaci\xF3n",
        "url": "https://liturgiapapal.org/attachments/article/757/Confirmacio%CC%81n.pdf"
      }
    ],
    "sections": []
  },
  "https://liturgiapapal.org/attachments/article/844/Ritual%20de%20la%20Penitencia.pdf": {
    "id": "lp-pdf-4-detail",
    "title": "Ritual de la Penitencia",
    "category": "Sacramentos",
    "url": "https://liturgiapapal.org/attachments/article/844/Ritual%20de%20la%20Penitencia.pdf",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Ritual de la Penitencia",
        "url": "https://liturgiapapal.org/attachments/article/844/Ritual%20de%20la%20Penitencia.pdf"
      }
    ],
    "sections": []
  },
  "https://liturgiapapal.org/index.php/manual-de-liturgia/sacramentos/843-celebraciones-penitenciales.html": {
    "id": "lp-pdf-5-detail",
    "title": "Celebraciones penitenciales (Ritual de la Penitencia)",
    "category": "Sacramentos",
    "url": "https://liturgiapapal.org/index.php/manual-de-liturgia/sacramentos/843-celebraciones-penitenciales.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Ritual de la Penitencia",
        "url": "https://liturgiapapal.org/attachments/article/844/Ritual%20de%20la%20Penitencia.pdf"
      }
    ],
    "sections": []
  },
  "https://liturgiapapal.org/attachments/article/518/Culto%20fuera.pdf": {
    "id": "lp-pdf-6-detail",
    "title": "Rito de la Comuni\xF3n y Culto a la Eucarist\xEDa fuera de Misa",
    "category": "Sacramentos",
    "url": "https://liturgiapapal.org/attachments/article/518/Culto%20fuera.pdf",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Rito de la Comuni\xF3n y Culto a la Eucarist\xEDa fuera de Misa",
        "url": "https://liturgiapapal.org/attachments/article/518/Culto%20fuera.pdf"
      }
    ],
    "sections": []
  },
  "https://liturgiapapal.org/attachments/article/762/Ritual%20Uncio%CC%81n.pdf": {
    "id": "lp-pdf-7-detail",
    "title": "Ritual de la Unci\xF3n y cuidado pastoral de los enfermos",
    "category": "Sacramentos",
    "url": "https://liturgiapapal.org/attachments/article/762/Ritual%20Uncio%CC%81n.pdf",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Ritual de la Unci\xF3n y cuidado pastoral de los enfermos",
        "url": "https://liturgiapapal.org/attachments/article/762/Ritual%20Uncio%CC%81n.pdf"
      }
    ],
    "sections": []
  },
  "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/1032-ritual-del-matrimonio.html": {
    "id": "lp-pdf-8-detail",
    "title": "Ritual del Matrimonio",
    "category": "Sacramentos",
    "url": "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/1032-ritual-del-matrimonio.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Introducci\xF3n general",
        "url": "https://liturgiapapal.org/attachments/article/1031/Praenotanda.pdf"
      },
      {
        "title": "Cap\xEDtulo I. Celebraci\xF3n del Matrimonio dentro de la Misa",
        "url": "https://liturgiapapal.org/attachments/article/1031/En%20Misa.pdf"
      },
      {
        "title": "Cap\xEDutulo II. Celebraci\xF3n del Matrimonio fuera de la Misa",
        "url": "https://liturgiapapal.org/attachments/article/1031/Fuera%20de%20Misa.pdf"
      },
      {
        "title": "Cap\xEDtulo III. Celebraci\xF3n del Matrimonio ante un asistente laico",
        "url": "https://liturgiapapal.org/attachments/article/1031/Asistente%20laico.pdf"
      },
      {
        "title": "Introducci\xF3n general",
        "url": "https://liturgiapapal.org/attachments/article/1031/Introduccio%CC%81n%20general.pdf"
      },
      {
        "title": "Cap\xEDtulo I. Celebraci\xF3n del Matrimonio dentro de la Misa",
        "url": "https://liturgiapapal.org/attachments/article/1031/Capi%CC%81tulo%20I.pdf"
      },
      {
        "title": "Cap\xEDutulo II. Celebraci\xF3n del Matrimonio fuera de la Misa",
        "url": "https://liturgiapapal.org/attachments/article/1031/Capi%CC%81tulo%20II.pdf"
      },
      {
        "title": "Cap\xEDtulo III. Celebraci\xF3n del Matrimonio entre parte cat\xF3lica y parte catec\xFAmena o no cristiana",
        "url": "https://liturgiapapal.org/attachments/article/1031/Capitulo%20III.pdf"
      }
    ],
    "sections": []
  },
  "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/946-ritual-de-%C3%B3rdenes.html": {
    "id": "lp-pdf-9-detail",
    "title": "Ritual de \xD3rdenes (Diaconado, Presbiterado y Episcopado)",
    "category": "Sacramentos",
    "url": "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/946-ritual-de-%C3%B3rdenes.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Introducci\xF3n general",
        "url": "https://liturgiapapal.org/attachments/article/945/Introduccio%CC%81n.pdf"
      },
      {
        "title": "Ordenaci\xF3n del obispo",
        "url": "https://liturgiapapal.org/attachments/article/945/Episcopal.pdf"
      },
      {
        "title": "Ordenaci\xF3n de presb\xEDteros",
        "url": "https://liturgiapapal.org/attachments/article/945/Presbitaral.pdf"
      },
      {
        "title": "Ordenaci\xF3n de di\xE1conos",
        "url": "https://liturgiapapal.org/attachments/article/945/Diaconal.pdf"
      }
    ],
    "sections": []
  },
  "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/604-misal-romano.html": {
    "id": "lp-pdf-10-detail",
    "title": "Misal Romano (Edici\xF3n M\xE9xico)",
    "category": "Libros y Rituales",
    "url": "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/604-misal-romano.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Ordinario completo",
        "url": "https://liturgiapapal.org/attachments/article/1030/Ordinario%20de%20la%20Misa%20Me%CC%81xico.pdf"
      },
      {
        "title": "Ritos iniciales",
        "url": "https://liturgiapapal.org/attachments/article/1030/Iniciales.pdf"
      },
      {
        "title": "Liturgia de la Palabra",
        "url": "https://liturgiapapal.org/attachments/article/1030/Palabra.pdf"
      },
      {
        "title": "Preparaci\xF3n y presentaci\xF3n de los dones",
        "url": "https://liturgiapapal.org/attachments/article/1030/LiturgiaEucaristica.pdf"
      },
      {
        "title": "Prefacios",
        "url": "https://liturgiapapal.org/attachments/article/1030/Prefacios.pdf"
      },
      {
        "title": "Plegaria Eucar\xEDstica I",
        "url": "https://liturgiapapal.org/attachments/article/1030/PEI.pdf"
      },
      {
        "title": "Plegaria Eucar\xEDstica II",
        "url": "https://liturgiapapal.org/attachments/article/1030/PEII.pdf"
      },
      {
        "title": "Plegaria Eucar\xEDstica III",
        "url": "https://liturgiapapal.org/attachments/article/1030/PEIII.pdf"
      },
      {
        "title": "Plegaria Eucar\xEDstica IV",
        "url": "https://liturgiapapal.org/attachments/article/1030/PEIV.pdf"
      },
      {
        "title": "Rito de la Comuni\xF3n",
        "url": "https://liturgiapapal.org/attachments/article/1030/Comunion.pdf"
      },
      {
        "title": "Rito de conclusi\xF3n",
        "url": "https://liturgiapapal.org/attachments/article/1030/Conclusion.pdf"
      },
      {
        "title": "Tiempo de Adviento",
        "url": "https://liturgiapapal.org/attachments/article/1030/Adviento.pdf"
      },
      {
        "title": "Tiempo de Navidad",
        "url": "https://liturgiapapal.org/attachments/article/1030/Navidad.pdf"
      },
      {
        "title": "Tiempo de Cuaresma",
        "url": "https://liturgiapapal.org/attachments/article/1030/Cuaresma.pdf"
      },
      {
        "title": "Sagrado Triduo Pascual",
        "url": "https://liturgiapapal.org/attachments/article/1030/Triduo.pdf"
      },
      {
        "title": "Tiempo de Pascua",
        "url": "https://liturgiapapal.org/attachments/article/1030/Pascua.pdf"
      },
      {
        "title": "Tiempo Ordinario",
        "url": "https://liturgiapapal.org/attachments/article/1030/Ordinario.pdf"
      },
      {
        "title": "Ordinario completo",
        "url": "https://liturgiapapal.org/attachments/article/1029/Ordinario%20de%20la%20Misa%20Espan%CC%83a.pdf"
      },
      {
        "title": "Ritos iniciales",
        "url": "https://liturgiapapal.org/attachments/article/1029/Iniciales.pdf"
      },
      {
        "title": "Liturgia de la Palabra",
        "url": "https://liturgiapapal.org/attachments/article/1029/Palabra.pdf"
      },
      {
        "title": "Preparaci\xF3n y presentaci\xF3n de los dones",
        "url": "https://liturgiapapal.org/attachments/article/1029/LiturgiaEucaristica.pdf"
      },
      {
        "title": "Prefacios",
        "url": "https://liturgiapapal.org/attachments/article/1029/Prefacios.pdf"
      },
      {
        "title": "Plegaria Eucar\xEDstica I",
        "url": "https://liturgiapapal.org/attachments/article/1029/PEI.pdf"
      },
      {
        "title": "Plegaria Eucar\xEDstica II",
        "url": "https://liturgiapapal.org/attachments/article/1029/PEII.pdf"
      },
      {
        "title": "Plegaria Eucar\xEDstica III",
        "url": "https://liturgiapapal.org/attachments/article/1029/PEIII.pdf"
      },
      {
        "title": "Plegaria Eucar\xEDstica IV",
        "url": "https://liturgiapapal.org/attachments/article/1029/PEIV.pdf"
      },
      {
        "title": "Rito de la Comuni\xF3n",
        "url": "https://liturgiapapal.org/attachments/article/1029/Comunion.pdf"
      },
      {
        "title": "Rito de conclusi\xF3n",
        "url": "https://liturgiapapal.org/attachments/article/1029/Conclusion.pdf"
      },
      {
        "title": "Tiempo de Adviento",
        "url": "https://liturgiapapal.org/attachments/article/1029/Adviento.pdf"
      },
      {
        "title": "Tiempo de Navidad",
        "url": "https://liturgiapapal.org/attachments/article/1029/Navidad.pdf"
      },
      {
        "title": "Tiempo de Cuaresma",
        "url": "https://liturgiapapal.org/attachments/article/1029/Cuaresma.pdf"
      },
      {
        "title": "Sagrado Triduo Pascual",
        "url": "https://liturgiapapal.org/attachments/article/1029/Triduo.pdf"
      },
      {
        "title": "Tiempo de Pascua",
        "url": "https://liturgiapapal.org/attachments/article/1029/Pascua.pdf"
      },
      {
        "title": "Tiempo Ordinario",
        "url": "https://liturgiapapal.org/attachments/article/1029/Ordinario.pdf"
      }
    ],
    "sections": []
  },
  "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/745-missale-romanum.html": {
    "id": "lp-pdf-11-detail",
    "title": "Missale Romanum (Edici\xF3n latina)",
    "category": "Libros y Rituales",
    "url": "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/745-missale-romanum.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Institutio Generalis Missalis Romani",
        "url": "https://liturgiapapal.org/attachments/article/744/Institutio%20Generalis.pdf"
      },
      {
        "title": "ORDO MISS&AElig;",
        "url": "https://liturgiapapal.org/attachments/article/744/ORDE%20MISS%C3%86.pdf"
      },
      {
        "title": "Ritus initiales",
        "url": "https://liturgiapapal.org/attachments/article/744/Ritus%20initiales.pdf"
      },
      {
        "title": "Liturgia verbi",
        "url": "https://liturgiapapal.org/attachments/article/744/Liturgia%20verbi.pdf"
      },
      {
        "title": "Liturgia eucharistica",
        "url": "https://liturgiapapal.org/attachments/article/744/Liturgia%20eucharistica.pdf"
      },
      {
        "title": "Praefationibus",
        "url": "https://liturgiapapal.org/attachments/article/744/Praefatios.pdf"
      },
      {
        "title": "Prex Eucharistica I seu Canon Romanus",
        "url": "https://liturgiapapal.org/attachments/article/744/Prex%20I.pdf"
      },
      {
        "title": "Prex Eucharistica II",
        "url": "https://liturgiapapal.org/attachments/article/744/Prex%20II.pdf"
      },
      {
        "title": "Prex Eucharistica III",
        "url": "https://liturgiapapal.org/attachments/article/744/Prex%20III.pdf"
      },
      {
        "title": "Prex Eucharistica IV",
        "url": "https://liturgiapapal.org/attachments/article/744/Prex%20IV.pdf"
      },
      {
        "title": "Ritus communionis",
        "url": "https://liturgiapapal.org/attachments/article/744/Communionis.pdf"
      },
      {
        "title": "Ritus conclusionis",
        "url": "https://liturgiapapal.org/attachments/article/744/Conclusionis.pdf"
      }
    ],
    "sections": []
  },
  "https://liturgiapapal.org/attachments/article/396/IGMR1.pdf": {
    "id": "lp-pdf-12-detail",
    "title": "Instrucci\xF3n General del Misal Romano (IGMR)",
    "category": "Libros y Rituales",
    "url": "https://liturgiapapal.org/attachments/article/396/IGMR1.pdf",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Instrucci\xF3n General del Misal Romano (IGMR)",
        "url": "https://liturgiapapal.org/attachments/article/396/IGMR1.pdf"
      }
    ],
    "sections": []
  },
  "https://liturgiapapal.org/attachments/article/731/Ordenacion%20Lecturas%20Misa.pdf": {
    "id": "lp-pdf-13-detail",
    "title": "Ordenaci\xF3n de las Lecturas de la Misa",
    "category": "Libros y Rituales",
    "url": "https://liturgiapapal.org/attachments/article/731/Ordenacion%20Lecturas%20Misa.pdf",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Ordenaci\xF3n de las Lecturas de la Misa",
        "url": "https://liturgiapapal.org/attachments/article/731/Ordenacion%20Lecturas%20Misa.pdf"
      }
    ],
    "sections": []
  },
  "https://liturgiapapal.org/attachments/article/602/OGLH.pdf": {
    "id": "lp-pdf-14-detail",
    "title": "Ordenaci\xF3n General de la Liturgia de las Horas (OGLH)",
    "category": "Libros y Rituales",
    "url": "https://liturgiapapal.org/attachments/article/602/OGLH.pdf",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Ordenaci\xF3n General de la Liturgia de las Horas (OGLH)",
        "url": "https://liturgiapapal.org/attachments/article/602/OGLH.pdf"
      }
    ],
    "sections": []
  },
  "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/736-bendicional.html": {
    "id": "lp-pdf-15-detail",
    "title": "Bendicional (De benedictionibus)",
    "category": "Libros y Rituales",
    "url": "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/736-bendicional.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "ORIENTACIONES GENERALES",
        "url": "https://liturgiapapal.org/attachments/article/966/ORIENTACIONES%20GENERALES.pdf"
      },
      {
        "title": "PRIMERA PARTE: BENDICIONES QUE SE REFIEREN DIRECTAMENTE A LAS PERSONAS",
        "url": "https://liturgiapapal.org/attachments/article/966/I%20Parte.pdf"
      },
      {
        "title": "Bendici\xF3n de las familias y de sus miembros",
        "url": "https://liturgiapapal.org/attachments/article/966/Familias%20Completo.pdf"
      },
      {
        "title": "Bendici\xF3n de las familias",
        "url": "https://liturgiapapal.org/attachments/article/966/Familias.pdf"
      },
      {
        "title": "Bendici\xF3n anual de las familias en sus propias casas",
        "url": "https://liturgiapapal.org/attachments/article/966/Anual%20familias.pdf"
      },
      {
        "title": "Bendiciones de los esposos",
        "url": "https://liturgiapapal.org/attachments/article/966/Esposos.pdf"
      },
      {
        "title": "Bendiciones de los ni\xF1os",
        "url": "https://liturgiapapal.org/attachments/article/966/Nin%CC%83os.pdf"
      },
      {
        "title": "Bendici\xF3n de los hijos",
        "url": "https://liturgiapapal.org/attachments/article/966/Hijos.pdf"
      },
      {
        "title": "Bendici\xF3n de los prometidos",
        "url": "https://liturgiapapal.org/attachments/article/966/Prometidos.pdf"
      },
      {
        "title": "Bendici\xF3n de la mujer antes o desp\xFAes del parto",
        "url": "https://liturgiapapal.org/attachments/article/966/Parto.pdf"
      },
      {
        "title": "Bendici\xF3n de los ancianos que ya no salen de casa",
        "url": "https://liturgiapapal.org/attachments/article/966/Ancianos.pdf"
      },
      {
        "title": "Bendici\xF3n de los enfermos",
        "url": "https://liturgiapapal.org/attachments/article/966/Enfermos.pdf"
      },
      {
        "title": "Bendici\xF3n de los que son enviados a anunciar el evangelio",
        "url": "https://liturgiapapal.org/attachments/article/966/Anunciar.pdf"
      },
      {
        "title": "Bendiciones relativas a la catequesis y a la oraci\xF3n en com\xFAn",
        "url": "https://liturgiapapal.org/attachments/article/966/Catequesis.pdf"
      },
      {
        "title": "Bendici\xF3n para diversos ministerios eclesi\xE1sticos",
        "url": "https://liturgiapapal.org/attachments/article/966/Ministerios1.pdf"
      },
      {
        "title": "Bendici\xF3n de ac\xF3litos",
        "url": "https://liturgiapapal.org/attachments/article/966/Acolitos.pdf"
      },
      {
        "title": "Bendici\xF3n de ministros de la caridad",
        "url": "https://liturgiapapal.org/attachments/article/966/Caridad.pdf"
      },
      {
        "title": "Bendici\xF3n de las asociaciones de ayuda en las necesidades p\xFAblicas",
        "url": "https://liturgiapapal.org/attachments/article/966/Asociac.pdf"
      },
      {
        "title": "Bendici\xF3n de los peregrinos",
        "url": "https://liturgiapapal.org/attachments/article/966/Peregrinos.pdf"
      },
      {
        "title": "Bendici\xF3n de los que van a emprender un viaje",
        "url": "https://liturgiapapal.org/attachments/article/966/Viaje.pdf"
      },
      {
        "title": "SEGUNDA PARTE: BENDICIONES QUE ATA\xF1EN A LAS CONSTRUCCIONES Y A LAS DIVERSAS ACTIVIDADES DE LOS CRISTIANOS",
        "url": "https://liturgiapapal.org/attachments/article/967/II%20Parte.pdf"
      },
      {
        "title": "Bendici\xF3n de los trabajos que preparan la estructura de un nuevo edificio",
        "url": "https://liturgiapapal.org/attachments/article/967/Primera%20piedra.pdf"
      },
      {
        "title": "Bendici\xF3n de una nueva casa",
        "url": "https://liturgiapapal.org/attachments/article/967/Casa2.pdf"
      },
      {
        "title": "Bendici\xF3n de un nuevo seminario",
        "url": "https://liturgiapapal.org/attachments/article/967/Seminario.pdf"
      },
      {
        "title": "Bendici\xF3n de una nueva casa religiosa",
        "url": "https://liturgiapapal.org/attachments/article/967/Casareligiosa.pdf"
      },
      {
        "title": "Bendici\xF3n de una nueva escuela o universidad",
        "url": "https://liturgiapapal.org/attachments/article/967/Escuela.pdf"
      },
      {
        "title": "Bendici\xF3n de una nueva biblioteca",
        "url": "https://liturgiapapal.org/attachments/article/967/Biblioteca.pdf"
      },
      {
        "title": "Bendici\xF3n de un nuevo hospital o de cualquier centro destinado al cuidado de los enfermos",
        "url": "https://liturgiapapal.org/attachments/article/967/Hospital.pdf"
      },
      {
        "title": "Bendici\xF3n de un laboratorio, un taller o una tienda de comercio",
        "url": "https://liturgiapapal.org/attachments/article/967/Taller.pdf"
      },
      {
        "title": "Bendici\xF3n de locales destinados a los medios de comunicaci\xF3n social",
        "url": "https://liturgiapapal.org/attachments/article/967/COmunicacion.pdf"
      },
      {
        "title": "Bendici\xF3n de gimnasios y otras instalaciones deportivas",
        "url": "https://liturgiapapal.org/attachments/article/967/Depote.pdf"
      },
      {
        "title": "Bendici\xF3n de todo lo relacionado con los desplazamientos humanos",
        "url": "https://liturgiapapal.org/attachments/article/967/Desplazamiento.pdf"
      },
      {
        "title": "Bendici\xF3n de algunos instrumentos t\xE9cnicos",
        "url": "https://liturgiapapal.org/attachments/article/967/Te%CC%81cnicos.pdf"
      },
      {
        "title": "Bendici\xF3n de los instrumentos de trabajo",
        "url": "https://liturgiapapal.org/attachments/article/967/Instumentos%20trabajo.pdf"
      },
      {
        "title": "Bendici\xF3n de una bandera",
        "url": "https://liturgiapapal.org/attachments/article/967/Bandera.pdf"
      },
      {
        "title": "Bendici\xF3n de los animales",
        "url": "https://liturgiapapal.org/attachments/article/967/Animales.pdf"
      },
      {
        "title": "Bendici\xF3n de los campos, las tierras de cultivo y los terrenos de pasto",
        "url": "https://liturgiapapal.org/attachments/article/967/Campo.pdf"
      },
      {
        "title": "Bendici\xF3n de los t\xE9rminos de una poblaci\xF3n",
        "url": "https://liturgiapapal.org/attachments/article/967/Poblacio%CC%81n.pdf"
      },
      {
        "title": "Bendici\xF3n en la presentaci\xF3n de los nuevos frutos",
        "url": "https://liturgiapapal.org/attachments/article/967/Frutos.pdf"
      },
      {
        "title": "Bendici\xF3n de la mesa",
        "url": "https://liturgiapapal.org/attachments/article/967/Mesa.pdf"
      },
      {
        "title": "TERCERA PARTE: BENDICI\xF3N DE LAS COSAS QUE EN LAS IGLESIAS SE DESTINAN AL USO LIT\xFARGICO O A LAS PR\xE1CTICAS DE DEVOCI\xF3N",
        "url": "https://liturgiapapal.org/attachments/article/968/III%20Parte.pdf"
      },
      {
        "title": "Bendici\xF3n del baptisterio o de la nueva pila bautismal",
        "url": "https://liturgiapapal.org/attachments/article/968/Bautismal.pdf"
      },
      {
        "title": "Bendiciones con ocasi\xF3n de la inauguraci\xF3n de una c\xE1tedra o una sede presidencial, de un amb\xF3n, de un sagrario o de una sede para la celebraci\xF3n del sacramento de la penitencia",
        "url": "https://liturgiapapal.org/attachments/article/968/PartesIglesia.pdf"
      },
      {
        "title": "C\xE1tedra o una sede presidencial",
        "url": "https://liturgiapapal.org/attachments/article/968/Sede.pdf"
      },
      {
        "title": "Amb\xF3n",
        "url": "https://liturgiapapal.org/attachments/article/968/Ambo%CC%81n.pdf"
      },
      {
        "title": "Sagrario",
        "url": "https://liturgiapapal.org/attachments/article/968/Sagrario.pdf"
      },
      {
        "title": "Sede para la celebraci\xF3n del sacramento de la penitencia",
        "url": "https://liturgiapapal.org/attachments/article/968/Confesionario.pdf"
      },
      {
        "title": "Bendici\xF3n de una nueva puerta de la Iglesia",
        "url": "https://liturgiapapal.org/attachments/article/968/Puerta.pdf"
      },
      {
        "title": "Bendici\xF3n de una nueva cruz que se ha de exponer a la p\xFAblica veneraci\xF3n",
        "url": "https://liturgiapapal.org/attachments/article/968/Cruz.pdf"
      },
      {
        "title": "Bendici\xF3n de las im\xE1genes que se exponen a la p\xFAblica veneraci\xF3n de los fieles",
        "url": "https://liturgiapapal.org/attachments/article/968/Ima%CC%81genes.pdf"
      },
      {
        "title": "Bendici\xF3n de una campana",
        "url": "https://liturgiapapal.org/attachments/article/968/Campana.pdf"
      },
      {
        "title": "Bendici\xF3n de un \xF3rgano",
        "url": "https://liturgiapapal.org/attachments/article/968/Organo.pdf"
      },
      {
        "title": "Bendici\xF3n de objetos que se usan en las celebraciones lit\xFArgicas",
        "url": "https://liturgiapapal.org/attachments/article/968/Celebrac.pdf"
      },
      {
        "title": "Bendici\xF3n del agua fuera de la celebraci\xF3n de la misa",
        "url": "https://liturgiapapal.org/attachments/article/968/Agua.pdf"
      },
      {
        "title": "Bendici\xF3n de la corona de Adviento",
        "url": "https://liturgiapapal.org/attachments/article/968/Adviento.pdf"
      },
      {
        "title": "Bendici\xF3n del Bel\xE9n navide\xF1o",
        "url": "https://liturgiapapal.org/attachments/article/968/Belen.pdf"
      },
      {
        "title": "Bendici\xF3n del \xE1rbol de Navidad",
        "url": "https://liturgiapapal.org/attachments/article/968/Arbol1.pdf"
      },
      {
        "title": "Bendici\xF3n de las estaciones del v\xEDa crucis",
        "url": "https://liturgiapapal.org/attachments/article/968/Via%20Crucis.pdf"
      },
      {
        "title": "Bendici\xF3n de un cementerio",
        "url": "https://liturgiapapal.org/attachments/article/968/Cementerio.pdf"
      },
      {
        "title": "CUARTA PARTE: BENDICI\xF3N DE CIERTOS OBJETOS DE DEVOCI\xF3N DEL PUEBLO CRISTIANO",
        "url": "https://liturgiapapal.org/attachments/article/968/IV%20Parte.pdf"
      },
      {
        "title": "Bendici\xF3n de bebidas, comestibles u otras cosas por motivos de devoci\xF3n",
        "url": "https://liturgiapapal.org/attachments/article/968/Comestibles.pdf"
      },
      {
        "title": "Bendici\xF3n de los objetos destinados a ejercitar la piedad y la devoci\xF3n",
        "url": "https://liturgiapapal.org/attachments/article/968/Devocion.pdf"
      },
      {
        "title": "Bendici\xF3n de los rosarios",
        "url": "https://liturgiapapal.org/attachments/article/968/Rosario.pdf"
      },
      {
        "title": "Bendici\xF3n e imposici\xF3n del escapulario",
        "url": "https://liturgiapapal.org/attachments/article/968/Escapulario.pdf"
      },
      {
        "title": "Bendici\xF3n de un h\xE1bito",
        "url": "https://liturgiapapal.org/attachments/article/968/Habito.pdf"
      },
      {
        "title": "QUINTA PARTE: BENDICIONES PARA DIVERSAS CIRCUNSTANCIAS",
        "url": "https://liturgiapapal.org/attachments/article/968/V%20Parte.pdf"
      },
      {
        "title": "Bendici\xF3n en la acci\xF3n de gracias por los beneficios recibidos",
        "url": "https://liturgiapapal.org/attachments/article/968/Gracias.pdf"
      },
      {
        "title": "Bendici\xF3n para diversas ocasiones",
        "url": "https://liturgiapapal.org/attachments/article/968/Diversas.pdf"
      },
      {
        "title": "Parte 3",
        "url": "https://liturgiapapal.org/attachments/article/737/Parte%203.pdf"
      }
    ],
    "sections": []
  },
  "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/1046-ritual-de-dedicaci%C3%B3n-de-iglesias-y-altares.html": {
    "id": "lp-pdf-16-detail",
    "title": "Ritual de dedicaci\xF3n de iglesias y altares",
    "category": "Libros y Rituales",
    "url": "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/1046-ritual-de-dedicaci%C3%B3n-de-iglesias-y-altares.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "I. Colocaci\xF3n de la primera piedra o comienzo de la construcci\xF3n de una iglesia",
        "url": "https://liturgiapapal.org/attachments/article/1045/COLOCACIO%CC%81N%20DE%20LA%20PRIMERA%20PIEDRA%20O%20COMIENZO%20DE%20LA%20CONSTRUCCIO%CC%81N%20DE%20UNA%20IGLESIA.pdf"
      },
      {
        "title": "II. Dedicaci\xF3n de una iglesia",
        "url": "https://liturgiapapal.org/attachments/article/1045/DEDICACIO%CC%81N%20DE%20UNA%20IGLESIA.pdf"
      },
      {
        "title": "III. Dedicaci\xF3n de una iglesia en la cual ya se celebran habitualmente los Sagrados Misterios",
        "url": "https://liturgiapapal.org/attachments/article/1045/Donde%20ya%20se%20celebra.pdf"
      },
      {
        "title": "IV. Dedicaci\xF3n de un altar",
        "url": "https://liturgiapapal.org/attachments/article/1045/Dedicacion%20de%20un%20altar.pdf"
      },
      {
        "title": "V. Bendici\xF3n de un altar m\xF3vil",
        "url": "https://liturgiapapal.org/attachments/article/1045/BENDICIO%CC%81N%20DE%20UN%20ALTAR.pdf"
      }
    ],
    "sections": []
  },
  "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/756-ritual-de-exequias.html": {
    "id": "lp-pdf-17-detail",
    "title": "Ritual de exequias",
    "category": "Libros y Rituales",
    "url": "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/756-ritual-de-exequias.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Praenotanda",
        "url": "https://liturgiapapal.org/attachments/article/755/Praenotanda.pdf"
      },
      {
        "title": "Preces para antes de las exequias",
        "url": "https://liturgiapapal.org/attachments/article/755/Preces%20para%20antes%20de%20las%20exequias.pdf"
      },
      {
        "title": "Forma t\xEDpica de las exequias con tres estaciones",
        "url": "https://liturgiapapal.org/attachments/article/755/Forma%20ti%CC%81pica%20de%20las%20exequias.pdf"
      },
      {
        "title": "Rito simplificado de las exequias con una sola estaci\xF3n en la iglesia",
        "url": "https://liturgiapapal.org/attachments/article/755/Rito%20simplificado%20de%20exequias.pdf"
      },
      {
        "title": "Celebraci\xF3n de las exequias ante la urna de las cenizas",
        "url": "https://liturgiapapal.org/attachments/article/755/Exequias%20ante%20cenizas.pdf"
      }
    ],
    "sections": []
  },
  "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/566-oraciones-para-revestirse.html": {
    "id": "lp-pdf-18-detail",
    "title": "Oraciones para revestirse (Ad induendas vestes)",
    "category": "Libros y Rituales",
    "url": "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/566-oraciones-para-revestirse.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Oraciones Misa",
        "url": "https://liturgiapapal.org/attachments/article/518/Oraciones%20Misa.pdf"
      },
      {
        "title": "Oraciones que puede rezar el di\xE1cono",
        "url": "https://liturgiapapal.org/attachments/article/518/Oraciones%20diacono.pdf"
      },
      {
        "title": "Oraciones que puede rezar el presb\xEDtero",
        "url": "https://liturgiapapal.org/attachments/article/518/Oraciones%20presbitero.pdf"
      },
      {
        "title": "Oraciones que puede rezar el obispo",
        "url": "https://liturgiapapal.org/attachments/article/518/Oraciones%20obispo.pdf"
      }
    ],
    "sections": []
  },
  "https://liturgiapapal.org/files/Sacrosanctum%20Concilium.pdf": {
    "id": "lp-pdf-19-detail",
    "title": "Constituci\xF3n Sacrosanctum Concilium",
    "category": "Libros y Rituales",
    "url": "https://liturgiapapal.org/files/Sacrosanctum%20Concilium.pdf",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Constituci\xF3n Sacrosanctum Concilium",
        "url": "https://liturgiapapal.org/files/Sacrosanctum%20Concilium.pdf"
      }
    ],
    "sections": []
  },
  "https://liturgiapapal.org/attachments/article/495/Directorio%20Homilietico.pdf": {
    "id": "lp-pdf-20-detail",
    "title": "Directorio Homil\xE9tico",
    "category": "Libros y Rituales",
    "url": "https://liturgiapapal.org/attachments/article/495/Directorio%20Homilietico.pdf",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Directorio Homil\xE9tico",
        "url": "https://liturgiapapal.org/attachments/article/495/Directorio%20Homilietico.pdf"
      }
    ],
    "sections": []
  },
  "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/1149-rito-para-instituir-catequistas.html": {
    "id": "lp-pdf-21-detail",
    "title": "Rito para instituir Catequistas",
    "category": "Sacramentales",
    "url": "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/1149-rito-para-instituir-catequistas.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Versi\xF3n t\xEDpica latina",
        "url": "https://liturgiapapal.org/attachments/article/1148/CATECHISTARUM.pdf"
      },
      {
        "title": "Traducci\xF3n al espa\xF1ol",
        "url": "https://liturgiapapal.org/attachments/article/1148/Catequistas.pdf"
      }
    ],
    "sections": []
  },
  "https://liturgiapapal.org/attachments/article/1083/Lectores%20y%20acolitos.pdf": {
    "id": "lp-pdf-22-detail",
    "title": "Rito para la instituci\xF3n de Lectores y Ac\xF3litos",
    "category": "Sacramentales",
    "url": "https://liturgiapapal.org/attachments/article/1083/Lectores%20y%20acolitos.pdf",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Rito para la instituci\xF3n de Lectores y Ac\xF3litos",
        "url": "https://liturgiapapal.org/attachments/article/1083/Lectores%20y%20acolitos.pdf"
      }
    ],
    "sections": []
  },
  "https://liturgiapapal.org/attachments/article/1076/Indulgencias.pdf": {
    "id": "lp-pdf-23-detail",
    "title": "Manual de indulgencias",
    "category": "Sacramentales",
    "url": "https://liturgiapapal.org/attachments/article/1076/Indulgencias.pdf",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Manual de indulgencias",
        "url": "https://liturgiapapal.org/attachments/article/1076/Indulgencias.pdf"
      }
    ],
    "sections": []
  },
  "https://liturgiapapal.org/attachments/article/668/Directorio%20Ausencia%20Presbitero%20.pdf": {
    "id": "lp-pdf-24-detail",
    "title": "Directorio para celebraciones en ausencia de presb\xEDtero",
    "category": "Sacramentales",
    "url": "https://liturgiapapal.org/attachments/article/668/Directorio%20Ausencia%20Presbitero%20.pdf",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Directorio para celebraciones en ausencia de presb\xEDtero",
        "url": "https://liturgiapapal.org/attachments/article/668/Directorio%20Ausencia%20Presbitero%20.pdf"
      }
    ],
    "sections": []
  },
  "https://liturgiapapal.org/index.php/manual-de-liturgia/sacramentales/1037-la-bendici%C3%B3n-de-la-corona-de-adviento.html": {
    "id": "lp-pdf-25-detail",
    "title": "La bendici\xF3n de la Corona de Adviento",
    "category": "Sacramentales",
    "url": "https://liturgiapapal.org/index.php/manual-de-liturgia/sacramentales/1037-la-bendici%C3%B3n-de-la-corona-de-adviento.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Bendici\xF3n de la Corona de Adviento (PDF original)",
        "url": "https://liturgiapapal.org/attachments/article/968/Adviento.pdf"
      }
    ],
    "sections": []
  },
  "https://liturgiapapal.org/index.php/manual-de-liturgia/sacramentales/1042-la-bendici%C3%B3n-del-%C2%ABbel%C3%A9n%C2%BB-o-%C2%ABnacimiento%C2%BB.html": {
    "id": "lp-pdf-26-detail",
    "title": "La bendici\xF3n del \xABbel\xE9n\xBB o \xABnacimiento\xBB",
    "category": "Sacramentales",
    "url": "https://liturgiapapal.org/index.php/manual-de-liturgia/sacramentales/1042-la-bendici%C3%B3n-del-%C2%ABbel%C3%A9n%C2%BB-o-%C2%ABnacimiento%C2%BB.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Bendici\xF3n del Bel\xE9n o Nacimiento (PDF original)",
        "url": "https://liturgiapapal.org/attachments/article/968/Belen.pdf"
      }
    ],
    "sections": []
  },
  "https://liturgiapapal.org/index.php/manual-de-liturgia/sacramentales/1043-bendici%C3%B3n-del-%C3%A1rbol-de-navidad.html": {
    "id": "lp-pdf-27-detail",
    "title": "Bendici\xF3n del \xE1rbol de Navidad",
    "category": "Sacramentales",
    "url": "https://liturgiapapal.org/index.php/manual-de-liturgia/sacramentales/1043-bendici%C3%B3n-del-%C3%A1rbol-de-navidad.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Bendici\xF3n del \xE1rbol de Navidad (PDF original)",
        "url": "https://liturgiapapal.org/attachments/article/968/Arbol1.pdf"
      }
    ],
    "sections": []
  },
  "https://liturgiapapal.org/index.php/manual-de-liturgia/sacramentales/1144-bendici%C3%B3n-de-los-animales.html": {
    "id": "lp-pdf-28-detail",
    "title": "Bendici\xF3n de los animales",
    "category": "Sacramentales",
    "url": "https://liturgiapapal.org/index.php/manual-de-liturgia/sacramentales/1144-bendici%C3%B3n-de-los-animales.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Bendici\xF3n de los animales (PDF original)",
        "url": "https://liturgiapapal.org/attachments/article/967/Animales.pdf"
      }
    ],
    "sections": []
  },
  "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/502-ceremonial-de-los-obispos.html": {
    "id": "lp-pdf-29-detail",
    "title": "Ceremonial de los Obispos",
    "category": "Liturgia Episcopal",
    "url": "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/502-ceremonial-de-los-obispos.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Proemio",
        "url": "https://liturgiapapal.org/attachments/article/1015/PROEMIO.pdf"
      },
      {
        "title": "Parte I: La liturgia episcopal en general",
        "url": "https://liturgiapapal.org/attachments/article/1015/1%20Parte.pdf"
      },
      {
        "title": "I. \xCDndole e importancia de la liturgia episcopal",
        "url": "https://liturgiapapal.org/attachments/article/1015/1.1.pdf"
      },
      {
        "title": "II. Oficios y ministerios en la liturgia episcopal",
        "url": "https://liturgiapapal.org/attachments/article/1015/1.2.pdf"
      },
      {
        "title": "III. La iglesia catedral",
        "url": "https://liturgiapapal.org/attachments/article/1015/1.3.pdf"
      },
      {
        "title": "IV. Algunas normas m\xE1s generales",
        "url": "https://liturgiapapal.org/attachments/article/1015/1.4.pdf"
      },
      {
        "title": "Parte II: La Misa",
        "url": "https://liturgiapapal.org/attachments/article/1015/2%20Parte.pdf"
      },
      {
        "title": "I. La Misa estacional del obispo diocesano",
        "url": "https://liturgiapapal.org/attachments/article/1015/2.1.pdf"
      },
      {
        "title": "II. Otras Misas celebradas por el obispo",
        "url": "https://liturgiapapal.org/attachments/article/1015/2.2.pdf"
      },
      {
        "title": "III. Misa presidida por el obispo sin que celebre la eucarist\xEDa",
        "url": "https://liturgiapapal.org/attachments/article/1015/2.3.pdf"
      },
      {
        "title": "Parte III: Liturgia de las Horas y celebraciones de la Palabra de Dios",
        "url": "https://liturgiapapal.org/attachments/article/1015/3%20Parte.pdf"
      },
      {
        "title": "I. Celebraci\xF3n de v\xEDsperas en las principales solemnidades",
        "url": "https://liturgiapapal.org/attachments/article/1015/3.1.pdf"
      },
      {
        "title": "II. V\xEDsperas celebradas en forma m\xE1s simple",
        "url": "https://liturgiapapal.org/attachments/article/1015/3.2.pdf"
      },
      {
        "title": "III. Laudes matutinas",
        "url": "https://liturgiapapal.org/attachments/article/1015/3.3.pdf"
      },
      {
        "title": "IV. Oficio de lectura",
        "url": "https://liturgiapapal.org/attachments/article/1015/3.4.pdf"
      },
      {
        "title": "V. Tercia, sexta, nona",
        "url": "https://liturgiapapal.org/attachments/article/1015/3.5.pdf"
      },
      {
        "title": "VI. Completas.",
        "url": "https://liturgiapapal.org/attachments/article/1015/3.6.pdf"
      },
      {
        "title": "VII. Celebraciones de la Palabra de Dios.VII. Celebraciones de la Palabra de Dios",
        "url": "https://liturgiapapal.org/attachments/article/1015/3.7.pdf"
      },
      {
        "title": "Parte IV. Celebraci\xF3n de los Misterios del Se\xF1or durante el a\xF1o lit\xFArgico",
        "url": "https://liturgiapapal.org/attachments/article/1015/4%20parte.pdf"
      },
      {
        "title": "I. Tiempo de Adviento y de Navidad",
        "url": "https://liturgiapapal.org/attachments/article/1015/4.1.pdf"
      },
      {
        "title": "II. Fiesta de la Presentaci\xF3n del Se\xF1or",
        "url": "https://liturgiapapal.org/attachments/article/1015/4.2.pdf"
      },
      {
        "title": "III. Tiempo de Cuaresma",
        "url": "https://liturgiapapal.org/attachments/article/1015/4.3.pdf"
      },
      {
        "title": "IV. Mi\xE9rcoles de Ceniza",
        "url": "https://liturgiapapal.org/attachments/article/1015/4.4.pdf"
      },
      {
        "title": "V. Asambleas cuaresmales",
        "url": "https://liturgiapapal.org/attachments/article/1015/4.5.pdf"
      },
      {
        "title": "VI. Domingo de Ramos en la Pasi\xF3n del Se\xF1or",
        "url": "https://liturgiapapal.org/attachments/article/1015/4.6.pdf"
      },
      {
        "title": "VII. Misa Crismal",
        "url": "https://liturgiapapal.org/attachments/article/1015/4.7.pdf"
      },
      {
        "title": "VIII. Sagrado Triduo Pascual",
        "url": "https://liturgiapapal.org/attachments/article/1015/4.8.pdf"
      },
      {
        "title": "IX. Misa en la Cena del Se\xF1or",
        "url": "https://liturgiapapal.org/attachments/article/1015/4.9.pdf"
      },
      {
        "title": "X. Celebraci\xF3n de la Pasi\xF3n del Se\xF1or",
        "url": "https://liturgiapapal.org/attachments/article/1015/4.10.pdf"
      },
      {
        "title": "XI. Vigilia Pascual",
        "url": "https://liturgiapapal.org/attachments/article/1015/4.11.pdf"
      },
      {
        "title": "XII. Tiempo Pascual",
        "url": "https://liturgiapapal.org/attachments/article/1015/4.12.pdf"
      },
      {
        "title": "XIII. Tiempo durante el a\xF1o",
        "url": "https://liturgiapapal.org/attachments/article/1015/4.13.pdf"
      },
      {
        "title": "XIV. Rogativas y cuatro t\xE9mporas del a\xF1o",
        "url": "https://liturgiapapal.org/attachments/article/1015/4.14.pdf"
      },
      {
        "title": "XV. Solemnidad del Sant\xEDsimo Cuerpo y Sangre de Cristo",
        "url": "https://liturgiapapal.org/attachments/article/1015/4.15.pdf"
      },
      {
        "title": "XVI. Conmemoraci\xF3n de todos los fieles difuntos",
        "url": "https://liturgiapapal.org/attachments/article/1015/4.16.pdf"
      },
      {
        "title": "Parte V. Los Sacramentos",
        "url": "https://liturgiapapal.org/attachments/article/1015/5%20Parte.pdf"
      },
      {
        "title": "I. Iniciaci\xF3n cristiana",
        "url": "https://liturgiapapal.org/attachments/article/1015/5.1.pdf"
      },
      {
        "title": "II. Sacramento del orden",
        "url": "https://liturgiapapal.org/attachments/article/1015/5.2.pdf"
      },
      {
        "title": "III. Sacramento del matrimonio",
        "url": "https://liturgiapapal.org/attachments/article/1015/5.3.pdf"
      },
      {
        "title": "IV. Sacramento de la penitencia",
        "url": "https://liturgiapapal.org/attachments/article/1015/5.4.pdf"
      },
      {
        "title": "V. El sacramento de la unci\xF3n de los enfermos",
        "url": "https://liturgiapapal.org/attachments/article/1015/5.5.pdf"
      },
      {
        "title": "Parte VI. Sacramentales",
        "url": "https://liturgiapapal.org/attachments/article/1015/6%20Parte.pdf"
      },
      {
        "title": "I. Bendici\xF3n de un abad",
        "url": "https://liturgiapapal.org/attachments/article/1015/6.1.pdf"
      },
      {
        "title": "II. Bendici\xF3n de una abadesa",
        "url": "https://liturgiapapal.org/attachments/article/1015/6.2.pdf"
      },
      {
        "title": "III. Consagraci\xF3n de v\xEDrgenes",
        "url": "https://liturgiapapal.org/attachments/article/1015/6.3.pdf"
      },
      {
        "title": "IV. Profesi\xF3n perpetua de los religiosos",
        "url": "https://liturgiapapal.org/attachments/article/1015/6.4.pdf"
      },
      {
        "title": "V. Profesi\xF3n perpetua de religiosas",
        "url": "https://liturgiapapal.org/attachments/article/1015/6.5.pdf"
      },
      {
        "title": "VI. Instituci\xF3n de lectores y de ac\xF3litos",
        "url": "https://liturgiapapal.org/attachments/article/1015/6.6.pdf"
      },
      {
        "title": "VII. Exequias presididas por el obispo",
        "url": "https://liturgiapapal.org/attachments/article/1015/6.7.pdf"
      },
      {
        "title": "VIII. Colocaci\xF3n de la primera piedra o comienzo de la construcci\xF3n de una iglesia",
        "url": "https://liturgiapapal.org/attachments/article/1015/6.8.pdf"
      },
      {
        "title": "IX. Dedicaci\xF3n de una iglesia",
        "url": "https://liturgiapapal.org/attachments/article/1015/6.9.pdf"
      },
      {
        "title": "X. Dedicaci\xF3n de una iglesia en la cual ya se celebran habitualmente los sagrados misterios",
        "url": "https://liturgiapapal.org/attachments/article/1015/6.10.pdf"
      },
      {
        "title": "XI. Dedicaci\xF3n de un altar",
        "url": "https://liturgiapapal.org/attachments/article/1015/6.11.pdf"
      },
      {
        "title": "XII. Bendici\xF3n de una iglesia",
        "url": "https://liturgiapapal.org/attachments/article/1015/6.12.pdf"
      },
      {
        "title": "XIII. Bendici\xF3n de un altar",
        "url": "https://liturgiapapal.org/attachments/article/1015/6.13.pdf"
      },
      {
        "title": "XIV. Bendici\xF3n del c\xE1liz y de la patena",
        "url": "https://liturgiapapal.org/attachments/article/1015/6.14.pdf"
      },
      {
        "title": "XV. Bendici\xF3n de una nueva fuente bautismal",
        "url": "https://liturgiapapal.org/attachments/article/1015/6.15.pdf"
      },
      {
        "title": "XVI. Bendici\xF3n de una cruz nueva para exponerla a la veneraci\xF3n publica",
        "url": "https://liturgiapapal.org/attachments/article/1015/6.16.pdf"
      },
      {
        "title": "XVII. Bendici\xF3n de la campana",
        "url": "https://liturgiapapal.org/attachments/article/1015/6.17.pdf"
      },
      {
        "title": "XVIII. Ritual de la coronaci\xF3n de una imagen de la Sant\xEDsima Virgen Mar\xEDa",
        "url": "https://liturgiapapal.org/attachments/article/1015/6.18.pdf"
      },
      {
        "title": "XIX. Bendici\xF3n de un cementerio",
        "url": "https://liturgiapapal.org/attachments/article/1015/6.19.pdf"
      },
      {
        "title": "XX. Rogativa p\xFAblica que debe hacerse cuando se ha inferido una grave injuria a una iglesia",
        "url": "https://liturgiapapal.org/attachments/article/1015/6.20.pdf"
      },
      {
        "title": "XXI. Procesiones",
        "url": "https://liturgiapapal.org/attachments/article/1015/6.21.pdf"
      },
      {
        "title": "XXII. Exposici\xF3n y bendici\xF3n Eucar\xEDstica",
        "url": "https://liturgiapapal.org/attachments/article/1015/6.22.pdf"
      },
      {
        "title": "XXIII. Bendiciones que da el obispo",
        "url": "https://liturgiapapal.org/attachments/article/1015/6.23.pdf"
      },
      {
        "title": "Parte VII. D\xEDas notables de la vida del obispo",
        "url": "https://liturgiapapal.org/attachments/article/1015/7%20Parte.pdf"
      },
      {
        "title": "I. Elecci\xF3n del obispo",
        "url": "https://liturgiapapal.org/attachments/article/1015/7.1.pdf"
      },
      {
        "title": "II. Ordenaci\xF3n del obispo",
        "url": "https://liturgiapapal.org/attachments/article/1015/7.2.pdf"
      },
      {
        "title": "III. Toma de posesi\xF3n de la di\xF3cesis",
        "url": "https://liturgiapapal.org/attachments/article/1015/7.3.pdf"
      },
      {
        "title": "IV. Recepci\xF3n del obispo en su iglesia catedral",
        "url": "https://liturgiapapal.org/attachments/article/1015/7.4.pdf"
      },
      {
        "title": "V. Imposici\xF3n del palio",
        "url": "https://liturgiapapal.org/attachments/article/1015/7.5.pdf"
      },
      {
        "title": "VI. Traslado de un obispo a otra sede o renuncia de un obispo",
        "url": "https://liturgiapapal.org/attachments/article/1015/7.6.pdf"
      },
      {
        "title": "VII. Muerte y exequias del obispo",
        "url": "https://liturgiapapal.org/attachments/article/1015/7.7.pdf"
      },
      {
        "title": "VIII. Sede episcopal vacante",
        "url": "https://liturgiapapal.org/attachments/article/1015/7.8.pdf"
      },
      {
        "title": "IX. Celebraci\xF3n de algunos aniversarios",
        "url": "https://liturgiapapal.org/attachments/article/1015/7.9.pdf"
      },
      {
        "title": "Parte VIII. Celebraciones lit\xFArgicas unidas con actos solemnes de gobierno episcopal",
        "url": "https://liturgiapapal.org/attachments/article/1015/8%20Parte.pdf"
      },
      {
        "title": "I. Concilios plenarios o concilios provinciales y s\xEDnodos diocesanos",
        "url": "https://liturgiapapal.org/attachments/article/1015/8.1.pdf"
      },
      {
        "title": "II. Visita pastoral",
        "url": "https://liturgiapapal.org/attachments/article/1015/8.2.pdf"
      },
      {
        "title": "III. Introducci\xF3n del nuevo p\xE1rroco",
        "url": "https://liturgiapapal.org/attachments/article/1015/8.3.pdf"
      },
      {
        "title": "Ap\xE9ndices",
        "url": "https://liturgiapapal.org/attachments/article/1015/Apendices.pdf"
      },
      {
        "title": "I. Vestiduras de los prelados",
        "url": "https://liturgiapapal.org/attachments/article/1015/A1.pdf"
      },
      {
        "title": "II. Tabla de los d\xEDas lit\xFArgicos",
        "url": "https://liturgiapapal.org/attachments/article/1015/A2.pdf"
      },
      {
        "title": "III. Tabla de las Misas rituales, para diversas circunstancias, votivas y de las Misas por los difuntos",
        "url": "https://liturgiapapal.org/attachments/article/1015/A3.pdf"
      }
    ],
    "sections": []
  },
  "https://liturgiapapal.org/attachments/article/804/Ut%20sivi.pdf": {
    "id": "lp-pdf-30-detail",
    "title": "Instrucci\xF3n Ut sive sollicite (Vestimentas episcopales)",
    "category": "Liturgia Episcopal",
    "url": "https://liturgiapapal.org/attachments/article/804/Ut%20sivi.pdf",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Instrucci\xF3n Ut sive sollicite",
        "url": "https://liturgiapapal.org/attachments/article/804/Ut%20sivi.pdf"
      }
    ],
    "sections": []
  },
  "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/231-celebraciones-de-semana-santa.html": {
    "id": "lp-pdf-31-detail",
    "title": "Misal de Semana Santa",
    "category": "Ritos del A\xF1o",
    "url": "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/231-celebraciones-de-semana-santa.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Versi\xF3n espa\xF1ola",
        "url": "https://liturgiapapal.org/attachments/article/857/Misal%20SS%20Esp%201.pdf"
      },
      {
        "title": "Versi\xF3n mexicana",
        "url": "https://liturgiapapal.org/attachments/article/857/Misal%20SS%20MX%201.pdf"
      },
      {
        "title": "Versi\xF3n espa\xF1ola",
        "url": "https://liturgiapapal.org/attachments/article/855/LECCIONARIO%20SS%20-%20Esp.pdf"
      },
      {
        "title": "Versi\xF3n mexicana",
        "url": "https://liturgiapapal.org/attachments/article/855/LECCIONARIO%20SS%20-%20Mex.pdf"
      }
    ],
    "sections": []
  },
  "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/246-leccionario-de-semana-santa.html": {
    "id": "lp-pdf-32-detail",
    "title": "Leccionario de Semana Santa",
    "category": "Ritos del A\xF1o",
    "url": "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/246-leccionario-de-semana-santa.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Versi\xF3n espa\xF1ola",
        "url": "https://liturgiapapal.org/attachments/article/855/LECCIONARIO%20SS%20-%20Esp.pdf"
      },
      {
        "title": "Versi\xF3n mexicana",
        "url": "https://liturgiapapal.org/attachments/article/855/LECCIONARIO%20SS%20-%20Mex.pdf"
      }
    ],
    "sections": []
  },
  "https://liturgiapapal.org/attachments/article/841/Normas%20preparacion%20Semana%20Santa.pdf": {
    "id": "lp-pdf-33-detail",
    "title": "Normas para la preparaci\xF3n y celebraci\xF3n de la Semana Santa",
    "category": "Ritos del A\xF1o",
    "url": "https://liturgiapapal.org/attachments/article/841/Normas%20preparacion%20Semana%20Santa.pdf",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Normas para la preparaci\xF3n y celebraci\xF3n de la Semana Santa",
        "url": "https://liturgiapapal.org/attachments/article/841/Normas%20preparacion%20Semana%20Santa.pdf"
      }
    ],
    "sections": []
  },
  "https://liturgiapapal.org/attachments/article/563/Nuevas%20Normas%20Universales%20Calendario.pdf": {
    "id": "lp-pdf-34-detail",
    "title": "Normas Universales sobre el A\xF1o Lit\xFArgico y el Calendario",
    "category": "Ritos del A\xF1o",
    "url": "https://liturgiapapal.org/attachments/article/563/Nuevas%20Normas%20Universales%20Calendario.pdf",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Normas Universales sobre el A\xF1o Lit\xFArgico y el Calendario",
        "url": "https://liturgiapapal.org/attachments/article/563/Nuevas%20Normas%20Universales%20Calendario.pdf"
      }
    ],
    "sections": []
  },
  "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/996-semana-santa-en-casa.html": {
    "id": "lp-pdf-35-detail",
    "title": "Semana Santa en casa",
    "category": "Ritos del A\xF1o",
    "url": "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/996-semana-santa-en-casa.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Domingo de Ramos",
        "url": "https://liturgiapapal.org/attachments/article/995/Ramos1.pdf"
      },
      {
        "title": "Jueves Santo",
        "url": "https://liturgiapapal.org/attachments/article/995/Jueves.pdf"
      },
      {
        "title": "Viernes Santo",
        "url": "https://liturgiapapal.org/attachments/article/995/Viernes2.pdf"
      },
      {
        "title": "S\xE1bado Santo",
        "url": "https://liturgiapapal.org/attachments/article/995/Sabado.pdf"
      },
      {
        "title": "Domingo de Pascua",
        "url": "https://liturgiapapal.org/attachments/article/995/Resurreccio%CC%81n.pdf"
      }
    ],
    "sections": []
  },
  "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/1051-navidad-en-casa.html": {
    "id": "lp-pdf-36-detail",
    "title": "Navidad en casa",
    "category": "Ritos del A\xF1o",
    "url": "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/1051-navidad-en-casa.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "La Natividad de nuestro Se\xF1or Jesucristo",
        "url": "https://liturgiapapal.org/attachments/article/1050/Natividad.pdf"
      },
      {
        "title": "Santa Mar\xEDa Madre de Dios",
        "url": "https://liturgiapapal.org/attachments/article/1050/Mari%CC%81a.pdf"
      },
      {
        "title": "La Epifan\xEDa del Se\xF1or",
        "url": "https://liturgiapapal.org/attachments/article/1050/Epifania.pdf"
      },
      {
        "title": "El Bautismo del Se\xF1or",
        "url": "https://liturgiapapal.org/attachments/article/1050/Bautismo.pdf"
      }
    ],
    "sections": []
  },
  "https://liturgiapapal.org/index.php/manual-de-liturgia/ritos-durante-el-a%C3%B1o/236-el-oficio-de-tibieblas.html": {
    "id": "lp-pdf-37-detail",
    "title": "El Oficio de Tinieblas",
    "category": "Ritos del A\xF1o",
    "url": "https://liturgiapapal.org/index.php/manual-de-liturgia/ritos-durante-el-a%C3%B1o/236-el-oficio-de-tibieblas.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Texto del Jueves Santo",
        "url": "https://liturgiapapal.org/attachments/article/1175/Tinieblas%20Jueves.pdf"
      },
      {
        "title": "Texto del Viernes Santo",
        "url": "https://liturgiapapal.org/attachments/article/1175/Tinieblas%20Viernes.pdf"
      },
      {
        "title": "Texto del S\xE1bado Santo",
        "url": "https://liturgiapapal.org/attachments/article/1175/Tinieblas%20Sa%CC%81bado.pdf"
      }
    ],
    "sections": []
  },
  "https://liturgiapapal.org/index.php/manual-de-liturgia/ritos-durante-el-a%C3%B1o/269-la-vigilia-de-pentecost%C3%A9s.html": {
    "id": "lp-pdf-38-detail",
    "title": "La Vigilia de Pentecost\xE9s",
    "category": "Ritos del A\xF1o",
    "url": "https://liturgiapapal.org/index.php/manual-de-liturgia/ritos-durante-el-a%C3%B1o/269-la-vigilia-de-pentecost%C3%A9s.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Textos de la vigilia para M\xE9xico",
        "url": "https://liturgiapapal.org/attachments/article/1030/DOMINGO%20DE%20PENTECOSTE%CC%81S.pdf"
      }
    ],
    "sections": []
  },
  "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/1402-misa-del-jubileo-2025.html": {
    "id": "lp-pdf-39-detail",
    "title": "Misa del Jubileo 2025",
    "category": "Ritos del A\xF1o",
    "url": "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos/1402-misa-del-jubileo-2025.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "VERSI\xD3N DE M\xC9XICO",
        "url": "https://liturgiapapal.org/attachments/article/1175/IUBIL25MEX.pdf"
      },
      {
        "title": "VERSI\xD3N DE ESPA\xD1A",
        "url": "https://liturgiapapal.org/attachments/article/1175/IUBIL25ESP.pdf"
      }
    ],
    "sections": []
  },
  "https://liturgiapapal.org/attachments/article/36/RITO%20DE%20APERTURA.pdf": {
    "id": "lp-pdf-40-detail",
    "title": "Rito de apertura de la Puerta de la Misericordia",
    "category": "Ritos del A\xF1o",
    "url": "https://liturgiapapal.org/attachments/article/36/RITO%20DE%20APERTURA.pdf",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Rito de apertura de la Puerta de la Misericordia",
        "url": "https://liturgiapapal.org/attachments/article/36/RITO%20DE%20APERTURA.pdf"
      }
    ],
    "sections": []
  },
  "https://liturgiapapal.org/attachments/article/318/rito%20conclusion%20jubileo.pdf": {
    "id": "lp-pdf-41-detail",
    "title": "Rito de Conclusi\xF3n del Jubileo en cada di\xF3cesis",
    "category": "Ritos del A\xF1o",
    "url": "https://liturgiapapal.org/attachments/article/318/rito%20conclusion%20jubileo.pdf",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Rito de Conclusi\xF3n del Jubileo en cada di\xF3cesis",
        "url": "https://liturgiapapal.org/attachments/article/318/rito%20conclusion%20jubileo.pdf"
      }
    ],
    "sections": []
  },
  "https://liturgiapapal.org/attachments/article/995/EN%20TIEMPO%20DE%20PANDEMIA%201.pdf": {
    "id": "lp-pdf-42-detail",
    "title": "Misa en tiempo de pandemia",
    "category": "Ritos del A\xF1o",
    "url": "https://liturgiapapal.org/attachments/article/995/EN%20TIEMPO%20DE%20PANDEMIA%201.pdf",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Misa en tiempo de pandemia",
        "url": "https://liturgiapapal.org/attachments/article/995/EN%20TIEMPO%20DE%20PANDEMIA%201.pdf"
      }
    ],
    "sections": []
  },
  "https://liturgiapapal.org/index.php/manual-de-liturgia/ritos-durante-el-a%C3%B1o/997-guia-de-las-celebraciones-de-semana-santa-en-tiempo-del-coronavirus.html": {
    "id": "lp-pdf-43-detail",
    "title": "Gu\xEDa de Semana Santa en tiempos de pandemia",
    "category": "Ritos del A\xF1o",
    "url": "https://liturgiapapal.org/index.php/manual-de-liturgia/ritos-durante-el-a%C3%B1o/997-guia-de-las-celebraciones-de-semana-santa-en-tiempo-del-coronavirus.html",
    "sourceName": "Liturgia Papal (liturgiapapal.org)",
    "pdfAttachments": [
      {
        "title": "Gu\xEDa de Semana Santa en tiempos de pandemia (PDF original)",
        "url": "https://liturgiapapal.org/attachments/article/995/OratioUniversalis2020.pdf"
      }
    ],
    "sections": []
  }
};
function normalizeRitualLookupUrl(rawUrl) {
  try {
    return decodeURIComponent(rawUrl).trim().toLowerCase();
  } catch {
    return rawUrl.trim().toLowerCase();
  }
}
function findSeedRitualDetail(rawUrl, fallbackMeta) {
  if (LITURGIA_PAPAL_RITUAL_DETAILS_BY_URL[rawUrl]) {
    return LITURGIA_PAPAL_RITUAL_DETAILS_BY_URL[rawUrl];
  }
  const normalizedTarget = normalizeRitualLookupUrl(rawUrl);
  for (const [key, detail] of Object.entries(LITURGIA_PAPAL_RITUAL_DETAILS_BY_URL)) {
    if (normalizeRitualLookupUrl(key) === normalizedTarget) {
      return detail;
    }
  }
  if (fallbackMeta?.pdfAttachments?.length) {
    return {
      id: "ritual-pdf-preview",
      title: fallbackMeta.title || "Ritual de Liturgia Papal",
      category: fallbackMeta.category || "Sacramentos",
      url: rawUrl,
      sourceName: "Liturgia Papal (liturgiapapal.org)",
      pdfAttachments: fallbackMeta.pdfAttachments,
      sections: []
    };
  }
  return null;
}
var DEFAULT_RITUAL_DETAIL = LITURGIA_PAPAL_RITUAL_DETAILS_BY_URL[LITURGIA_PAPAL_RITUALS_SEED[0].url];

// src/lib/liturgyHoursParser.ts
var GITHUB_MONTHS = [
  "ene",
  "feb",
  "mar",
  "abr",
  "may",
  "jun",
  "jul",
  "ago",
  "sep",
  "oct",
  "nov",
  "dic"
];
var HOUR_TO_GITHUB_FILE = {
  oficio: "oficio.htm",
  laudes: "laudes.htm",
  intermedia: "sexta.htm",
  visperas: "visperas.htm",
  completas: "completas.htm"
};
var HOUR_LABELS = {
  oficio: "Oficio de Lectura",
  laudes: "Laudes",
  intermedia: "Hora Intermedia (Sexta)",
  visperas: "V\xEDsperas",
  completas: "Completas"
};
function buildGitHubLiturgyHourUrl(dateStr, hour, subHour = "sexta") {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(dateStr.trim());
  if (!match) {
    return "https://liturgiadelashoras.github.io/";
  }
  const yyyy = match[1];
  const monthIdx = Math.max(0, Math.min(11, Number(match[2]) - 1));
  const dd = match[3];
  const monthSlug = GITHUB_MONTHS[monthIdx];
  const fileName = hour === "intermedia" ? `${subHour}.htm` : HOUR_TO_GITHUB_FILE[hour] ?? "laudes.htm";
  return `https://liturgiadelashoras.github.io/sync/${yyyy}/${monthSlug}/${dd}/${fileName}`;
}
function decodeResponseBuffer(buffer, contentType) {
  const bytes = new Uint8Array(buffer);
  const ctLower = (contentType || "").toLowerCase();
  if (ctLower.includes("iso-8859-1") || ctLower.includes("latin1") || ctLower.includes("windows-1252")) {
    return new TextDecoder("iso-8859-1").decode(bytes);
  }
  const probe = new TextDecoder("utf-8", { fatal: false }).decode(bytes.slice(0, 1200));
  if (/charset\s*=\s*["']?(?:iso-8859-1|latin-?1|windows-1252)/i.test(probe)) {
    return new TextDecoder("iso-8859-1").decode(bytes);
  }
  return new TextDecoder("utf-8", { fatal: false }).decode(bytes);
}
var HEADING_PATTERNS = [
  /^INVOCACI[ÓO]N INICIAL/i,
  /^INVITATORIO/i,
  /^Salmo\s+\d+/i,
  /^C[áa]ntico(?:\s+de|\s*:|\s+[A-ZÁÉÍÓÚ])/i,
  /^Himno(?:\s*:|\s*$)/i,
  /^PRIMERA LECTURA/i,
  /^SEGUNDA LECTURA/i,
  /^LECTURA BREVE/i,
  /^RESPONS(?:ORIO|ORIO BREVE)/i,
  /^TE DEUM/i,
  /^PRECES/i,
  /^ORACI[ÓO]N(?:\s+CONCLUSIVA)?$/i,
  /^CONCLUSI[ÓO]N$/i,
  /^EXAMEN DE CONCIENCIA/i,
  /^ANT[ÍI]FONA FINAL/i,
  /^SALVE(?:\s+REGINA)?$/i,
  /^BENDICI[ÓO]N/i,
  /^SALMODIA/i,
  /^LECTURAS?$/i
];
function isMajorHeadingText(text) {
  const clean = text.replace(/^[†✝\s]+/, "").trim();
  if (clean.length < 3 || clean.length > 120) return false;
  if (HEADING_PATTERNS.some((re) => re.test(clean))) return true;
  const letters = clean.replace(/[^A-Za-zÁÉÍÓÚÑáéíóúñ]/g, "");
  return letters.length >= 6 && letters === letters.toUpperCase() && !/^[VR]\./.test(clean);
}
function splitHtmlByBreaks(rawHtml) {
  const normalized = rawHtml.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<!--[\s\S]*?-->/g, "").replace(
    /<\/?(?:strong|b|i|em|center|div|p|table|tr|td|span|u)\b[^>]*>/gi,
    (tag) => /<\/?(?:div|p|tr)\b/i.test(tag) ? "<BR>" : ""
  );
  const tokenRegex = /(<\/?font\b[^>]*>|<br\s*\/?>)/gi;
  const colorStack = [false];
  const lines = [[]];
  let lastIndex = 0;
  let match;
  const pushText = (chunk) => {
    const decoded = decodeHtmlEntities(chunk.replace(/<[^>]+>/g, "")).replace(/\u00a0/g, " ").replace(/&nbsp\b;?/gi, " ").replace(/\s+/g, " ");
    if (!decoded) return;
    const currentLine = lines[lines.length - 1];
    const isRed = colorStack[colorStack.length - 1] ?? false;
    const prev = currentLine[currentLine.length - 1];
    if (prev && prev.isRed === isRed) {
      prev.text += decoded;
    } else {
      currentLine.push({ isRed, text: decoded });
    }
  };
  while ((match = tokenRegex.exec(normalized)) !== null) {
    if (match.index > lastIndex) {
      pushText(normalized.slice(lastIndex, match.index));
    }
    const token = match[0];
    if (/^<br/i.test(token)) {
      lines.push([]);
    } else if (/^<font\b/i.test(token)) {
      const colorMatch = /color\s*=\s*["']?([^"'\s>]+)/i.exec(token);
      const val = (colorMatch?.[1] || "").toLowerCase();
      const isRed = val === "#ff0000" || val === "#f00" || val === "red" || val === "#cc0000" || val === "#9e1c20" || val === "#b22222" || val === "#c00000";
      colorStack.push(isRed);
    } else if (/^<\/font/i.test(token)) {
      if (colorStack.length > 1) colorStack.pop();
    }
    lastIndex = tokenRegex.lastIndex;
  }
  if (lastIndex < normalized.length) {
    pushText(normalized.slice(lastIndex));
  }
  return lines;
}
function parseGitHubLiturgyHtml(html, date, hour, sourceUrl) {
  const bodyStartMatch = /<div[^>]*id\s*=\s*["']cuerpo["'][^>]*>/i.exec(html);
  const bodySlice = bodyStartMatch ? html.slice(bodyStartMatch.index + bodyStartMatch[0].length) : html;
  const bodyEnd = bodySlice.search(/<\/body>/i);
  const trimmedHtml = bodyEnd >= 0 ? bodySlice.slice(0, bodyEnd) : bodySlice;
  const rawLines = splitHtmlByBreaks(trimmedHtml);
  const sections = [];
  let dayTitle;
  const currentSection = () => sections.length > 0 ? sections[sections.length - 1] : null;
  const ensureSection = (rubricHeading) => {
    if (rubricHeading) {
      const next2 = { rubricHeading, lines: [] };
      sections.push(next2);
      return next2;
    }
    const existing = currentSection();
    if (existing) return existing;
    const next = { lines: [] };
    sections.push(next);
    return next;
  };
  for (const segments of rawLines) {
    const joined = cleanInlineText(segments.map((s) => s.text).join(""));
    if (!joined) {
      const active = currentSection();
      if (active && active.lines.length > 0 && active.lines[active.lines.length - 1].text !== "") {
        active.lines.push({ text: "" });
      }
      continue;
    }
    if (/^(?:tama[ñn]o:|Liturgia de las horas$)/i.test(joined)) continue;
    const allRed = segments.filter((s) => s.text.trim().length > 0).every((s) => s.isRed);
    const firstNonEmpty = segments.find((s) => s.text.trim().length > 0);
    const prefixMatch = /^(V\.\/?|R\.\/?|Ant\.?\s*\d*\.?|Pres\.?|Lector\.?|Lectura\.?)\s+(.+)$/i.exec(joined);
    if (firstNonEmpty && firstNonEmpty.isRed && segments.length >= 2 && prefixMatch && firstNonEmpty.text.trim().length <= 12) {
      const sec2 = ensureSection();
      const line = {
        rubricPrefix: prefixMatch[1].trim(),
        text: prefixMatch[2].trim()
      };
      sec2.lines.push(line);
      continue;
    }
    if (!dayTitle && !allRed && sections.length === 0) {
      dayTitle = joined;
      continue;
    }
    if (allRed && isMajorHeadingText(joined)) {
      if (!dayTitle && sections.length === 0 && /^(?:LAUDES|V[ÍI]SPERAS|OFICIO|COMPLETAS|TERCIA|SEXTA|NONA)\b/i.test(joined)) {
        dayTitle = joined;
        continue;
      }
      ensureSection(joined);
      continue;
    }
    const sec = ensureSection();
    sec.lines.push({
      text: joined,
      ...allRed ? { isRubric: true } : {}
    });
  }
  const cleanedSections = sections.map((sec) => {
    const lines = [...sec.lines];
    while (lines.length > 0 && lines[0].text === "") lines.shift();
    while (lines.length > 0 && lines[lines.length - 1].text === "") lines.pop();
    return { ...sec, lines };
  }).filter((sec) => sec.rubricHeading || sec.lines.length > 0);
  if (cleanedSections.length === 0) return null;
  const rawLabel = hour === "intermedia" ? `Hora Intermedia (${sourceUrl.includes("/tercia.htm") ? "Tercia" : sourceUrl.includes("/nona.htm") ? "Nona" : "Sexta"})` : HOUR_LABELS[hour];
  return {
    sourceId: "github",
    sourceName: "Liturgia de las Horas (GitHub)",
    sourceUrl,
    date,
    hour,
    hourLabel: rawLabel,
    dayTitle,
    sourceSyncNote: `Texto \xEDntegro de liturgiadelashoras.github.io (${rawLabel}).`,
    sections: cleanedSections
  };
}
var BLOGSPOT_HOUR_MARKERS = {
  oficio: /OFICIO\s+DE\s+LECTURA/i,
  laudes: /(?:^|\n)\s*LAUDES\b/i,
  intermedia: /HORA\s+INTERMEDIA|SEXTA\b|TERCIA\b/i,
  visperas: /V[ÍI]SPERAS\b/i,
  completas: /COMPLETAS\b/i
};
var ALL_HOUR_MARKERS = [
  { hour: "oficio", regex: /OFICIO\s+DE\s+LECTURA/i },
  { hour: "laudes", regex: /(?:^|\n)\s*LAUDES\b/i },
  { hour: "intermedia", regex: /HORA\s+INTERMEDIA|TERCIA\b|SEXTA\b|NONA\b/i },
  { hour: "visperas", regex: /V[ÍI]SPERAS\b/i },
  { hour: "completas", regex: /COMPLETAS\b/i }
];
function parseOracionHorasPostHtml(html, date, hour, sourceUrl, postTitle) {
  const startMatchBody = /<div[^>]*class=["'][^"']*post-body[^"']*["'][^>]*>/i.exec(html);
  let rawBody = html;
  if (startMatchBody) {
    const startPos = startMatchBody.index + startMatchBody[0].length;
    const tail = html.slice(startPos);
    const endRel = tail.search(/<div[^>]*class=["'][^"']*(?:post-footer|post-share-buttons|comments)[^"']*["']|<\/article>/i);
    rawBody = endRel > 0 ? tail.slice(0, endRel) : tail;
  }
  const plainText = decodeHtmlEntities(
    rawBody.replace(/<script[\s\S]*?<\/script>/gi, "").replace(/<style[\s\S]*?<\/style>/gi, "").replace(/<br\s*\/?>/gi, "\n").replace(/<\/(?:p|div|li|tr|h[1-6])>/gi, "\n").replace(/<[^>]+>/g, "")
  ).replace(/\u00a0/g, " ").replace(/[ \t]+/g, " ").replace(/\n{3,}/g, "\n\n").trim();
  if (plainText.length < 180) return null;
  const targetRegex = BLOGSPOT_HOUR_MARKERS[hour];
  const startMatch = targetRegex.exec(plainText);
  let hourSlice = plainText;
  if (startMatch) {
    const startIdx = startMatch.index;
    let endIdx = plainText.length;
    for (const marker of ALL_HOUR_MARKERS) {
      if (marker.hour === hour) continue;
      const re = new RegExp(marker.regex.source, "gi");
      re.lastIndex = startIdx + Math.max(80, startMatch[0].length);
      const next = re.exec(plainText);
      if (next && next.index > startIdx + 200 && next.index < endIdx) {
        endIdx = next.index;
      }
    }
    hourSlice = plainText.slice(startIdx, endIdx).trim();
  }
  const rawLines = hourSlice.split("\n").map((l) => l.trim());
  const sections = [];
  let currentSection = { lines: [] };
  sections.push(currentSection);
  for (const rawLine of rawLines) {
    if (!rawLine) {
      if (currentSection.lines.length > 0 && currentSection.lines[currentSection.lines.length - 1].text !== "") {
        currentSection.lines.push({ text: "" });
      }
      continue;
    }
    if (isMajorHeadingText(rawLine)) {
      currentSection = { rubricHeading: rawLine, lines: [] };
      sections.push(currentSection);
      continue;
    }
    const prefixMatch = /^(V\.\/?|R\.\/?|Ant\.?\s*\d*\.?|Pres\.?|Lector\.?)\s+(.+)$/i.exec(rawLine);
    if (prefixMatch) {
      currentSection.lines.push({
        rubricPrefix: prefixMatch[1].trim(),
        text: prefixMatch[2].trim()
      });
    } else {
      currentSection.lines.push({ text: rawLine });
    }
  }
  const cleanedSections = sections.map((sec) => {
    const lines = [...sec.lines];
    while (lines.length > 0 && lines[0].text === "") lines.shift();
    while (lines.length > 0 && lines[lines.length - 1].text === "") lines.pop();
    return { ...sec, lines };
  }).filter((sec) => sec.rubricHeading || sec.lines.length > 0);
  if (cleanedSections.length === 0) return null;
  return {
    sourceId: "oracion_horas",
    sourceName: "Oraci\xF3n de las Horas",
    sourceUrl,
    date,
    hour,
    hourLabel: HOUR_LABELS[hour],
    dayTitle: postTitle,
    sourceSyncNote: `Texto \xEDntegro sincronizado desde oraciondelashoras.blogspot.com (${postTitle || HOUR_LABELS[hour]}).`,
    sections: cleanedSections
  };
}

// server/apiApp.ts
function getAiClient() {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    return null;
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } }
  });
}
function extractUrlCitations(interaction) {
  const seen = /* @__PURE__ */ new Set();
  const citations = [];
  for (const step of interaction.steps ?? []) {
    if (step.type === "model_output") {
      for (const block of step.content ?? []) {
        if (block.type === "text") {
          for (const ann of block.annotations ?? []) {
            if (ann.type === "url_citation" && ann.url && !seen.has(ann.url)) {
              const safeUrl = sanitizeHttpUrl(ann.url, "");
              if (safeUrl && !seen.has(safeUrl)) {
                seen.add(ann.url);
                seen.add(safeUrl);
                citations.push({ url: safeUrl, title: ann.title });
              }
            }
          }
        }
      }
    }
  }
  return citations;
}
function safeParseJson(rawText) {
  if (!rawText) return null;
  const trimmed = rawText.trim();
  const fenced = /```(?:json)?\s*([\s\S]*?)```/i.exec(trimmed);
  const candidate = fenced ? fenced[1].trim() : trimmed;
  try {
    return JSON.parse(candidate);
  } catch {
    return null;
  }
}
function sanitizeHttpUrl(url, fallback) {
  if (!url || typeof url !== "string") return fallback;
  try {
    const parsed = new URL(url);
    if (parsed.protocol === "https:" || parsed.protocol === "http:") {
      return parsed.toString();
    }
  } catch {
    return fallback;
  }
  return fallback;
}
function stripHtmlTags(raw) {
  if (!raw || typeof raw !== "string") return "";
  return raw.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim();
}
var MAX_HTML_BYTES = 25e5;
var MAX_IMAGE_BYTES = 10 * 1024 * 1024;
var MAX_SINGLE_PDF_BYTES = 25 * 1024 * 1024;
var MAX_BUNDLE_PDF_BYTES = 35 * 1024 * 1024;
var MAX_RITUAL_DETAIL_CACHE = 80;
function safeString(val, maxLen) {
  if (typeof val !== "string") return "";
  return val.trim().slice(0, maxLen);
}
function parseValidIsoDate(val) {
  if (typeof val !== "string") return null;
  const trimmed = val.trim();
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(trimmed);
  if (!match) return null;
  const yyyy = Number(match[1]);
  const mm = Number(match[2]);
  const dd = Number(match[3]);
  if (yyyy < 1970 || yyyy > 2100 || mm < 1 || mm > 12 || dd < 1 || dd > 31) return null;
  const check = new Date(Date.UTC(yyyy, mm - 1, dd));
  if (check.getUTCFullYear() !== yyyy || check.getUTCMonth() + 1 !== mm || check.getUTCDate() !== dd) {
    return null;
  }
  return {
    iso: trimmed,
    yyyy,
    mm,
    dd,
    yyyyStr: match[1],
    mmStr: match[2],
    ddStr: match[3]
  };
}
function isBlockedHostname(hostname) {
  const lower = hostname.toLowerCase().replace(/^\[|\]$/g, "");
  if (!lower || lower === "localhost" || lower.endsWith(".local") || lower.endsWith(".internal") || lower.endsWith(".localhost")) {
    return true;
  }
  if (lower === "::1" || lower === "::" || lower.startsWith("fc") || lower.startsWith("fd") || lower.startsWith("fe80:") || lower.startsWith("::ffff:")) {
    return true;
  }
  const ipv4 = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(lower);
  if (ipv4) {
    const a = Number(ipv4[1]);
    const b = Number(ipv4[2]);
    if (a === 0 || a === 10 || a === 127) return true;
    if (a === 169 && b === 254) return true;
    if (a === 172 && b >= 16 && b <= 31) return true;
    if (a === 192 && b === 168) return true;
    if (a === 100 && b >= 64 && b <= 127) return true;
    if (a >= 224) return true;
  }
  return false;
}
function toSafePublicUrl(raw) {
  try {
    const parsed = new URL(raw);
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:") return null;
    if (parsed.username || parsed.password) return null;
    if (isBlockedHostname(parsed.hostname)) return null;
    return parsed.toString();
  } catch {
    return null;
  }
}
async function withTimeout(promise, timeoutMs) {
  let timer;
  try {
    return await Promise.race([
      promise,
      new Promise((resolve) => {
        timer = setTimeout(() => resolve(null), timeoutMs);
      })
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}
function sanitizePdfFilename(raw, fallback) {
  return (raw || fallback).normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\.pdf$/i, "").replace(/[^a-zA-Z0-9._-]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 80) || fallback;
}
async function readLimitedBuffer(resp, maxBytes) {
  const lenHeader = Number(resp.headers.get("content-length") || "0");
  if (Number.isFinite(lenHeader) && lenHeader > maxBytes) {
    return null;
  }
  const ab = await resp.arrayBuffer();
  if (ab.byteLength > maxBytes) {
    return null;
  }
  return Buffer.from(ab);
}
function boundedCacheSet(map, key, value, maxEntries) {
  if (map.has(key)) {
    map.delete(key);
  } else if (map.size >= maxEntries) {
    const oldestKey = map.keys().next().value;
    if (oldestKey !== void 0) {
      map.delete(oldestKey);
    }
  }
  map.set(key, value);
}
var MAX_RATE_LIMIT_BUCKETS = 500;
function createRateLimiter(maxRequests, windowMs) {
  const buckets = /* @__PURE__ */ new Map();
  return (req, res, next) => {
    const now = Date.now();
    const rawIp = req.ip || req.socket?.remoteAddress || "unknown";
    const key = rawIp.slice(0, 64);
    const existing = buckets.get(key);
    if (!existing || existing.resetAt <= now) {
      boundedCacheSet(buckets, key, { count: 1, resetAt: now + windowMs }, MAX_RATE_LIMIT_BUCKETS);
      next();
      return;
    }
    if (existing.count >= maxRequests) {
      const retryAfterSec = Math.max(1, Math.ceil((existing.resetAt - now) / 1e3));
      res.setHeader("Retry-After", String(retryAfterSec));
      res.status(429).json({
        error: "Demasiadas solicitudes seguidas. Intenta de nuevo en unos segundos."
      });
      return;
    }
    existing.count += 1;
    next();
  };
}
function getSafeRequestId(req) {
  const incoming = req.header("x-request-id");
  if (incoming && /^[a-zA-Z0-9_-]{8,64}$/.test(incoming)) {
    return incoming;
  }
  return randomUUID();
}
var ALLOWED_PROXY_IMAGE_MIMES = /* @__PURE__ */ new Set([
  "image/jpeg",
  "image/jpg",
  "image/png",
  "image/webp",
  "image/gif",
  "image/avif"
]);
async function fetchSafeLiturgiaPapalPdfBuffer(safePdfUrl, maxBytes, timeoutMs) {
  const headers = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    Accept: "application/pdf,*/*;q=0.8"
  };
  for (let attempt = 0; attempt < 2; attempt++) {
    let targetUrl = safePdfUrl;
    let upstream = null;
    let networkFailed = false;
    for (let hop = 0; hop <= 2; hop++) {
      try {
        upstream = await fetch(targetUrl, {
          headers,
          redirect: "manual",
          signal: AbortSignal.timeout(timeoutMs)
        });
      } catch {
        networkFailed = true;
        break;
      }
      if (upstream.status >= 300 && upstream.status < 400) {
        if (hop === 2) return { ok: false, reason: "redirect" };
        const loc = upstream.headers.get("location");
        if (!loc) return { ok: false, reason: "redirect" };
        let resolved;
        try {
          resolved = new URL(loc, targetUrl).toString();
        } catch {
          return { ok: false, reason: "redirect" };
        }
        const nextSafe = isSafeLiturgiaPapalPdfUrl(resolved);
        if (!nextSafe) return { ok: false, reason: "redirect" };
        targetUrl = nextSafe;
        continue;
      }
      break;
    }
    if (networkFailed || upstream && upstream.status >= 500) {
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 250));
        continue;
      }
      return { ok: false, reason: "upstream" };
    }
    if (!upstream || !upstream.ok) {
      return { ok: false, reason: "upstream" };
    }
    const buffer = await readLimitedBuffer(upstream, maxBytes);
    if (!buffer) {
      return { ok: false, reason: "too_large" };
    }
    const hasPdfMagic = buffer.length >= 5 && buffer.subarray(0, 5).toString("ascii") === "%PDF-";
    if (!hasPdfMagic) {
      return { ok: false, reason: "invalid" };
    }
    return { ok: true, buffer };
  }
  return { ok: false, reason: "upstream" };
}
function buildSacredSearchThemes(date, season, celebrationTitle, weekdayName) {
  const lowerTitle = celebrationTitle.toLowerCase();
  const mmdd = date.slice(5, 10);
  if (mmdd === "12-12" || mmdd === "12-09" || lowerTitle.includes("guadalupe")) {
    return ["Virgin of Guadalupe", "Virgin Mary Immaculate", "Madonna and Child"];
  }
  if (lowerTitle.includes("jos\xE9") || mmdd === "03-19") {
    return ["Saint Joseph", "Holy Family", "Rest on the Flight into Egypt"];
  }
  if (lowerTitle.includes("anunciaci\xF3n") || lowerTitle.includes("inmaculada")) {
    return ["Annunciation Virgin Mary", "Immaculate Conception", "Visitation"];
  }
  if (mmdd === "12-25" || mmdd === "01-06" || season === "Navidad") {
    return ["Nativity Adoration Shepherds", "Adoration of the Magi", "Madonna and Child"];
  }
  if (season === "Semana Santa" || season === "Cuaresma" || lowerTitle.includes("m\xE1rtir")) {
    return ["Crucifixion", "Agony in the Garden", "Lamentation", "Ecce Homo", "Deposition"];
  }
  if (season === "Pascua") {
    return ["Resurrection Christ", "Supper at Emmaus", "Ascension Christ", "Pentecost"];
  }
  if (season === "Adviento") {
    return ["Annunciation", "Virgin and Child", "Visitation", "John the Baptist", "Prophet Isaiah"];
  }
  const ordinaryByDay = {
    Domingo: ["Resurrection Christ", "Transfiguration", "Last Supper", "Christ Pantocrator"],
    Lunes: ["Saint Francis", "Saint Jerome", "Saint Augustine", "Saint Dominic"],
    Martes: ["Annunciation", "Good Shepherd", "Baptism of Christ"],
    Mi\u00E9rcoles: ["Holy Family", "Saint Joseph", "Flight into Egypt"],
    Jueves: ["Last Supper", "Supper at Emmaus", "Adoration Eucharist"],
    Viernes: ["Crucifixion", "Agony in the Garden", "Pieta"],
    S\u00E1bado: ["Madonna and Child", "Coronation of the Virgin", "Assumption of Mary"]
  };
  return ordinaryByDay[weekdayName] ?? [
    "Madonna and Child",
    "Saint",
    "Annunciation",
    "Crucifixion",
    "Last Supper"
  ];
}
async function fetchArticCandidates(query, page) {
  try {
    const url = `https://api.artic.edu/api/v1/artworks/search?q=${encodeURIComponent(
      query
    )}&query[term][is_public_domain]=true&fields=id,title,artist_display,date_display,medium_display,artwork_type_title,image_id&page=${page}&limit=20`;
    const res = await fetch(url, { signal: AbortSignal.timeout(4500) });
    if (!res.ok) return [];
    const json = await res.json();
    return (json.data ?? []).filter(
      (item) => Boolean(item.image_id) && /paint|tempera|oil|fresco|altar/i.test(
        `${item.artwork_type_title || ""} ${item.medium_display || ""}`
      )
    ).map((item) => {
      const remoteIiif = `https://www.artic.edu/iiif/2/${item.image_id}/full/843,/0/default.jpg`;
      return {
        id: `artic-${item.id}`,
        imageUrl: `/api/artwork/image?url=${encodeURIComponent(remoteIiif)}`,
        title: item.title || "Obra de arte sacro",
        artist: item.artist_display || "Maestro europeo / escuela hist\xF3rica",
        museum: "Art Institute of Chicago",
        year: item.date_display || "Colecci\xF3n hist\xF3rica",
        medium: item.medium_display || "Pintura sacra",
        description: `${item.title || "Obra"} (${item.date_display || "colecci\xF3n hist\xF3rica"}) conservada en el Art Institute of Chicago.`,
        sourceUrl: `https://www.artic.edu/artworks/${item.id}`
      };
    });
  } catch {
    return [];
  }
}
async function fetchVamCandidates(query, page) {
  try {
    const url = `https://api.vam.ac.uk/v2/objects/search?q=${encodeURIComponent(
      query
    )}&images_exist=1&kw_object_type=Painting&page=${page}&page_size=15`;
    const res = await fetch(url, { signal: AbortSignal.timeout(4500) });
    if (!res.ok) return [];
    const json = await res.json();
    return (json.records ?? []).filter((item) => {
      if (!(item._images?._iiif_image_base_url || item._images?._primary_thumbnail)) return false;
      const metaText = `${item._primaryTitle || ""} ${item._primaryMaker?.name || ""} ${item._primaryPlace || ""} ${item.objectType || ""}`;
      if (/India|Iran|Persia|Mughal|Deccan|Rajput|Islamic|Hindu|Buddha|China|Japan|Ramayana|Krishna|Shiva|Shah|Sultan|Akbar|Portrait of a Man|Landscape|Still Life/i.test(
        metaText
      )) {
        return false;
      }
      return /Virgin|Madonna|Christ|Jesus|Saint|Annunciation|Nativity|Crucifixion|Resurrection|Apostle|Baptist|Mary|Holy Family|Angels|Ecce Homo|Pieta|Supper|Gospel|Biblical/i.test(
        metaText
      );
    }).map((item, idx) => {
      const base = item._images?._iiif_image_base_url;
      const imageUrl = base ? `${base.replace(/\/$/, "")}/full/!900,1200/0/default.jpg` : item._images._primary_thumbnail;
      const title = item._primaryTitle || "Obra de arte eclesial";
      return {
        id: `vam-${item.systemNumber || idx}`,
        imageUrl,
        title,
        artist: item._primaryMaker?.name || "Maestro europeo",
        museum: "Victoria and Albert Museum, Londres",
        year: item._primaryDate || "Colecci\xF3n hist\xF3rica",
        medium: item.objectType || "Pintura hist\xF3rica",
        description: `${title} (${item._primaryDate || "colecci\xF3n permanente"}), conservada en el Victoria and Albert Museum de Londres.`,
        sourceUrl: item.systemNumber ? `https://collections.vam.ac.uk/item/${item.systemNumber}` : "https://collections.vam.ac.uk/"
      };
    });
  } catch {
    return [];
  }
}
async function fetchClevelandCandidates(query, skip) {
  try {
    const url = `https://openaccess-api.clevelandart.org/api/artworks/?q=${encodeURIComponent(
      query
    )}&has_image=1&cc0=1&type=Painting&limit=20&skip=${skip}`;
    const res = await fetch(url, { signal: AbortSignal.timeout(4500) });
    if (!res.ok) return [];
    const json = await res.json();
    return (json.data ?? []).filter((item) => Boolean(item.images?.web?.url)).map((item) => ({
      id: `cma-${item.id}`,
      imageUrl: item.images.web.url,
      title: item.title || "Obra de arte sacro",
      artist: item.creators?.[0]?.description || "Escuela cl\xE1sica",
      museum: "Cleveland Museum of Art",
      year: item.creation_date || "Colecci\xF3n permanente",
      medium: item.technique || "Pintura sobre tabla o lienzo",
      description: item.tombstone || `${item.title || "Obra"} en Cleveland Museum of Art.`,
      sourceUrl: sanitizeHttpUrl(item.url, "https://www.clevelandart.org/art/collection/search")
    }));
  } catch {
    return [];
  }
}
async function fetchWikimediaSacredCandidates(query) {
  try {
    const searchQuery = `filetype:bitmap "${query}" (oil OR tempera OR fresco OR altarpiece OR painting) -garden -exterior -building -aerial -panorama`;
    const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
      searchQuery
    )}&gsrlimit=15&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=900&format=json`;
    const res = await fetch(url, {
      headers: { "User-Agent": "SeminaristaAlDia/1.0 (https://vaticannews.va)" },
      signal: AbortSignal.timeout(4500)
    });
    if (!res.ok) return [];
    const json = await res.json();
    const pages = Object.values(json.query?.pages ?? {});
    return pages.filter((p) => {
      const info = p.imageinfo?.[0];
      const title = p.title || "";
      const meta = info?.extmetadata ?? {};
      const combinedMeta = `${title} ${stripHtmlTags(meta.Medium?.value)} ${stripHtmlTags(meta.ImageDescription?.value)} ${stripHtmlTags(meta.Categories?.value)}`;
      if (!(info?.thumburl || info?.url)) return false;
      if (/garden|aerial|panorama|exterior|facade|wing|square|courtyard|street|map|flag|logo|plaque|entrance/i.test(
        title
      )) {
        return false;
      }
      return /paint|oil|tempera|fresco|canvas|panel|altarpiece|óleo|retablo|cuadro|pintura/i.test(
        combinedMeta
      );
    }).map((p) => {
      const info = p.imageinfo[0];
      const meta = info.extmetadata ?? {};
      const cleanTitle = (p.title || "").replace(/^File:/i, "").replace(/\.[a-z0-9]+$/i, "").replace(/_/g, " ");
      return {
        id: `wiki-${p.pageid}`,
        imageUrl: info.thumburl || info.url,
        title: cleanTitle || "Obra de arte eclesial",
        artist: stripHtmlTags(meta.Artist?.value) || "Autor sacro cl\xE1sico",
        museum: stripHtmlTags(meta.Credit?.value) || "Wikimedia Commons / Acervo Eclesial",
        year: stripHtmlTags(meta.DateTimeOriginal?.value) || "Colecci\xF3n hist\xF3rica",
        medium: stripHtmlTags(meta.Medium?.value) || "Pintura sacra cl\xE1sica",
        description: stripHtmlTags(meta.ImageDescription?.value) || `${cleanTitle} en acervo hist\xF3rico museogr\xE1fico.`,
        sourceUrl: sanitizeHttpUrl(
          info.descriptionurl,
          "https://commons.wikimedia.org/wiki/Category:Christian_paintings"
        )
      };
    });
  } catch {
    return [];
  }
}
async function fetchSdcasonCandidates(query) {
  try {
    const res = await fetch("https://sdcason.com/rss/", {
      headers: { "User-Agent": "VerbumDaily/1.0" },
      signal: AbortSignal.timeout(4500)
    });
    if (!res.ok) return [];
    const xml = await res.text();
    const items = parseRssFeed(xml, 35);
    const terms = query.toLowerCase().split(/\s+/).filter((t) => t.length > 3);
    const mapped = items.filter((item) => Boolean(item.imageUrl)).map((item, idx) => ({
      id: `sdcason-${idx}`,
      imageUrl: item.imageUrl,
      title: item.title,
      artist: "Galer\xEDa de Arte Sacro Cat\xF3lico (S.D. Cason)",
      museum: "Catholic Sacred Art Archive (sdcason.com)",
      year: "Tradici\xF3n cristiana cl\xE1sica",
      medium: "Pintura eclesial curada",
      description: item.summary || `${item.title} en la colecci\xF3n sacra de sdcason.com.`,
      sourceUrl: item.link
    }));
    if (terms.length === 0) return mapped;
    const matching = mapped.filter(
      (m) => terms.some((t) => `${m.title} ${m.description}`.toLowerCase().includes(t))
    );
    return matching.length > 0 ? [...matching, ...mapped.slice(0, 5)] : mapped;
  } catch {
    return [];
  }
}
async function fetchCatholicLibraryCandidates(seed) {
  try {
    const rootRes = await fetch(
      "https://catholiclibrary.org/art/nano_photos_provider2/nano_photos_provider2.php?albumID=0",
      {
        headers: { "User-Agent": "VerbumDaily/1.0" },
        signal: AbortSignal.timeout(4500)
      }
    );
    if (!rootRes.ok) return [];
    const rootJson = await rootRes.json();
    const albums = (rootJson.album_content ?? []).filter((a) => a.id && a.kind === "album");
    if (albums.length === 0) return [];
    const firstAlbum = albums[seed % albums.length];
    const secondAlbum = albums[(seed + 3) % albums.length];
    const selectedAlbums = firstAlbum.id === secondAlbum.id ? [firstAlbum] : [firstAlbum, secondAlbum];
    const albumResults = await Promise.all(
      selectedAlbums.map(async (album) => {
        try {
          const albRes = await fetch(
            `https://catholiclibrary.org/art/nano_photos_provider2/nano_photos_provider2.php?albumID=${encodeURIComponent(
              album.id
            )}`,
            {
              headers: { "User-Agent": "VerbumDaily/1.0" },
              signal: AbortSignal.timeout(4500)
            }
          );
          if (!albRes.ok) return [];
          const albJson = await albRes.json();
          const cleanAlbumName = decodeHtmlEntities(album.title || album.id || "Colecci\xF3n Sacra").replace(
            /_/g,
            " "
          );
          return (albJson.album_content ?? []).filter((item) => item.kind === "image" && item.src).slice(0, 12).map((item, idx) => {
            const decodedSrc = decodeURIComponent(item.src).replace(/^thumbnails\//i, "").replace(/^\//, "");
            const fullUrl = `https://catholiclibrary.org/art/4k/${decodedSrc.split("/").map((seg) => encodeURIComponent(seg)).join("/")}`;
            const rawTitle = decodeHtmlEntities(item.title || "Obra eclesial");
            const artistPart = /ⵞ([^ⴲ]+)ⴲ/.exec(rawTitle)?.[1]?.replace(/_/g, " ").trim();
            const cleanTitle = rawTitle.replace(/ⵞ[^ⴲ]*ⴲ/g, "").trim() || cleanAlbumName;
            return {
              id: `cathlib-${album.id}-${idx}`,
              imageUrl: fullUrl,
              title: cleanTitle,
              artist: artistPart || "Maestro sacro cl\xE1sico",
              museum: `Catholic Library Sacred Art \xB7 ${cleanAlbumName}`,
              year: "Acervo hist\xF3rico cristiano",
              medium: "Pintura sacra de dominio p\xFAblico",
              description: `${cleanTitle} perteneciente al cat\xE1logo iconogr\xE1fico "${cleanAlbumName}" en Catholic Library.`,
              sourceUrl: "https://catholiclibrary.org/art/"
            };
          });
        } catch {
          return [];
        }
      })
    );
    return albumResults.flat();
  } catch {
    return [];
  }
}
async function fetchSaintWikimediaPortrait(saintName) {
  try {
    const cleanName = saintName.replace(/^(San|Santa|Santos|Beato|Beata|Beatos|Nuestra Señora de)\s+/i, "").replace(/\(.*\)/g, "").trim();
    if (!cleanName || cleanName.length < 3) return null;
    const searchQuery = `filetype:bitmap "${cleanName}" (saint OR santa OR santo OR painting OR icon OR fresco OR portrait) -map -plaque -aerial -facade -exterior -flag`;
    const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(
      searchQuery
    )}&gsrlimit=8&prop=imageinfo&iiprop=url|extmetadata&iiurlwidth=800&format=json`;
    const res = await fetch(url, {
      headers: { "User-Agent": "VerbumDaily/1.0 (https://vaticannews.va)" },
      signal: AbortSignal.timeout(4e3)
    });
    if (!res.ok) return null;
    const json = await res.json();
    const pages = Object.values(json.query?.pages ?? {});
    for (const page of pages) {
      const title = page.title || "";
      const info = page.imageinfo?.[0];
      const imgUrl = info?.thumburl || info?.url;
      if (!imgUrl) continue;
      if (/map|plaque|aerial|facade|exterior|flag|logo|coat_of_arms|signature|chart/i.test(title)) {
        continue;
      }
      const desc = stripHtmlTags(info?.extmetadata?.ImageDescription?.value);
      return {
        imageUrl: imgUrl,
        imageCaption: desc ? `${saintName} \u2014 ${desc.slice(0, 120)}` : `${saintName} (iconograf\xEDa hist\xF3rica)`
      };
    }
    return null;
  } catch {
    return null;
  }
}
async function fetchSafePageHtml(url, timeoutMs = 5500) {
  const safeInitial = toSafePublicUrl(url);
  if (!safeInitial) return { ok: false, finalUrl: url, html: "" };
  const headers = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
    Accept: "text/html,application/xhtml+xml,application/xml;q=0.9,*/*;q=0.8",
    "Accept-Language": "es-ES,es;q=0.9,en;q=0.8"
  };
  for (let attempt = 0; attempt < 2; attempt++) {
    let targetUrl = safeInitial;
    try {
      let resp = null;
      for (let hop = 0; hop <= 2; hop++) {
        resp = await fetch(targetUrl, {
          headers,
          redirect: "manual",
          signal: AbortSignal.timeout(timeoutMs)
        });
        if (resp.status >= 300 && resp.status < 400) {
          if (hop === 2) return { ok: false, finalUrl: targetUrl, html: "" };
          const loc = resp.headers.get("location");
          if (!loc) return { ok: false, finalUrl: targetUrl, html: "" };
          const nextUrl = toSafePublicUrl(new URL(loc, targetUrl).toString());
          if (!nextUrl) return { ok: false, finalUrl: targetUrl, html: "" };
          targetUrl = nextUrl;
          continue;
        }
        break;
      }
      if (resp && resp.status >= 500 && attempt === 0) {
        await new Promise((r) => setTimeout(r, 200));
        continue;
      }
      if (!resp || !resp.ok) return { ok: false, finalUrl: targetUrl, html: "" };
      const buf = await readLimitedBuffer(resp, MAX_HTML_BYTES);
      if (!buf) return { ok: false, finalUrl: targetUrl, html: "" };
      return { ok: true, finalUrl: targetUrl, html: buf.toString("utf8") };
    } catch {
      if (attempt === 0) {
        await new Promise((r) => setTimeout(r, 200));
        continue;
      }
      return { ok: false, finalUrl: url, html: "" };
    }
  }
  return { ok: false, finalUrl: url, html: "" };
}
function translateCommonMuseumTermsToSpanish(text) {
  return text.replace(/\bto the Virgin and Child\b/gi, "a la Virgen con el Ni\xF1o").replace(/\bwith the Virgin and Child\b/gi, "con la Virgen y el Ni\xF1o").replace(/\bSaints Presenting a Devout Woman\b/gi, "Santos presentando a una mujer devota").replace(/\bOil on canvas\b/gi, "\xD3leo sobre lienzo").replace(/\bOil on panel\b/gi, "\xD3leo sobre tabla").replace(/\bOil on wood(?: panel)?\b/gi, "\xD3leo sobre tabla").replace(/\bTempera and gold on wood panel\b/gi, "Temple y oro sobre tabla").replace(/\bTempera on panel\b/gi, "Temple sobre tabla").replace(/\bTempera on wood\b/gi, "Temple sobre madera").replace(/\bFresco\b/gi, "Pintura al fresco").replace(/\bPainting\b/gi, "Pintura sacra").replace(/\bVirgin and Child with Angels\b/gi, "La Virgen con el Ni\xF1o y \xE1ngeles").replace(/\bVirgin and Child with Saints\b/gi, "La Virgen con el Ni\xF1o y santos").replace(/\bVirgin and Child\b/gi, "La Virgen con el Ni\xF1o").replace(/\bThe Annunciation\b/gi, "La Anunciaci\xF3n").replace(/\bThe Crucifixion\b/gi, "La Crucifixi\xF3n").replace(/\bThe Resurrection\b/gi, "La Resurrecci\xF3n").replace(/\bThe Nativity\b/gi, "La Natividad").replace(/\bThe Holy Family\b/gi, "La Sagrada Familia").replace(/\bThe Last Supper\b/gi, "La \xDAltima Cena");
}
function createApiApp() {
  const app2 = express();
  app2.disable("x-powered-by");
  app2.set("trust proxy", 1);
  app2.use(express.json({ limit: "512kb" }));
  app2.use((req, res, next) => {
    const startMs = Date.now();
    const requestId = getSafeRequestId(req);
    res.setHeader("X-Request-Id", requestId);
    res.setHeader("X-Content-Type-Options", "nosniff");
    res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin");
    res.setHeader("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
    const origWriteHead = res.writeHead.bind(res);
    res.writeHead = ((...args) => {
      if (!res.headersSent) {
        const dur = Math.max(0, Date.now() - startMs);
        res.setHeader("Server-Timing", `app;dur=${dur}`);
      }
      return origWriteHead(...args);
    });
    next();
  });
  const apiGeneralLimiter = createRateLimiter(120, 6e4);
  const aiRouteLimiter = createRateLimiter(25, 6e4);
  const proxyRouteLimiter = createRateLimiter(60, 6e4);
  let newsCache = null;
  const readingsCache = /* @__PURE__ */ new Map();
  const liturgyHourCache = /* @__PURE__ */ new Map();
  const santoralCache = /* @__PURE__ */ new Map();
  const angelusCache = /* @__PURE__ */ new Map();
  const artworkCache = /* @__PURE__ */ new Map();
  const inFlightReadings = /* @__PURE__ */ new Map();
  const inFlightLiturgy = /* @__PURE__ */ new Map();
  const inFlightSantoral = /* @__PURE__ */ new Map();
  function createDeferred() {
    let resolve;
    const promise = new Promise((r) => {
      resolve = r;
    });
    return { promise, resolve };
  }
  const READINGS_CACHE_TTL_MS = 2 * 60 * 1e3;
  const LITURGY_CACHE_TTL_MS = 2 * 60 * 1e3;
  const SANTORAL_CACHE_TTL_MS = 10 * 60 * 1e3;
  const ANGELUS_CACHE_TTL_MS = 5 * 60 * 1e3;
  const ARTWORK_CACHE_TTL_MS = 30 * 60 * 1e3;
  const NEWS_CACHE_TTL_MS = 2 * 60 * 1e3;
  const RITUAL_DETAIL_CACHE_TTL_MS = 10 * 60 * 1e3;
  const router = express.Router();
  router.use(apiGeneralLimiter);
  router.use((_req, res, next) => {
    res.setHeader("Cross-Origin-Resource-Policy", "same-origin");
    res.setHeader("Cache-Control", "no-store");
    next();
  });
  router.get("/health", (_req, res) => {
    res.json({
      ok: true,
      status: "ok",
      hasGeminiKey: Boolean(getAiClient()),
      uptimeSec: Math.floor(process.uptime()),
      timestamp: (/* @__PURE__ */ new Date()).toISOString()
    });
  });
  router.post("/liturgy/ground", aiRouteLimiter, async (req, res) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error: "No hay una clave de Gemini configurada en el servidor (GEMINI_API_KEY) para consultar fuentes en vivo."
      });
      return;
    }
    const parsedDate = parseValidIsoDate(req.body?.date);
    if (!parsedDate) {
      res.status(400).json({ error: "Debes indicar una fecha lit\xFArgica v\xE1lida (YYYY-MM-DD)." });
      return;
    }
    const celebrationTitle = safeString(req.body?.celebrationTitle, 200);
    const hour = safeString(req.body?.hour, 40) || "Laudes";
    const season = safeString(req.body?.season, 80);
    try {
      const prompt = [
        `Consulta fuentes cat\xF3licas oficiales en espa\xF1ol para la fecha ${parsedDate.iso} (${celebrationTitle}, tiempo: ${season}).`,
        `Revisa especialmente el calendario lit\xFArgico de la Conferencia del Episcopado Mexicano (CEM), las lecturas del d\xEDa (vaticannews.va, dominicos.org, arquidiocesisgdl.org) y la Liturgia de las Horas (${hour}).`,
        `Entrega un resumen pastoral estructurado en espa\xF1ol (sin reproducir libros lit\xFArgicos completos protegidos, solo citas b\xEDblicas exactas, s\xEDntesis tem\xE1tica, sugerencia de eucolog\xEDa CEM, ant\xEDfona clave y 2 jaculatorias inspiradas en la oraci\xF3n del d\xEDa).`
      ].join(" ");
      const interaction = await withTimeout(
        ai.interactions.create({
          model: "gemini-4-hydrogen",
          input: prompt,
          tools: [{ type: "google_search" }],
          store: false
        }),
        18e3
      );
      if (!interaction) {
        res.status(504).json({ error: "Tiempo de espera agotado al consultar fuentes lit\xFArgicas." });
        return;
      }
      const sources = extractUrlCitations(
        interaction
      );
      res.json({
        summary: interaction.output_text ?? "",
        sources
      });
    } catch (err) {
      console.error("[api/liturgy/ground]", err instanceof Error ? err.message : err);
      res.status(502).json({ error: "Error al consultar la liturgia con fuentes en vivo." });
    }
  });
  router.post("/liturgy/source-live", async (req, res) => {
    const parsedDate = parseValidIsoDate(req.body?.date);
    if (!parsedDate) {
      res.status(400).json({ error: "Formato de fecha inv\xE1lido (esperado YYYY-MM-DD)." });
      return;
    }
    const rawDate = parsedDate.iso;
    const dateMatch = [parsedDate.iso, parsedDate.yyyyStr, parsedDate.mmStr, parsedDate.ddStr];
    const rawHour = req.body?.hour;
    const hour = rawHour === "oficio" || rawHour === "laudes" || rawHour === "intermedia" || rawHour === "visperas" || rawHour === "completas" ? rawHour : "laudes";
    const rawSubHour = req.body?.subHour;
    const subHour = rawSubHour === "tercia" || rawSubHour === "nona" ? rawSubHour : "sexta";
    const rawSourceId = req.body?.sourceId;
    const sourceId = rawSourceId === "oracion_horas" || rawSourceId === "usccb" ? rawSourceId : "github";
    const forceRefresh = req.body?.force === true;
    const liturgyCacheKey = `${rawDate}|${hour}|${subHour}|${sourceId}`;
    if (!forceRefresh) {
      const cached = liturgyHourCache.get(liturgyCacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        res.setHeader("X-Cache", "HIT");
        res.json(cached.payload);
        return;
      }
    }
    res.setHeader("X-Cache", forceRefresh ? "BYPASS" : "MISS");
    if (!forceRefresh) {
      const existing = inFlightLiturgy.get(liturgyCacheKey);
      if (existing) {
        const shared = await existing;
        res.setHeader("X-Cache", "COALESCED");
        res.status(shared.status).json(shared.payload);
        return;
      }
    }
    const liturgyDeferred = createDeferred();
    let liturgySettled = false;
    const settleLiturgy = (status, payload) => {
      if (!liturgySettled) {
        liturgySettled = true;
        inFlightLiturgy.delete(liturgyCacheKey);
        liturgyDeferred.resolve({ status, payload });
      }
    };
    if (!forceRefresh) {
      boundedCacheSet(inFlightLiturgy, liturgyCacheKey, liturgyDeferred.promise, 120);
    }
    const sendLiturgyJson = (payload) => {
      boundedCacheSet(
        liturgyHourCache,
        liturgyCacheKey,
        { expiresAt: Date.now() + LITURGY_CACHE_TTL_MS, payload },
        150
      );
      settleLiturgy(200, payload);
      res.json(payload);
    };
    const ddNum = parsedDate.dd;
    const mmNum = parsedDate.mm;
    const MONTHS_ES3 = [
      "enero",
      "febrero",
      "marzo",
      "abril",
      "mayo",
      "junio",
      "julio",
      "agosto",
      "septiembre",
      "octubre",
      "noviembre",
      "diciembre"
    ];
    const targetMonthName = MONTHS_ES3[Math.max(0, Math.min(11, mmNum - 1))];
    const fetchDecodedHtml = async (url, timeoutMs = 1e4) => {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const resp = await fetch(url, {
            headers: {
              "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
              Accept: "text/html,application/xhtml+xml,application/json",
              "Accept-Language": "es-ES,es;q=0.9"
            },
            signal: AbortSignal.timeout(timeoutMs)
          });
          if (resp.status >= 500 && attempt === 0) continue;
          if (!resp.ok) return { ok: false, html: "" };
          const buf = await resp.arrayBuffer();
          return { ok: true, html: decodeResponseBuffer(buf, resp.headers.get("content-type")) };
        } catch {
          if (attempt === 1) return { ok: false, html: "" };
        }
      }
      return { ok: false, html: "" };
    };
    const fetchGitHub = async () => {
      const url = buildGitHubLiturgyHourUrl(rawDate, hour, subHour);
      const page = await fetchDecodedHtml(url, 1e4);
      if (!page.ok || !page.html) return null;
      return parseGitHubLiturgyHtml(page.html, rawDate, hour, url);
    };
    const fetchBlogspot = async () => {
      try {
        const feedResp = await fetch(
          "https://oraciondelashoras.blogspot.com/feeds/posts/default?max-results=40&alt=json",
          { signal: AbortSignal.timeout(6500) }
        );
        if (!feedResp.ok) return null;
        const feedJson = await feedResp.json();
        const entries = feedJson.feed?.entry ?? [];
        const dayNeedle = new RegExp(`\\b0?${ddNum}\\s+DE\\s+${targetMonthName}\\b`, "i");
        const matched = entries.find((e) => {
          const title = e.title?.$t ?? "";
          const pub = e.published?.$t ?? "";
          const postHref = e.link?.find((l) => l.rel === "alternate")?.href ?? "";
          if (!dayNeedle.test(title)) return false;
          if (!pub) return true;
          if (pub.startsWith(dateMatch[1])) return true;
          return postHref.includes(`/${dateMatch[1]}/`);
        });
        if (!matched) return null;
        const postUrl = matched.link?.find((l) => l.rel === "alternate")?.href;
        if (!postUrl || !/^https:\/\/oraciondelashoras\.blogspot\.com\//i.test(postUrl)) return null;
        const postPage = await fetchDecodedHtml(postUrl, 7500);
        if (!postPage.ok || !postPage.html) return null;
        return parseOracionHorasPostHtml(postPage.html, rawDate, hour, postUrl, matched.title?.$t);
      } catch {
        return null;
      }
    };
    try {
      if (sourceId === "github") {
        const gh = await fetchGitHub();
        if (gh) {
          sendLiturgyJson(gh);
          return;
        }
        const ghNotFoundBody = {
          error: `No se encontr\xF3 la hora ${hour} del ${rawDate} en Liturgia de las Horas (GitHub).`
        };
        settleLiturgy(404, ghNotFoundBody);
        res.status(404).json(ghNotFoundBody);
        return;
      }
      if (sourceId === "oracion_horas") {
        const blog = await fetchBlogspot();
        if (blog) {
          sendLiturgyJson(blog);
          return;
        }
        const ghFallback = await fetchGitHub();
        if (ghFallback) {
          sendLiturgyJson({
            ...ghFallback,
            sourceId: "oracion_horas",
            sourceName: "Oraci\xF3n de las Horas (complementado con GitHub)",
            sourceSyncNote: `Oraci\xF3n de las Horas solo conserva entradas recientes en su feed p\xFAblico; se muestra la hora del ${rawDate} desde Liturgia de las Horas (GitHub).`
          });
          return;
        }
        const blogNotFoundBody = {
          error: `No se encontr\xF3 la entrada del ${rawDate} en Oraci\xF3n de las Horas.`
        };
        settleLiturgy(404, blogNotFoundBody);
        res.status(404).json(blogNotFoundBody);
        return;
      }
      const ghSupplement = await fetchGitHub();
      if (ghSupplement) {
        sendLiturgyJson({
          ...ghSupplement,
          sourceId: "usccb",
          sourceName: "USCCB \u2014 Gu\xEDa pastoral (texto del d\xEDa v\xEDa GitHub)",
          sourceUrl: "https://www.usccb.org/es/prayer-and-worship/liturgy-of-the-hours",
          sourceSyncNote: "El portal de la USCCB ofrece la gu\xEDa pastoral, r\xFAbricas y enlaces editoriales en espa\xF1ol; el texto completo de la hora se complementa desde Liturgia de las Horas (GitHub)."
        });
        return;
      }
      const notFoundBody = {
        error: "El portal de la USCCB no publica directamente el texto completo diario; consulta el enlace oficial."
      };
      settleLiturgy(404, notFoundBody);
      res.status(404).json(notFoundBody);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Error al sincronizar la Liturgia de las Horas.";
      const errBody = { error: message };
      settleLiturgy(502, errBody);
      res.status(502).json(errBody);
    } finally {
      settleLiturgy(502, { error: "Error al sincronizar la Liturgia de las Horas." });
    }
  });
  router.post("/readings/live", async (req, res) => {
    const parsedDate = parseValidIsoDate(req.body?.date);
    if (!parsedDate) {
      res.status(400).json({ error: "Formato de fecha inv\xE1lido (esperado YYYY-MM-DD)." });
      return;
    }
    const rawDate = parsedDate.iso;
    const rawSourceId = req.body?.sourceId;
    const sourceId = rawSourceId === "dominicos" || rawSourceId === "arquidiocesis_gdl" || rawSourceId === "cem_appostolica" ? rawSourceId : "vatican_news";
    const forceRefresh = req.body?.force === true;
    const readingsCacheKey = `${rawDate}|${sourceId}`;
    if (!forceRefresh) {
      const cached = readingsCache.get(readingsCacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        res.setHeader("X-Cache", "HIT");
        res.json(cached.payload);
        return;
      }
    }
    res.setHeader("X-Cache", forceRefresh ? "BYPASS" : "MISS");
    if (!forceRefresh) {
      const existing = inFlightReadings.get(readingsCacheKey);
      if (existing) {
        const shared = await existing;
        res.setHeader("X-Cache", "COALESCED");
        res.status(shared.status).json(shared.payload);
        return;
      }
    }
    const readingsDeferred = createDeferred();
    let readingsSettled = false;
    const settleReadings = (status, payload) => {
      if (!readingsSettled) {
        readingsSettled = true;
        inFlightReadings.delete(readingsCacheKey);
        readingsDeferred.resolve({ status, payload });
      }
    };
    if (!forceRefresh) {
      boundedCacheSet(inFlightReadings, readingsCacheKey, readingsDeferred.promise, 120);
    }
    const sendReadingsJson = (payload) => {
      boundedCacheSet(
        readingsCache,
        readingsCacheKey,
        { expiresAt: Date.now() + READINGS_CACHE_TTL_MS, payload },
        120
      );
      settleReadings(200, payload);
      res.json(payload);
    };
    const normalizeBookChapter = (cite) => {
      if (!cite) return "";
      const clean = cite.toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\b(del|de la|de los|santo|evangelio|segun|san|libro|profeta|carta|apostol|pablo|a los|primera|segunda|primero|segundo)\b/g, " ").replace(/\b1\s*samuel\b/g, "1sm").replace(/\b2\s*samuel\b/g, "2sm").replace(/\b(lucas|lc)\b/g, "lc").replace(/\b(mateo|mt)\b/g, "mt").replace(/\b(marcos|mc)\b/g, "mc").replace(/\b(juan|jn)\b/g, "jn").replace(/\b(malaquias|mal)\b/g, "mal").replace(/\b(isaias|is)\b/g, "is").replace(/\b(hechos|hch)\b/g, "hch").replace(/\b(romanos|rm|rom)\b/g, "rm").replace(/\b(efesios|ef)\b/g, "ef").replace(/\b(eclesiastico|siracida|eclo)\b/g, "eclo").replace(/[^a-z0-9,]+/g, " ").trim();
      const m = /([a-z0-9]+)\s+(\d+)\s*,/.exec(clean);
      return m ? `${m[1]}:${m[2]}` : "";
    };
    const matchesSameLiturgy = (a, b) => {
      const aG = normalizeBookChapter(a.evangelio?.citation);
      const bG = normalizeBookChapter(b.evangelio?.citation);
      if (aG && bG && aG === bG) return true;
      const aF = normalizeBookChapter(a.primeraLectura?.citation);
      const bF = normalizeBookChapter(b.primeraLectura?.citation);
      return Boolean(aF && bF && aF === bF);
    };
    const yyyy = parsedDate.yyyyStr;
    const mm = parsedDate.mmStr;
    const dd = parsedDate.ddStr;
    const monthNum = parsedDate.mm;
    const dayNum = parsedDate.dd;
    const fetchPage = async (url) => {
      for (let attempt = 0; attempt < 2; attempt++) {
        try {
          const resp = await fetch(url, {
            headers: {
              "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
              Accept: "text/html,application/xhtml+xml",
              "Accept-Language": "es-ES,es;q=0.9"
            },
            signal: AbortSignal.timeout(7e3)
          });
          if (resp.status >= 500 && attempt === 0) continue;
          if (!resp.ok) return { ok: false, finalUrl: url, html: "" };
          return { ok: true, finalUrl: resp.url || url, html: await resp.text() };
        } catch {
          if (attempt === 1) return { ok: false, finalUrl: url, html: "" };
        }
      }
      return { ok: false, finalUrl: url, html: "" };
    };
    const vnUrl = `https://www.vaticannews.va/es/evangelio-de-hoy/${yyyy}/${mm}/${dd}.html`;
    const domUrl = `https://www.dominicos.org/predicacion/evangelio-del-dia/${dayNum}-${monthNum}-${yyyy}/`;
    const gdlUrl = `https://arquidiocesisgdl.org/lectura_dia${dayNum}.php`;
    const evzCompact = `${yyyy}${mm}${dd}`;
    const evzUrl = `https://feed.evangelizo.org/v2/reader.php?date=${evzCompact}&type=all&lang=SP`;
    const evzCommentUrl = `https://feed.evangelizo.org/v2/reader.php?date=${evzCompact}&type=comment&lang=SP`;
    const fetchEvangelizoFull = async () => {
      const [allPage, commentPage] = await Promise.all([
        fetchPage(evzUrl),
        fetchPage(evzCommentUrl)
      ]);
      if (!allPage.ok || !allPage.html) return null;
      return parseEvangelizoReadings(
        allPage.html,
        rawDate,
        "https://evangeliodeldia.org/",
        commentPage.ok ? commentPage.html : void 0
      );
    };
    const fetchDominicosFull = async () => {
      const first = await fetchPage(domUrl);
      if (!first.ok) return null;
      const redirectedToHoy = /\/evangelio-del-dia\/hoy\/?$/i.test(first.finalUrl);
      if (redirectedToHoy) {
        const MONTHS_ES_CHECK = [
          "enero",
          "febrero",
          "marzo",
          "abril",
          "mayo",
          "junio",
          "julio",
          "agosto",
          "septiembre",
          "octubre",
          "noviembre",
          "diciembre"
        ];
        const expectedMonth = MONTHS_ES_CHECK[Math.max(0, Math.min(11, monthNum - 1))];
        const dateNeedle = new RegExp(`\\b0?${dayNum}\\s+de\\s+${expectedMonth}\\b`, "i");
        const headSample = first.html.slice(0, 18e3);
        if (!dateNeedle.test(headSample)) {
          return null;
        }
      }
      let parsed = parseDominicosReadings(first.html, rawDate, first.finalUrl);
      if (parsed) return parsed;
      const lecturasUrl = extractDominicosLecturasHref(first.html);
      if (lecturasUrl) {
        const second = await fetchPage(lecturasUrl);
        if (second.ok) {
          parsed = parseDominicosReadings(second.html, rawDate, second.finalUrl, first.html);
          if (parsed) return parsed;
        }
      }
      return null;
    };
    const fetchGdlFull = async () => {
      const page = await fetchPage(gdlUrl);
      if (!page.ok) return null;
      return parseGuadalajaraReadings(page.html, rawDate, gdlUrl);
    };
    try {
      if (sourceId === "cem_appostolica") {
        const gdlData2 = await fetchGdlFull();
        if (gdlData2) {
          sendReadingsJson({
            readings: {
              ...gdlData2.readings,
              sourceId: "cem_appostolica",
              sourceName: "CEM \xB7 Appostolica (Leccionario M\xE9xico)",
              sourceUrl: gdlData2.readings.sourceUrl || gdlUrl,
              sourceSyncNote: "Appostolica es una app m\xF3vil sin API p\xFAblica; se muestra el Leccionario mexicano (CEM) desde Arquidi\xF3cesis de Guadalajara."
            },
            euchologyPatch: gdlData2.euchologyPatch
          });
          return;
        }
        const evzData = await fetchEvangelizoFull();
        if (evzData) {
          sendReadingsJson({ readings: evzData });
          return;
        }
        const domFallback = await fetchDominicosFull();
        if (domFallback) {
          sendReadingsJson({
            readings: {
              ...domFallback,
              sourceId: "cem_appostolica",
              sourceName: "CEM \xB7 Appostolica (respaldo Dominicos)",
              sourceUrl: domFallback.sourceUrl,
              sourceSyncNote: "Appostolica no tiene API web p\xFAblica; lecturas exactas de esta fecha obtenidas desde Dominicos."
            }
          });
          return;
        }
        const notFoundBody2 = { error: "No hay lecturas en l\xEDnea disponibles para esa fecha." };
        settleReadings(404, notFoundBody2);
        res.status(404).json(notFoundBody2);
        return;
      }
      if (sourceId === "arquidiocesis_gdl") {
        const gdlData2 = await fetchGdlFull();
        if (gdlData2) {
          sendReadingsJson(gdlData2);
          return;
        }
        const domFallback = await fetchDominicosFull();
        if (domFallback) {
          sendReadingsJson({
            readings: {
              ...domFallback,
              sourceId: "arquidiocesis_gdl",
              sourceName: "Arquidi\xF3cesis de Guadalajara (respaldo Dominicos)",
              sourceUrl: domFallback.sourceUrl,
              sourceSyncNote: `Guadalajara solo publica el mes en curso; se muestran las lecturas del ${rawDate} desde Dominicos.`
            }
          });
          return;
        }
        const vnPage2 = await fetchPage(vnUrl);
        const vnFallback = vnPage2.ok ? parseVaticanNewsReadings(vnPage2.html, rawDate, vnUrl) : null;
        if (vnFallback) {
          sendReadingsJson({
            readings: {
              ...vnFallback,
              sourceId: "arquidiocesis_gdl",
              sourceName: "Arquidi\xF3cesis de Guadalajara (respaldo Vatican News)",
              sourceUrl: vnFallback.sourceUrl,
              sourceSyncNote: `Guadalajara solo publica el mes en curso; se muestran las lecturas del ${rawDate} desde Vatican News.`
            }
          });
          return;
        }
        const notFoundBody2 = { error: "No hay lecturas en l\xEDnea disponibles para esa fecha." };
        settleReadings(404, notFoundBody2);
        res.status(404).json(notFoundBody2);
        return;
      }
      if (sourceId === "dominicos") {
        const domData = await fetchDominicosFull();
        if (domData) {
          sendReadingsJson({ readings: domData });
          return;
        }
        const [gdlData2, vnPage2] = await Promise.all([fetchGdlFull(), fetchPage(vnUrl)]);
        if (gdlData2) {
          sendReadingsJson({
            readings: {
              ...gdlData2.readings,
              sourceId: "dominicos",
              sourceName: "Dominicos (respaldo Leccionario CEM)",
              sourceUrl: gdlData2.readings.sourceUrl || gdlUrl,
              sourceSyncNote: `Dominicos a\xFAn no publica las lecturas del ${rawDate}; se muestra el Leccionario CEM del mismo d\xEDa.`
            },
            euchologyPatch: gdlData2.euchologyPatch
          });
          return;
        }
        const vnParsed = vnPage2.ok ? parseVaticanNewsReadings(vnPage2.html, rawDate, vnUrl) : null;
        if (vnParsed) {
          sendReadingsJson({
            readings: {
              ...vnParsed,
              sourceId: "dominicos",
              sourceName: "Dominicos (respaldo Vatican News)",
              sourceUrl: vnParsed.sourceUrl,
              sourceSyncNote: `Dominicos a\xFAn no publica las lecturas del ${rawDate}; se muestran las de Vatican News del mismo d\xEDa.`
            }
          });
          return;
        }
        const notFoundBody2 = { error: "No se encontraron lecturas en Dominicos para esa fecha." };
        settleReadings(404, notFoundBody2);
        res.status(404).json(notFoundBody2);
        return;
      }
      const [vnPage, gdlData] = await Promise.all([fetchPage(vnUrl), fetchGdlFull()]);
      if (vnPage.ok) {
        const vnBase = parseVaticanNewsReadings(vnPage.html, rawDate, vnUrl);
        if (vnBase) {
          let supplementalPsalm = gdlData && matchesSameLiturgy(vnBase, gdlData.readings) ? gdlData.readings.salmoResponsorial : void 0;
          let supplementalAcclamation = gdlData && matchesSameLiturgy(vnBase, gdlData.readings) ? gdlData.readings.aclamacion : void 0;
          if (!supplementalPsalm) {
            const domData = await fetchDominicosFull();
            if (domData && matchesSameLiturgy(vnBase, domData)) {
              supplementalPsalm = domData.salmoResponsorial;
            }
          }
          const finalVn = supplementalPsalm ? parseVaticanNewsReadings(vnPage.html, rawDate, vnUrl, supplementalPsalm, supplementalAcclamation) : vnBase;
          if (finalVn) {
            sendReadingsJson({ readings: finalVn });
            return;
          }
        }
      }
      if (gdlData) {
        sendReadingsJson({
          readings: {
            ...gdlData.readings,
            sourceId: "vatican_news",
            sourceName: "Vatican News (respaldo Leccionario CEM)",
            sourceUrl: gdlData.readings.sourceUrl || gdlUrl,
            sourceSyncNote: `Vatican News no respondi\xF3 para el ${rawDate}; se muestra el Leccionario CEM del mismo d\xEDa.`
          },
          euchologyPatch: gdlData.euchologyPatch
        });
        return;
      }
      const notFoundBody = { error: "No se encontraron lecturas en Vatican News para esa fecha." };
      settleReadings(404, notFoundBody);
      res.status(404).json(notFoundBody);
    } catch (err) {
      const message = err instanceof Error ? err.message : "Error al sincronizar lecturas en directo.";
      const errBody = { error: message };
      settleReadings(502, errBody);
      res.status(502).json(errBody);
    } finally {
      settleReadings(502, { error: "Error al sincronizar lecturas en directo." });
    }
  });
  router.post("/readings/source", aiRouteLimiter, async (req, res) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error: "No hay una clave de Gemini configurada en el servidor (GEMINI_API_KEY) para consultar la fuente en vivo."
      });
      return;
    }
    const parsedDate = parseValidIsoDate(req.body?.date);
    const sourceName = safeString(req.body?.sourceName, 120);
    const sourceUrl = sanitizeHttpUrl(safeString(req.body?.sourceUrl, 300), "");
    const celebrationTitle = safeString(req.body?.celebrationTitle, 200);
    const readingCitations = safeString(req.body?.readingCitations, 300);
    if (!parsedDate || !sourceName) {
      res.status(400).json({ error: "Debes indicar una fecha v\xE1lida y la fuente de lecturas." });
      return;
    }
    try {
      const prompt = [
        `Consulta la fuente "${sourceName}" (${sourceUrl}) para las lecturas cat\xF3licas del d\xEDa ${parsedDate.iso} (${celebrationTitle}).`,
        `Citas de referencia: ${readingCitations}.`,
        `Entrega en espa\xF1ol: 1) Confirmaci\xF3n de las citas b\xEDblicas del d\xEDa seg\xFAn esa fuente, 2) Breve s\xEDntesis exeg\xE9tica y pastoral propia de ${sourceName} (3-4 p\xE1rrafos claros para un seminarista), 3) Sugerencia breve de eucolog\xEDa seg\xFAn el calendario de la CEM.`
      ].join(" ");
      const interaction = await withTimeout(
        ai.interactions.create({
          model: "gemini-4-hydrogen",
          input: prompt,
          tools: [{ type: "google_search" }],
          store: false
        }),
        18e3
      );
      if (!interaction) {
        res.status(504).json({ error: "Tiempo de espera agotado al consultar la fuente de lecturas." });
        return;
      }
      const sources = extractUrlCitations(
        interaction
      );
      res.json({
        summary: interaction.output_text ?? "",
        sources
      });
    } catch (err) {
      console.error("[api/readings/source]", err instanceof Error ? err.message : err);
      res.status(502).json({ error: "Error al consultar la fuente de lecturas." });
    }
  });
  router.post("/moniciones/adapt", aiRouteLimiter, async (req, res) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error: "No hay clave de Gemini configurada en el servidor (GEMINI_API_KEY). Puedes usar la adaptaci\xF3n local autom\xE1tica."
      });
      return;
    }
    const date = safeString(req.body?.date, 20) || "Hoy";
    const celebrationTitle = safeString(req.body?.celebrationTitle, 200);
    const season = safeString(req.body?.season, 80);
    const readingCitations = safeString(req.body?.readingCitations, 300) || "Lecturas del d\xEDa";
    const occasion = safeString(req.body?.occasion, 200);
    const customContext = safeString(req.body?.customContext, 500);
    if (!occasion) {
      res.status(400).json({ error: "Indica para qu\xE9 ocasi\xF3n ser\xE1 la monici\xF3n." });
      return;
    }
    try {
      const prompt = [
        `Redacta moniciones lit\xFArgicas breves, sobrias y dignas del Rito Romano en espa\xF1ol de M\xE9xico para:`,
        `- Fecha: ${date} (${celebrationTitle}, ${season})`,
        `- Lecturas: ${readingCitations}`,
        `- Ocasi\xF3n espec\xEDfica: ${occasion}`,
        customContext ? `- Detalles adicionales: ${customContext}` : "",
        `Sigue la Ordenaci\xF3n General del Misal Romano: brevedad, tono pastoral y sin invadir la homil\xEDa.`
      ].filter(Boolean).join("\n");
      const interaction = await withTimeout(
        ai.interactions.create({
          model: "gemini-4-hydrogen",
          input: prompt,
          system_instruction: "Eres un maestro de ceremonias y formador lit\xFArgico de seminario en M\xE9xico (CEM). Redactas moniciones claras, breves y orantes.",
          store: false,
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: {
              type: "object",
              properties: {
                occasion: { type: "string" },
                entrada: { type: "string" },
                lecturas: { type: "string" },
                evangelio: { type: "string" },
                rubricTip: { type: "string" }
              },
              required: ["occasion", "entrada", "lecturas", "evangelio", "rubricTip"]
            }
          }
        }),
        15e3
      );
      if (!interaction) {
        res.status(504).json({ error: "Tiempo de espera agotado al adaptar las moniciones." });
        return;
      }
      const parsed = safeParseJson(interaction.output_text);
      if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
        res.status(502).json({ error: "La respuesta del modelo no tuvo el formato esperado." });
        return;
      }
      res.json(parsed);
    } catch (err) {
      console.error("[api/moniciones/adapt]", err instanceof Error ? err.message : err);
      res.status(502).json({ error: "Error al adaptar moniciones." });
    }
  });
  router.post("/reflections", aiRouteLimiter, async (req, res) => {
    const ai = getAiClient();
    if (!ai) {
      res.status(503).json({
        error: "No hay clave de Gemini configurada en el servidor (GEMINI_API_KEY) para ampliar reflexiones."
      });
      return;
    }
    const date = safeString(req.body?.date, 20);
    const celebrationTitle = safeString(req.body?.celebrationTitle, 200) || "del d\xEDa";
    const season = safeString(req.body?.season, 80);
    const readingCitations = safeString(req.body?.readingCitations, 300) || "lecturas del d\xEDa";
    const readingExcerpts = safeString(req.body?.readingExcerpts, 1400);
    try {
      const prompt = [
        `Para la celebraci\xF3n "${celebrationTitle}" (${date}, tiempo: ${season}),`,
        `citas b\xEDblicas del d\xEDa: ${readingCitations}.`,
        readingExcerpts ? `Extracto de las lecturas proclamadas hoy:
${readingExcerpts}` : "",
        `Redacta 3 reflexiones nuevas y distintas espec\xEDficamente inspiradas en ESTAS lecturas de hoy para un seminarista:`,
        `1) De un Padre Apost\xF3lico (ej. San Ignacio de Antioqu\xEDa, San Clemente Romano, San Policarpo, Didaj\xE9 o Carta a Diogneto).`,
        `2) De un Padre o Doctor de la Iglesia (ej. San Agust\xEDn, San Juan Cris\xF3stomo, Santo Tom\xE1s de Aquino, San Le\xF3n Magno, San Gregorio Magno, San Ambrosio).`,
        `3) Del Magisterio de la Iglesia (Concilio Vaticano II, Catecismo, enc\xEDclicas o Pastores Dabo Vobis).`,
        `Cada reflexi\xF3n debe mencionar expl\xEDcitamente una cita o ense\xF1anza concreta de las lecturas del d\xEDa, tener cita fiel del autor y una aplicaci\xF3n pastoral concreta.`
      ].filter(Boolean).join("\n");
      const interaction = await withTimeout(
        ai.interactions.create({
          model: "gemini-3.5-flash-lite",
          input: prompt,
          store: false,
          response_format: {
            type: "text",
            mime_type: "application/json",
            schema: {
              type: "object",
              properties: {
                reflections: {
                  type: "array",
                  items: {
                    type: "object",
                    properties: {
                      id: { type: "string" },
                      tradition: {
                        type: "string",
                        enum: ["Padres Apost\xF3licos", "Doctores de la Iglesia", "Magisterio"]
                      },
                      author: { type: "string" },
                      eraOrRole: { type: "string" },
                      title: { type: "string" },
                      sourceWork: { type: "string" },
                      quote: { type: "string" },
                      reflection: { type: "string" },
                      pastoralApplication: { type: "string" }
                    },
                    required: [
                      "id",
                      "tradition",
                      "author",
                      "eraOrRole",
                      "title",
                      "sourceWork",
                      "quote",
                      "reflection",
                      "pastoralApplication"
                    ]
                  }
                }
              },
              required: ["reflections"]
            }
          }
        }),
        14e3
      );
      if (!interaction) {
        res.status(504).json({ error: "Tiempo de espera agotado al generar reflexiones." });
        return;
      }
      const parsed = safeParseJson(interaction.output_text);
      if (!parsed?.reflections) {
        res.status(502).json({ error: "No se pudo interpretar la reflexi\xF3n patr\xEDstica." });
        return;
      }
      res.json(parsed);
    } catch (err) {
      console.error("[api/reflections]", err instanceof Error ? err.message : err);
      res.status(502).json({ error: "Error al generar reflexiones." });
    }
  });
  router.post("/news", async (req, res) => {
    const date = safeString(req.body?.date, 20);
    const force = req.body?.force === true;
    if (!force && newsCache && newsCache.expiresAt > Date.now()) {
      res.setHeader("X-Cache", "HIT");
      res.json(newsCache.payload);
      return;
    }
    res.setHeader("X-Cache", force ? "BYPASS" : "MISS");
    const enrichImagesFromOg = async (items) => {
      const needImage = items.map((item, idx) => ({ item, idx })).filter(({ item }) => !item.imagePath && !/news\.google\.com/i.test(item.sourceUrl)).slice(0, 14);
      await Promise.all(
        needImage.map(async ({ item, idx }) => {
          const safeUrl = toSafePublicUrl(item.sourceUrl);
          if (!safeUrl) return;
          const page = await fetchSafePageHtml(safeUrl, 2500);
          if (!page.ok) return;
          const ogMatch = /<meta[^>]+property="og:image"[^>]+content="([^"]+)"/i.exec(page.html) || /<meta[^>]+content="([^"]+)"[^>]+property="og:image"/i.exec(page.html);
          const ogUrl = normalizeNewsImageUrl(ogMatch?.[1]);
          if (ogUrl) {
            items[idx] = {
              ...items[idx],
              imagePath: ogUrl,
              imageAlt: items[idx].title
            };
          }
        })
      );
      return items;
    };
    try {
      const [
        vaticanRss,
        ewtnHome,
        desdeLaFeRss,
        cemRss,
        elUniversalRss,
        bbcMundoRss,
        jornadaRss,
        quadratinVerRss,
        formato7Rss,
        googleVerRss,
        xeuVerHtml,
        xeuGnewsRss,
        imagenVerRss
      ] = await Promise.all([
        fetchSafePageHtml("https://www.vaticannews.va/es.rss.xml", 3800),
        fetchSafePageHtml("https://www.ewtnnews.com/es?redirectedfrom=aci-prensa", 3800),
        fetchSafePageHtml("https://desdelafe.mx/feed/", 3800),
        fetchSafePageHtml("https://www.cem.org.mx/feed/", 3800),
        fetchSafePageHtml(
          "https://www.eluniversal.com.mx/arc/outboundfeeds/rss/category/nacion/?outputType=xml",
          3800
        ),
        fetchSafePageHtml("https://feeds.bbci.co.uk/mundo/rss.xml", 3800),
        fetchSafePageHtml("https://www.jornada.com.mx/rss/edicion.xml", 3500),
        fetchSafePageHtml("https://veracruz.quadratin.com.mx/feed/", 3800),
        fetchSafePageHtml("https://formato7.com/feed/", 3800),
        fetchSafePageHtml(
          "https://news.google.com/rss/search?q=%22Veracruz+puerto%22+OR+%22puerto+de+Veracruz%22&hl=es-419&gl=MX&ceid=MX:es-419",
          3800
        ),
        fetchSafePageHtml("https://xeu.mx/veracruz", 3800),
        fetchSafePageHtml(
          "https://news.google.com/rss/search?q=site:xeu.mx+Veracruz&hl=es-419&gl=MX&ceid=MX:es-419",
          3800
        ),
        fetchSafePageHtml(
          "https://news.google.com/rss/search?q=site:imagendeveracruz.mx&hl=es-419&gl=MX&ceid=MX:es-419",
          3800
        )
      ]);
      const seenTitles = /* @__PURE__ */ new Set();
      const pushUnique = (target, candidate, limit) => {
        if (target.length >= limit) return;
        const key = candidate.title.toLowerCase().replace(/[^a-z0-9áéíóúñ]+/g, " ").trim();
        if (!key || seenTitles.has(key)) return;
        seenTitles.add(key);
        target.push(candidate);
      };
      const prioritizeWithImages = (list) => [
        ...list.filter((item) => Boolean(item.imageUrl)),
        ...list.filter((item) => !item.imageUrl)
      ];
      const vaticanItems = [];
      if (vaticanRss.ok) {
        const parsedVat = prioritizeWithImages(parseRssFeed(vaticanRss.html, 12));
        for (const [i, art] of parsedVat.entries()) {
          pushUnique(
            vaticanItems,
            {
              id: `vat-rss-${i}-${Date.now()}`,
              category: "Vaticano",
              title: art.title,
              date: art.pubDate,
              sourceName: "Vatican News (Espa\xF1ol)",
              sourceUrl: art.link,
              bullets: summaryToBullets(art.title, art.summary),
              ...art.imageUrl ? { imagePath: art.imageUrl, imageAlt: art.title } : {}
            },
            5
          );
        }
      }
      const worldItems = [];
      if (ewtnHome.ok) {
        const ewtnLinks = extractEwtnArticleLinks(ewtnHome.html, 10);
        const ewtnPages = await Promise.all(
          ewtnLinks.map(async (url) => ({
            url,
            page: await fetchSafePageHtml(url, 2600)
          }))
        );
        for (const { url, page } of ewtnPages) {
          if (!page.ok) continue;
          const parsedItem = parseArticleOgAndLead(
            page.html,
            url,
            "Iglesia en el Mundo",
            "EWTN News \xB7 ACI Prensa"
          );
          if (!parsedItem) continue;
          if (parsedItem.category === "Vaticano" && vaticanItems.length < 5) {
            pushUnique(vaticanItems, parsedItem, 5);
          } else {
            pushUnique(
              worldItems,
              { ...parsedItem, category: "Iglesia en el Mundo" },
              5
            );
          }
        }
      }
      const cemItems = [];
      const cemPool = prioritizeWithImages([
        ...cemRss.ok ? parseRssFeed(cemRss.html, 10).map((a) => ({ ...a, src: "CEM (M\xE9xico)" })) : [],
        ...desdeLaFeRss.ok ? parseRssFeed(desdeLaFeRss.html, 12).map((a) => ({ ...a, src: "Desde la Fe \xB7 M\xE9xico" })) : []
      ]);
      for (const [i, art] of cemPool.entries()) {
        pushUnique(
          cemItems,
          {
            id: `cem-rss-${i}-${Date.now()}`,
            category: "CEM",
            title: art.title,
            date: art.pubDate,
            sourceName: art.src,
            sourceUrl: art.link,
            bullets: summaryToBullets(art.title, art.summary),
            ...art.imageUrl ? { imagePath: art.imageUrl, imageAlt: art.title } : {}
          },
          5
        );
      }
      const mexicoItems = [];
      const mxPool = prioritizeWithImages([
        ...elUniversalRss.ok ? parseRssFeed(elUniversalRss.html, 10).map((a) => ({ ...a, src: "El Universal (M\xE9xico)" })) : [],
        ...bbcMundoRss.ok ? parseRssFeed(bbcMundoRss.html, 8).map((a) => ({ ...a, src: "BBC Mundo" })) : [],
        ...jornadaRss.ok ? parseRssFeed(jornadaRss.html, 8).map((a) => ({ ...a, src: "La Jornada (M\xE9xico)" })) : []
      ]);
      for (const [i, art] of mxPool.entries()) {
        pushUnique(
          mexicoItems,
          {
            id: `mx-rss-${i}-${Date.now()}`,
            category: "M\xE9xico",
            title: art.title,
            date: art.pubDate,
            sourceName: art.src,
            sourceUrl: art.link,
            bullets: summaryToBullets(art.title, art.summary),
            ...art.imageUrl ? { imagePath: art.imageUrl, imageAlt: art.title } : {}
          },
          5
        );
      }
      const veracruzItems = [];
      const xeuParsed = prioritizeWithImages([
        ...xeuVerHtml.ok ? parseXeuVeracruzHtml(xeuVerHtml.html, 8).map((a) => ({ ...a, src: "XEU Noticias" })) : [],
        ...xeuGnewsRss.ok ? parseRssFeed(xeuGnewsRss.html, 6).map((a) => ({
          ...a,
          title: a.title.replace(/\s*-\s*xeu\.mx$/i, "").trim() || a.title,
          src: "XEU Noticias"
        })) : []
      ]);
      const imagenParsed = imagenVerRss.ok ? parseRssFeed(imagenVerRss.html, 8).filter((a) => a.title.length > 22).map((a) => ({
        ...a,
        title: a.title.replace(/\s*-\s*Imagen de Veracruz$/i, "").trim() || a.title,
        summary: "",
        src: "Imagen de Veracruz"
      })) : [];
      const quadratinParsed = quadratinVerRss.ok ? prioritizeWithImages(
        parseRssFeed(quadratinVerRss.html, 8).map((a) => ({ ...a, src: "Quadrat\xEDn Veracruz" }))
      ) : [];
      const formato7Parsed = formato7Rss.ok ? prioritizeWithImages(
        parseRssFeed(formato7Rss.html, 8).map((a) => ({ ...a, src: "Formato 7 Veracruz" }))
      ) : [];
      const googleVerParsed = googleVerRss.ok ? parseRssFeed(googleVerRss.html, 8).map((a) => ({
        ...a,
        title: a.title.replace(/\s*-\s*[^-]+$/, "").trim() || a.title,
        src: "Veracruz Puerto \xB7 Prensa"
      })) : [];
      const verBuckets = [xeuParsed, imagenParsed, quadratinParsed, formato7Parsed, googleVerParsed];
      const verPool = [];
      for (let round = 0; round < 6; round++) {
        for (const bucket of verBuckets) {
          if (bucket[round]) verPool.push(bucket[round]);
        }
      }
      for (const [i, art] of verPool.entries()) {
        pushUnique(
          veracruzItems,
          {
            id: `ver-rss-${i}-${Date.now()}`,
            category: "Veracruz Puerto",
            title: art.title.trim(),
            date: art.pubDate,
            sourceName: art.src,
            sourceUrl: art.link,
            bullets: art.src === "Imagen de Veracruz" ? [`Nota publicada por Imagen de Veracruz: ${art.title}.`] : summaryToBullets(art.title, art.summary),
            ...art.imageUrl ? { imagePath: art.imageUrl, imageAlt: art.title } : {}
          },
          5
        );
      }
      let combined = [...vaticanItems, ...worldItems, ...cemItems, ...mexicoItems, ...veracruzItems];
      if (combined.length > 0) {
        await Promise.all([
          Promise.all(
            veracruzItems.filter(
              (item) => item.sourceName === "XEU Noticias" && /xeu\.mx\/veracruz\/\d+/i.test(item.sourceUrl)
            ).slice(0, 2).map(async (item) => {
              const page = await fetchSafePageHtml(item.sourceUrl, 2500);
              if (!page.ok) return;
              const descMatch = /<meta[^>]+(?:property="og:description"|name="description")[^>]+content="([^"]+)"/i.exec(
                page.html
              );
              const cleanDesc = descMatch?.[1] ? decodeHtmlEntities(descMatch[1]).replace(/^(?:Veracruz\s+Puerto\s*\|\s*|Noticia\s+veracruz\s*:\s*)/i, "").replace(/\.{2,}\s*$/, "").trim() : "";
              if (cleanDesc.length > 30) {
                item.bullets = [cleanDesc];
              }
            })
          ),
          enrichImagesFromOg(combined)
        ]);
        const payload = {
          items: combined,
          citations: [
            { url: "https://www.vaticannews.va/es.html", title: "Vatican News (Espa\xF1ol)" },
            {
              url: "https://www.ewtnnews.com/es?redirectedfrom=aci-prensa",
              title: "EWTN News \xB7 ACI Prensa"
            },
            { url: "https://www.cem.org.mx/", title: "CEM M\xE9xico" },
            { url: "https://www.eluniversal.com.mx/nacion/", title: "El Universal (M\xE9xico)" },
            { url: "https://xeu.mx/veracruz", title: "XEU Noticias" },
            { url: "https://imagendeveracruz.mx/", title: "Imagen de Veracruz" },
            { url: "https://veracruz.quadratin.com.mx/", title: "Quadrat\xEDn Veracruz" },
            { url: "https://formato7.com/", title: "Formato 7 Veracruz" }
          ]
        };
        newsCache = {
          expiresAt: Date.now() + NEWS_CACHE_TTL_MS,
          payload
        };
        res.json(payload);
        return;
      }
      const ai = getAiClient();
      if (!ai) {
        res.status(502).json({ error: "No se pudieron obtener noticias en vivo en este momento." });
        return;
      }
      const safeDate = safeString(date, 20) || "hoy";
      const prompt = [
        `Busca las 5 noticias m\xE1s importantes en espa\xF1ol alrededor de ${safeDate} para: "Vaticano" (vaticannews.va/es), "Iglesia en el Mundo" (ewtnnews.com/es), "CEM" (cem.org.mx / desdelafe.mx), "M\xE9xico" (noticias nacionales generales) y "Veracruz Puerto" (xeu.mx / imagendeveracruz.mx).`,
        `Responde \xDANICAMENTE con JSON v\xE1lido {"items":[{"category":...,"title":...,"date":...,"sourceName":...,"sourceUrl":...,"bullets":[...]}]}.`
      ].join("\n");
      const interaction = await withTimeout(
        ai.interactions.create({
          model: "gemini-3.5-flash-lite",
          input: prompt,
          tools: [{ type: "google_search" }],
          store: false
        }),
        14e3
      );
      if (!interaction) {
        res.status(504).json({ error: "Tiempo de espera agotado al consultar noticias en vivo." });
        return;
      }
      const parsed = safeParseJson(interaction.output_text);
      const fallbackItems = (parsed?.items ?? []).map((item, idx) => {
        const cat = item.category === "Vaticano" || item.category === "Iglesia en el Mundo" || item.category === "CEM" || item.category === "M\xE9xico" || item.category === "Veracruz Puerto" ? item.category : "Vaticano";
        return {
          id: `live-news-${idx}-${Date.now()}`,
          category: cat,
          title: item.title || "Actualidad informativa",
          date: item.date || safeDate,
          sourceName: item.sourceName || "Fuente verificada",
          sourceUrl: sanitizeHttpUrl(item.sourceUrl, "https://www.ewtnnews.com/es?redirectedfrom=aci-prensa"),
          bullets: Array.isArray(item.bullets) && item.bullets.length > 0 ? item.bullets : ["Informaci\xF3n verificada en fuente oficial."]
        };
      });
      res.json({ items: fallbackItems, citations: extractUrlCitations(interaction) });
    } catch (err) {
      console.error("[api/news]", err instanceof Error ? err.message : err);
      res.status(502).json({ error: "Error al consultar noticias en vivo." });
    }
  });
  router.post("/angelus", async (req, res) => {
    const hasRawDate = req.body?.date !== void 0 && req.body?.date !== null && req.body?.date !== "";
    const parsedDate = hasRawDate ? parseValidIsoDate(req.body?.date) : null;
    if (hasRawDate && !parsedDate) {
      res.status(400).json({ error: "Formato de fecha inv\xE1lido (esperado YYYY-MM-DD)." });
      return;
    }
    const rawDate = parsedDate?.iso ?? (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
    const yyyy = parsedDate?.yyyy ?? (/* @__PURE__ */ new Date()).getFullYear();
    const season = safeString(req.body?.season, 80);
    const forceAngelus = req.body?.force === true;
    const isEaster = season === "Pascua" || season === "Tiempo Pascual";
    const angelusCacheKey = `${rawDate}|${isEaster ? "p" : "o"}`;
    if (!forceAngelus) {
      const cached = angelusCache.get(angelusCacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        res.setHeader("X-Cache", "HIT");
        res.json(cached.payload);
        return;
      }
    }
    res.setHeader("X-Cache", forceAngelus ? "BYPASS" : "MISS");
    try {
      const targetCompact = rawDate.replace(/-/g, "");
      const useLeoXiv = rawDate >= "2025-05-08" || yyyy >= 2026;
      const pontiffSlug = useLeoXiv ? "leo-xiv" : "francesco";
      const [mainIndexPage, papaRss] = await Promise.all([
        fetchSafePageHtml(`https://www.vatican.va/content/${pontiffSlug}/es/angelus/${yyyy}.index.html`, 4500),
        fetchSafePageHtml("https://www.vaticannews.va/es/papa.rss.xml", 4e3)
      ]);
      const rssPopeImages = papaRss.ok ? parseRssFeed(papaRss.html, 20).filter((a) => Boolean(a.imageUrl)) : [];
      const allIndexLinks = mainIndexPage.ok ? parseVaticanAngelusIndex(mainIndexPage.html) : [];
      if (isEaster && !allIndexLinks.some((l) => l.isReginaCaeli)) {
        const reginaPage = await fetchSafePageHtml(
          `https://www.vatican.va/content/${pontiffSlug}/es/regina_coeli/${yyyy}.index.html`,
          3e3
        );
        if (reginaPage.ok) {
          allIndexLinks.push(...parseVaticanAngelusIndex(reginaPage.html));
        }
      }
      if (allIndexLinks.length === 0 || allIndexLinks.every((l) => l.dateCompact > targetCompact)) {
        const prevYear = yyyy - 1;
        const prevPontiff = prevYear >= 2026 ? "leo-xiv" : "francesco";
        const prevIndex = await fetchSafePageHtml(
          `https://www.vatican.va/content/${prevPontiff}/es/angelus/${prevYear}.index.html`,
          3500
        );
        if (prevIndex.ok) {
          allIndexLinks.push(...parseVaticanAngelusIndex(prevIndex.html));
        }
      }
      const seenUrls = /* @__PURE__ */ new Set();
      const sortedLinks = allIndexLinks.filter((l) => {
        if (seenUrls.has(l.url)) return false;
        seenUrls.add(l.url);
        return true;
      }).sort((a, b) => b.dateCompact.localeCompare(a.dateCompact));
      const targetLinks = selectAngelusLinksForDate(
        sortedLinks,
        rawDate || (/* @__PURE__ */ new Date()).toISOString().slice(0, 10),
        3
      );
      if (targetLinks.length > 0) {
        const docResults = await Promise.all(
          targetLinks.map(async (link, idx) => {
            const docPage = await fetchSafePageHtml(link.url, 4e3);
            if (!docPage.ok) return null;
            const parsed2 = parseVaticanAngelusDocument(docPage.html, link.url, link.isReginaCaeli);
            if (!parsed2) return null;
            let imageUrl;
            if (parsed2.multimediaUrl) {
              const eventPage = await fetchSafePageHtml(parsed2.multimediaUrl, 3e3);
              if (eventPage.ok) {
                imageUrl = extractVaticanEventPhoto(eventPage.html);
              }
            }
            if (!imageUrl && rssPopeImages[idx]?.imageUrl) {
              imageUrl = rssPopeImages[idx].imageUrl;
            }
            if (!imageUrl && rssPopeImages[0]?.imageUrl) {
              imageUrl = rssPopeImages[0].imageUrl;
            }
            const isExactDateMatch = link.dateCompact === targetCompact;
            return {
              ...parsed2.entry,
              dateCompact: link.dateCompact,
              requestedDate: rawDate,
              isExactDateMatch,
              ...imageUrl ? {
                imageUrl,
                imageAlt: `${parsed2.entry.popeName} durante el ${parsed2.entry.isReginaCaeli ? "Regina Caeli" : "\xC1ngelus"} (${parsed2.entry.dateLabel})`
              } : {}
            };
          })
        );
        const validEntries = docResults.filter((e) => Boolean(e));
        if (validEntries.length > 0) {
          const payload = {
            entries: validEntries,
            citations: validEntries.map((e) => ({ url: e.sourceUrl, title: e.title })),
            requestedDate: rawDate,
            isExactDateMatch: Boolean(validEntries[0]?.isExactDateMatch)
          };
          boundedCacheSet(
            angelusCache,
            angelusCacheKey,
            { expiresAt: Date.now() + ANGELUS_CACHE_TTL_MS, payload },
            60
          );
          res.json(payload);
          return;
        }
      }
      const ai = getAiClient();
      if (!ai) {
        res.status(503).json({
          error: "No se pudo consultar el archivo del \xC1ngelus de la Santa Sede en este momento."
        });
        return;
      }
      const prompt = [
        `Busca en vatican.va y vaticannews.va/es el ${isEaster ? "Regina Caeli" : "\xC1ngelus"} del Papa m\xE1s cercano a ${rawDate || "hoy"}.`,
        `Responde \xDANICAMENTE con JSON v\xE1lido {"entries":[{"dateLabel":"...","liturgicalOccasion":"...","title":"...","popeName":"Papa Le\xF3n XIV","summaryBullets":["..."],"keyQuote":"...","prayerIntention":"...","sourceName":"Vatican News / Santa Sede","sourceUrl":"https://...","isReginaCaeli":${isEaster}}]}.`
      ].join("\n");
      const interaction = await withTimeout(
        ai.interactions.create({
          model: "gemini-3.5-flash-lite",
          input: prompt,
          tools: [{ type: "google_search" }],
          store: false
        }),
        14e3
      );
      if (!interaction) {
        res.status(504).json({
          error: "Tiempo de espera agotado al consultar el \xC1ngelus en fuentes oficiales."
        });
        return;
      }
      const citations = extractUrlCitations(
        interaction
      );
      const parsed = safeParseJson(interaction.output_text);
      if (!parsed?.entries?.length) {
        res.status(502).json({
          error: "No se pudo obtener una s\xEDntesis estructurada del \xC1ngelus en este intento."
        });
        return;
      }
      const entries = parsed.entries.map((item, idx) => {
        const fallbackUrl = sanitizeHttpUrl(
          citations[idx]?.url,
          "https://www.vaticannews.va/es/papa.html"
        );
        const fallbackPhoto = rssPopeImages[idx]?.imageUrl || rssPopeImages[0]?.imageUrl;
        return {
          id: `live-angelus-${idx}-${Date.now()}`,
          dateLabel: item.dateLabel || rawDate || "Reciente",
          liturgicalOccasion: item.liturgicalOccasion || "Plaza de San Pedro",
          title: item.title || "\xC1ngelus del Santo Padre",
          popeName: item.popeName || "Papa Le\xF3n XIV",
          summaryBullets: Array.isArray(item.summaryBullets) && item.summaryBullets.length > 0 ? item.summaryBullets : ["S\xEDntesis dominical consultada en fuentes oficiales del Vaticano."],
          keyQuote: item.keyQuote || "\xABLa Palabra de Dios ilumina el camino diario de la Iglesia.\xBB",
          prayerIntention: item.prayerIntention || "Por la paz en el mundo y las necesidades de la Iglesia.",
          sourceName: item.sourceName || "Vatican News (Espa\xF1ol)",
          sourceUrl: sanitizeHttpUrl(item.sourceUrl, fallbackUrl),
          isReginaCaeli: Boolean(item.isReginaCaeli ?? isEaster),
          ...fallbackPhoto ? { imageUrl: fallbackPhoto, imageAlt: item.title || "Santo Padre" } : {}
        };
      });
      res.json({ entries, citations });
    } catch (err) {
      console.error("[api/angelus]", err instanceof Error ? err.message : err);
      res.status(502).json({ error: "Error al consultar el \xC1ngelus en vivo." });
    }
  });
  router.get("/artwork/image", proxyRouteLimiter, async (req, res) => {
    const rawUrl = typeof req.query.url === "string" ? req.query.url : "";
    let parsed;
    try {
      parsed = new URL(rawUrl);
    } catch {
      res.status(400).send("URL inv\xE1lida");
      return;
    }
    const isAllowedArticUrl = (u) => u.protocol === "https:" && u.hostname === "www.artic.edu" && u.pathname.startsWith("/iiif/2/") && !u.username && !u.password;
    if (!isAllowedArticUrl(parsed)) {
      res.status(403).send("Origen de imagen no permitido");
      return;
    }
    try {
      let targetUrl = parsed.toString();
      let upstream = await fetch(targetUrl, {
        headers: { "User-Agent": "VerbumDaily/1.0" },
        redirect: "manual",
        signal: AbortSignal.timeout(8e3)
      });
      if (upstream.status >= 300 && upstream.status < 400) {
        const loc = upstream.headers.get("location");
        if (!loc) {
          res.status(502).send("Redirecci\xF3n inv\xE1lida de imagen");
          return;
        }
        const nextParsed = new URL(loc, targetUrl);
        if (!isAllowedArticUrl(nextParsed)) {
          res.status(403).send("Redirecci\xF3n de imagen no permitida");
          return;
        }
        targetUrl = nextParsed.toString();
        upstream = await fetch(targetUrl, {
          headers: { "User-Agent": "VerbumDaily/1.0" },
          redirect: "manual",
          signal: AbortSignal.timeout(8e3)
        });
      }
      const contentType = (upstream.headers.get("content-type") || "").split(";")[0].trim().toLowerCase();
      if (!upstream.ok || !ALLOWED_PROXY_IMAGE_MIMES.has(contentType)) {
        res.status(502).send("No se pudo cargar la imagen del museo");
        return;
      }
      const buf = await readLimitedBuffer(upstream, MAX_IMAGE_BYTES);
      if (!buf) {
        res.status(413).send("Imagen demasiado grande");
        return;
      }
      res.setHeader("Content-Type", contentType);
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "public, max-age=86400");
      res.send(buf);
    } catch {
      res.status(502).send("Error al obtener imagen del museo");
    }
  });
  router.post("/artwork", async (req, res) => {
    const parsedDate = parseValidIsoDate(req.body?.date);
    if (!parsedDate) {
      res.status(400).json({ error: "Debes indicar una fecha lit\xFArgica v\xE1lida (YYYY-MM-DD)." });
      return;
    }
    const date = parsedDate.iso;
    const celebrationTitle = safeString(req.body?.celebrationTitle, 200);
    const season = safeString(req.body?.season, 80);
    const weekdayName = safeString(req.body?.weekdayName, 30);
    const rawOffset = Number(req.body?.offset ?? 0);
    const numericOffset = Number.isFinite(rawOffset) ? Math.min(500, Math.max(0, Math.floor(rawOffset))) : 0;
    const forceArtwork = req.body?.force === true;
    const artworkCacheKey = `${date}|${numericOffset}|${season}`;
    if (!forceArtwork) {
      const cached = artworkCache.get(artworkCacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        res.setHeader("X-Cache", "HIT");
        res.json(cached.payload);
        return;
      }
    }
    res.setHeader("X-Cache", forceArtwork ? "BYPASS" : "MISS");
    const dateSeed = date.split("").reduce((acc, ch) => acc + ch.charCodeAt(0) * 17, 0);
    const themes = buildSacredSearchThemes(date, season, celebrationTitle, weekdayName);
    const activeTheme = themes[(dateSeed + numericOffset) % themes.length];
    const pageIndex = Math.floor(numericOffset / themes.length) + 1;
    const skipCount = Math.floor(numericOffset / themes.length) * 10;
    try {
      const [cmaList, articList, vamList, wikiList, sdcasonList, cathLibList] = await Promise.all([
        fetchClevelandCandidates(activeTheme, skipCount),
        fetchArticCandidates(activeTheme, pageIndex),
        fetchVamCandidates(activeTheme, pageIndex),
        fetchWikimediaSacredCandidates(activeTheme),
        fetchSdcasonCandidates(activeTheme),
        fetchCatholicLibraryCandidates(dateSeed + numericOffset)
      ]);
      const combined = [];
      const maxLen = Math.max(
        cathLibList.length,
        sdcasonList.length,
        cmaList.length,
        articList.length,
        wikiList.length,
        vamList.length
      );
      for (let i = 0; i < maxLen; i++) {
        if (cathLibList[i]) combined.push(cathLibList[i]);
        if (sdcasonList[i]) combined.push(sdcasonList[i]);
        if (cmaList[i]) combined.push(cmaList[i]);
        if (articList[i]) combined.push(articList[i]);
        if (wikiList[i]) combined.push(wikiList[i]);
        if (vamList[i]) combined.push(vamList[i]);
      }
      if (combined.length === 0) {
        res.status(404).json({ error: "No se encontraron obras disponibles para esa b\xFAsqueda." });
        return;
      }
      const chosen = combined[(dateSeed + numericOffset) % combined.length];
      const ai = getAiClient();
      if (ai) {
        try {
          const prompt = [
            `Traduce y redacta en espa\xF1ol culto y sobrio la ficha de esta obra de arte eclesial real de museo para un seminarista cat\xF3lico:`,
            `- Obra original: ${chosen.title}`,
            `- Autor/Escuela: ${chosen.artist}`,
            `- Museo / Fuente: ${chosen.museum}`,
            `- Fecha: ${chosen.year}`,
            `- T\xE9cnica: ${chosen.medium}`,
            `- Contexto museogr\xE1fico: ${chosen.description}`,
            `- Celebraci\xF3n lit\xFArgica del d\xEDa (${date}): ${celebrationTitle} (${season})`,
            `Entrega JSON estricto con: title, artist, museumOrSource, yearOrPeriod, styleAndTechnique (1 frase), iconography (1-2 frases sobre los s\xEDmbolos cristianos de la obra), liturgicalMeaning (1-2 frases conectando la obra con la oraci\xF3n del d\xEDa).`
          ].join("\n");
          const interaction = await withTimeout(
            ai.interactions.create({
              model: "gemini-3.5-flash-lite",
              input: prompt,
              store: false,
              response_format: {
                type: "text",
                mime_type: "application/json",
                schema: {
                  type: "object",
                  properties: {
                    title: { type: "string" },
                    artist: { type: "string" },
                    museumOrSource: { type: "string" },
                    yearOrPeriod: { type: "string" },
                    styleAndTechnique: { type: "string" },
                    iconography: { type: "string" },
                    liturgicalMeaning: { type: "string" }
                  },
                  required: [
                    "title",
                    "artist",
                    "museumOrSource",
                    "yearOrPeriod",
                    "styleAndTechnique",
                    "iconography",
                    "liturgicalMeaning"
                  ]
                }
              }
            }),
            13e3
          );
          const enriched = interaction ? safeParseJson(interaction.output_text) : null;
          if (enriched?.title) {
            const payload2 = {
              artwork: {
                id: `${chosen.id}-${date}-${numericOffset}`,
                imagePath: chosen.imageUrl,
                imageAlt: `Obra de arte eclesial: ${enriched.title} (${enriched.museumOrSource || chosen.museum})`,
                title: enriched.title,
                artist: enriched.artist || chosen.artist,
                museumOrSource: enriched.museumOrSource || chosen.museum,
                yearOrPeriod: enriched.yearOrPeriod || chosen.year,
                sourceUrl: chosen.sourceUrl,
                styleAndTechnique: enriched.styleAndTechnique || chosen.medium,
                iconography: enriched.iconography || chosen.description,
                liturgicalMeaning: enriched.liturgicalMeaning || `Contemplaci\xF3n est\xE9tica al servicio de la oraci\xF3n de ${celebrationTitle || season}.`
              }
            };
            boundedCacheSet(
              artworkCache,
              artworkCacheKey,
              { expiresAt: Date.now() + ARTWORK_CACHE_TTL_MS, payload: payload2 },
              120
            );
            res.json(payload2);
            return;
          }
        } catch {
        }
      }
      const fallbackTitleEs = translateCommonMuseumTermsToSpanish(chosen.title);
      const fallbackMediumEs = translateCommonMuseumTermsToSpanish(chosen.medium);
      const payload = {
        artwork: {
          id: `${chosen.id}-${date}-${numericOffset}`,
          imagePath: chosen.imageUrl,
          imageAlt: `Obra de arte eclesial: ${fallbackTitleEs} (${chosen.museum})`,
          title: fallbackTitleEs,
          artist: chosen.artist,
          museumOrSource: chosen.museum,
          yearOrPeriod: chosen.year,
          sourceUrl: chosen.sourceUrl,
          styleAndTechnique: fallbackMediumEs,
          iconography: `Obra sagrada conservada en ${chosen.museum} (${chosen.year}).`,
          liturgicalMeaning: `Obra sagrada consultada en ${chosen.museum} para iluminar la contemplaci\xF3n de ${celebrationTitle || season}.`
        }
      };
      boundedCacheSet(
        artworkCache,
        artworkCacheKey,
        { expiresAt: Date.now() + ARTWORK_CACHE_TTL_MS, payload },
        120
      );
      res.json(payload);
    } catch (err) {
      console.error("[api/artwork]", err instanceof Error ? err.message : err);
      res.status(502).json({ error: "Error al consultar acervos de museos." });
    }
  });
  router.post("/santoral", async (req, res) => {
    const parsedDate = parseValidIsoDate(req.body?.date);
    if (!parsedDate) {
      res.status(400).json({ error: "Formato de fecha inv\xE1lido o fuera de rango (esperado YYYY-MM-DD)." });
      return;
    }
    const rawDate = parsedDate.iso;
    const forceRefresh = req.body?.force === true;
    if (!forceRefresh) {
      const cached = santoralCache.get(rawDate);
      if (cached && cached.expiresAt > Date.now()) {
        res.setHeader("X-Cache", "HIT");
        res.json(cached.payload);
        return;
      }
      const existing = inFlightSantoral.get(rawDate);
      if (existing) {
        const shared = await existing;
        res.setHeader("X-Cache", "COALESCED");
        res.status(shared.status).json(shared.payload);
        return;
      }
    }
    res.setHeader("X-Cache", forceRefresh ? "BYPASS" : "MISS");
    const santoralDeferred = createDeferred();
    let santoralSettled = false;
    const settleSantoral = (status, payload) => {
      if (!santoralSettled) {
        santoralSettled = true;
        inFlightSantoral.delete(rawDate);
        santoralDeferred.resolve({ status, payload });
      }
    };
    if (!forceRefresh) {
      boundedCacheSet(inFlightSantoral, rawDate, santoralDeferred.promise, 60);
    }
    const yyyy = parsedDate.yyyyStr;
    const mm = parsedDate.mmStr;
    const dd = parsedDate.ddStr;
    const ddNum = parsedDate.dd;
    const MONTHS_ES_SLUG = [
      "enero",
      "febrero",
      "marzo",
      "abril",
      "mayo",
      "junio",
      "julio",
      "agosto",
      "septiembre",
      "octubre",
      "noviembre",
      "diciembre"
    ];
    const monthSlug = MONTHS_ES_SLUG[Math.max(0, Math.min(11, parsedDate.mm - 1))];
    const vaticanUrl = `https://www.vaticannews.va/es/santos/${mm}/${dd}.html`;
    const santopediaUrl = `https://www.santopedia.com/santoral/${ddNum}-de-${monthSlug}`;
    const catholicNetUrl = "https://www.es.catholic.net/rss/santoral.xml";
    const evangelizoUrl = `https://feed.evangelizo.org/v2/reader.php?date=${yyyy}${mm}${dd}&type=saint&lang=SP`;
    const fetchTextSafe = async (url, timeoutMs = 4800) => {
      try {
        const resp = await fetch(url, {
          headers: {
            "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36",
            Accept: "text/html,application/xml,application/xhtml+xml;q=0.9",
            "Accept-Language": "es-ES,es;q=0.9"
          },
          signal: AbortSignal.timeout(timeoutMs)
        });
        if (!resp.ok) return null;
        return await resp.text();
      } catch {
        return null;
      }
    };
    try {
      const [vaticanHtml, santopediaHtml, catholicNetXml, evangelizoHtml] = await Promise.all([
        fetchTextSafe(vaticanUrl, 5200),
        fetchTextSafe(santopediaUrl, 4800),
        fetchTextSafe(catholicNetUrl, 4200),
        fetchTextSafe(evangelizoUrl, 4500)
      ]);
      const vaticanSaints = vaticanHtml ? parseVaticanNewsSantoralList(vaticanHtml, rawDate, vaticanUrl) : [];
      const santopediaSaints = santopediaHtml ? parseSantopediaSantoralList(santopediaHtml, rawDate, santopediaUrl) : [];
      const nowIso = (/* @__PURE__ */ new Date()).toISOString().slice(0, 10);
      const isTodayMmDd = rawDate.slice(5) === nowIso.slice(5);
      const catholicNetSaints = catholicNetXml && isTodayMmDd ? parseCatholicNetSantoralRss(catholicNetXml, rawDate) : [];
      const evangelizoSaints = evangelizoHtml ? parseEvangelizoSaintsList(evangelizoHtml, rawDate, evangelizoUrl) : [];
      const detailTargets = vaticanSaints.map((saint, idx) => ({ saint, idx })).filter((item) => Boolean(item.saint.detailUrl)).slice(0, 3);
      await Promise.all(
        detailTargets.map(async ({ saint, idx }) => {
          try {
            const detailUrl = saint.detailUrl;
            const parsedUrl = new URL(detailUrl);
            if (parsedUrl.protocol !== "https:" || parsedUrl.hostname !== "www.vaticannews.va" || !parsedUrl.pathname.startsWith("/es/santos/")) {
              return;
            }
            const detailHtml = await fetchTextSafe(detailUrl, 3200);
            if (!detailHtml) return;
            const detail = parseVaticanNewsSaintDetail(detailHtml);
            if (detail.biographyParagraphs.length > 0) {
              vaticanSaints[idx] = {
                ...vaticanSaints[idx],
                biographyParagraphs: detail.biographyParagraphs,
                biography: detail.biographyParagraphs.join(" "),
                ...detail.spiritualQuote ? { spiritualQuote: detail.spiritualQuote } : {}
              };
            }
          } catch {
          }
        })
      );
      const strippedVatican = vaticanSaints.map(({ detailUrl: _omit, ...rest }) => rest);
      const mergedSaints = mergeSantoralLists(
        [],
        strippedVatican,
        santopediaSaints,
        catholicNetSaints,
        evangelizoSaints
      );
      if (mergedSaints.length === 0) {
        const notFoundBody = {
          error: "No se encontraron entradas del santoral para la fecha seleccionada."
        };
        settleSantoral(404, notFoundBody);
        res.status(404).json(notFoundBody);
        return;
      }
      if (!mergedSaints.some((s) => Boolean(s.imageUrl))) {
        const primaryTargets = mergedSaints.slice(0, 2);
        await Promise.all(
          primaryTargets.map(async (saint, idx) => {
            const portrait = await fetchSaintWikimediaPortrait(saint.name);
            if (portrait) {
              mergedSaints[idx] = {
                ...mergedSaints[idx],
                imageUrl: portrait.imageUrl,
                imageCaption: portrait.imageCaption
              };
            }
          })
        );
      }
      const activeSources = [
        { name: "Vatican News", url: vaticanUrl, count: strippedVatican.length },
        { name: "Santopedia", url: santopediaUrl, count: santopediaSaints.length },
        { name: "Catholic.net", url: "https://es.catholic.net/op/santoral/", count: catholicNetSaints.length },
        { name: "Evangelizo", url: "https://evangeliodeldia.org/", count: evangelizoSaints.length }
      ].filter((s) => s.count > 0);
      const payload = {
        date: rawDate,
        saints: mergedSaints,
        sourceName: activeSources.map((s) => s.name).join(" \xB7 ") || "Martirologio Romano",
        sourceUrl: activeSources[0]?.url || vaticanUrl,
        sources: activeSources
      };
      if (mergedSaints.length > 0) {
        boundedCacheSet(
          santoralCache,
          rawDate,
          { expiresAt: Date.now() + SANTORAL_CACHE_TTL_MS, payload },
          60
        );
      }
      settleSantoral(200, payload);
      res.json(payload);
    } catch (err) {
      console.error("[api/santoral]", err instanceof Error ? err.message : err);
      const errBody = { error: "Error al consultar el santoral del d\xEDa." };
      settleSantoral(502, errBody);
      res.status(502).json(errBody);
    } finally {
      settleSantoral(502, { error: "Error al consultar el santoral del d\xEDa." });
    }
  });
  const RITUAL_CATEGORY_SOURCES = [
    {
      category: "Libros y Rituales",
      url: "https://liturgiapapal.org/index.php/recursos-lit%C3%BArgicos/libros-lit%C3%BArgicos.html"
    },
    {
      category: "Sacramentos",
      url: "https://liturgiapapal.org/index.php/manual-de-liturgia/sacramentos.html"
    },
    {
      category: "Sacramentales",
      url: "https://liturgiapapal.org/index.php/manual-de-liturgia/sacramentales.html"
    },
    {
      category: "Liturgia Episcopal",
      url: "https://liturgiapapal.org/index.php/manual-de-liturgia/liturgia-episcopal.html"
    },
    {
      category: "Ritos del A\xF1o",
      url: "https://liturgiapapal.org/index.php/manual-de-liturgia/ritos-durante-el-a%C3%B1o.html"
    }
  ];
  let ritualCatalogCache = null;
  const ritualDetailCache = /* @__PURE__ */ new Map();
  const handleRitualesCatalog = async (_req, res) => {
    res.json({
      items: LITURGIA_PAPAL_RITUALS_SEED,
      sourceUrl: "https://liturgiapapal.org/"
    });
  };
  router.route("/rituales").get(handleRitualesCatalog).post(handleRitualesCatalog);
  router.post("/rituales/detail", async (req, res) => {
    const rawUrl = typeof req.body?.url === "string" ? req.body.url.trim() : "";
    const safeDirectPdf = isSafeLiturgiaPapalPdfUrl(rawUrl);
    const safeUrl = safeDirectPdf || isSafeLiturgiaPapalUrl(rawUrl);
    if (!safeUrl) {
      res.status(400).json({ error: "URL de ritual inv\xE1lida o fuera de liturgiapapal.org." });
      return;
    }
    const rawCategory = req.body?.category;
    const category = rawCategory === "Libros y Rituales" || rawCategory === "Sacramentos" || rawCategory === "Sacramentales" || rawCategory === "Liturgia Episcopal" || rawCategory === "Ritos del A\xF1o" ? rawCategory : "Sacramentos";
    const safeTitle = typeof req.body?.title === "string" ? req.body.title.trim().slice(0, 180) : void 0;
    const seeded = findSeedRitualDetail(safeUrl);
    if (seeded?.pdfAttachments?.length) {
      res.json({ ritual: seeded });
      return;
    }
    if (safeDirectPdf) {
      const title = safeTitle || "Documento original de Liturgia Papal";
      res.json({
        ritual: {
          id: `ritual-pdf-${Buffer.from(safeDirectPdf).toString("base64url").slice(0, 14)}`,
          title,
          category,
          url: safeDirectPdf,
          sourceName: "Liturgia Papal (liturgiapapal.org)",
          pdfAttachments: [{ title, url: safeDirectPdf }],
          sections: []
        }
      });
      return;
    }
    const safeSummary = typeof req.body?.summary === "string" ? req.body.summary.trim().slice(0, 500) : void 0;
    const resolveFallback = () => {
      const hasFullCuratedSeed = Boolean(
        LITURGIA_PAPAL_RITUAL_DETAILS_BY_URL[safeUrl] || findSeedRitualDetail(safeUrl)
      );
      const fallbackDetail = findSeedRitualDetail(safeUrl, {
        title: safeTitle || "Ritual de Liturgia Papal",
        category,
        summary: safeSummary
      });
      return {
        fallbackDetail,
        isSummaryOnly: !hasFullCuratedSeed
      };
    };
    try {
      const forceRitualRefresh = req.body?.force === true;
      const cached = !forceRitualRefresh ? ritualDetailCache.get(safeUrl) : void 0;
      if (cached && cached.expiresAt > Date.now()) {
        res.setHeader("X-Cache", "HIT");
        res.json({ ritual: cached.detail });
        return;
      }
      res.setHeader("X-Cache", forceRitualRefresh ? "BYPASS" : "MISS");
      const page = await fetchSafePageHtml(safeUrl, 8e3);
      if (page.ok) {
        const detail = parseLiturgiaPapalRitualArticle(page.html, safeUrl, category);
        if (detail) {
          const seedDetail = findSeedRitualDetail(safeUrl);
          const mergedDetail = !detail.pdfAttachments?.length && seedDetail?.pdfAttachments?.length ? { ...detail, pdfAttachments: seedDetail.pdfAttachments } : detail;
          boundedCacheSet(
            ritualDetailCache,
            safeUrl,
            {
              expiresAt: Date.now() + RITUAL_DETAIL_CACHE_TTL_MS,
              detail: mergedDetail
            },
            MAX_RITUAL_DETAIL_CACHE
          );
          res.json({ ritual: mergedDetail });
          return;
        }
      }
      const { fallbackDetail, isSummaryOnly } = resolveFallback();
      if (fallbackDetail) {
        res.json({
          ritual: fallbackDetail,
          fallback: true,
          isSummaryOnly
        });
        return;
      }
      res.status(502).json({ error: "No se pudo descargar el texto de este ritual." });
    } catch {
      const { fallbackDetail, isSummaryOnly } = resolveFallback();
      if (fallbackDetail) {
        res.json({
          ritual: fallbackDetail,
          fallback: true,
          isSummaryOnly
        });
        return;
      }
      res.status(502).json({ error: "Error al leer el ritual desde liturgiapapal.org." });
    }
  });
  router.get("/rituales/pdf", proxyRouteLimiter, async (req, res) => {
    const rawUrl = typeof req.query.url === "string" ? req.query.url.trim() : "";
    const safePdfUrl = isSafeLiturgiaPapalPdfUrl(rawUrl);
    if (!safePdfUrl) {
      res.status(400).json({ error: "URL de PDF inv\xE1lida o fuera de liturgiapapal.org." });
      return;
    }
    const requestedName = typeof req.query.filename === "string" ? req.query.filename.trim() : "";
    const fallbackName = (() => {
      try {
        const seg = new URL(safePdfUrl).pathname.split("/").pop() || "ritual-liturgia-papal.pdf";
        return decodeURIComponent(seg);
      } catch {
        return "ritual-liturgia-papal.pdf";
      }
    })();
    const cleanFileName = sanitizePdfFilename(requestedName || fallbackName, "ritual-liturgia-papal");
    try {
      const result = await fetchSafeLiturgiaPapalPdfBuffer(safePdfUrl, MAX_SINGLE_PDF_BYTES, 15e3);
      if (!result.ok) {
        const status = result.reason === "too_large" ? 413 : 502;
        const msg = result.reason === "redirect" ? "Redirecci\xF3n no permitida para el PDF original." : result.reason === "too_large" ? "El PDF original excede el tama\xF1o m\xE1ximo permitido." : result.reason === "invalid" ? "El archivo remoto no es un documento PDF v\xE1lido." : "No se pudo obtener el PDF original desde liturgiapapal.org.";
        res.status(status).json({ error: msg });
        return;
      }
      const inlineMode = req.query.inline === "1" || req.query.inline === "true";
      const encodedName = encodeURIComponent(`${cleanFileName}.pdf`);
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Length", String(result.buffer.byteLength));
      res.setHeader("Accept-Ranges", "none");
      res.setHeader(
        "Content-Disposition",
        `${inlineMode ? "inline" : "attachment"}; filename="${cleanFileName}.pdf"; filename*=UTF-8''${encodedName}`
      );
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "public, max-age=86400");
      res.send(result.buffer);
    } catch {
      res.status(502).json({
        error: "Tiempo de espera agotado al descargar el PDF original de liturgiapapal.org."
      });
    }
  });
  router.get("/rituales/pdf-bundle", proxyRouteLimiter, async (req, res) => {
    const rawUrls = typeof req.query.urls === "string" ? req.query.urls.trim() : "";
    const rawList = rawUrls.split(",").map((u) => u.trim()).filter(Boolean).slice(0, 10);
    const safeUrls = [];
    for (const candidate of rawList) {
      const safe = isSafeLiturgiaPapalPdfUrl(candidate);
      if (safe && !safeUrls.includes(safe)) {
        safeUrls.push(safe);
      }
    }
    if (safeUrls.length === 0) {
      res.status(400).json({ error: "No se proporcionaron URLs v\xE1lidas de PDFs de liturgiapapal.org." });
      return;
    }
    const requestedName = typeof req.query.filename === "string" ? req.query.filename.trim() : "";
    const cleanFileName = sanitizePdfFilename(requestedName, "ritual-liturgia-papal-original");
    try {
      const results = await Promise.all(
        safeUrls.map((url) => fetchSafeLiturgiaPapalPdfBuffer(url, MAX_SINGLE_PDF_BYTES, 15e3))
      );
      const validBuffers = [];
      let totalBytes = 0;
      for (const r of results) {
        if (!r.ok) continue;
        if (totalBytes + r.buffer.byteLength > MAX_BUNDLE_PDF_BYTES) break;
        totalBytes += r.buffer.byteLength;
        validBuffers.push(r.buffer);
      }
      if (validBuffers.length === 0) {
        res.status(502).json({
          error: "No se pudieron obtener los archivos PDF originales desde liturgiapapal.org."
        });
        return;
      }
      if (validBuffers.length === 1) {
        const encodedSingle = encodeURIComponent(`${cleanFileName}.pdf`);
        res.setHeader("Content-Type", "application/pdf");
        res.setHeader("Content-Length", String(validBuffers[0].byteLength));
        res.setHeader("Accept-Ranges", "none");
        res.setHeader(
          "Content-Disposition",
          `attachment; filename="${cleanFileName}.pdf"; filename*=UTF-8''${encodedSingle}`
        );
        res.setHeader("X-Content-Type-Options", "nosniff");
        res.setHeader("Cache-Control", "public, max-age=86400");
        res.send(validBuffers[0]);
        return;
      }
      const merged = await PDFDocument.create();
      for (const buf of validBuffers) {
        const srcDoc = await PDFDocument.load(buf, { ignoreEncryption: true });
        const copiedPages = await merged.copyPages(srcDoc, srcDoc.getPageIndices());
        for (const page of copiedPages) {
          merged.addPage(page);
        }
      }
      const mergedBytes = Buffer.from(await merged.save());
      const encodedMerged = encodeURIComponent(`${cleanFileName}.pdf`);
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Length", String(mergedBytes.byteLength));
      res.setHeader("Accept-Ranges", "none");
      res.setHeader(
        "Content-Disposition",
        `attachment; filename="${cleanFileName}.pdf"; filename*=UTF-8''${encodedMerged}`
      );
      res.setHeader("X-Content-Type-Options", "nosniff");
      res.setHeader("Cache-Control", "public, max-age=86400");
      res.send(mergedBytes);
    } catch {
      res.status(502).json({
        error: "No se pudo reunir el documento PDF original de liturgiapapal.org."
      });
    }
  });
  app2.use("/api", router);
  app2.use("/api", (_req, res) => {
    res.status(404).json({ error: "Ruta de API no encontrada." });
  });
  app2.use("/", router);
  app2.use(
    (err, req, res, next) => {
      if (res.headersSent) {
        next(err);
        return;
      }
      if (err?.type === "entity.parse.failed") {
        res.status(400).json({ error: "Cuerpo JSON inv\xE1lido en la solicitud." });
        return;
      }
      if (err?.type === "entity.too.large") {
        res.status(413).json({ error: "La solicitud excede el tama\xF1o m\xE1ximo permitido." });
        return;
      }
      console.error(`[api] ${req.method} ${req.path}`, err?.message || err);
      res.status(err?.status && err.status >= 400 && err.status < 600 ? err.status : 500).json({
        error: "Error interno del servidor."
      });
    }
  );
  return app2;
}
var app = createApiApp();
var apiApp_default = app;
export {
  createApiApp,
  apiApp_default as default
};
