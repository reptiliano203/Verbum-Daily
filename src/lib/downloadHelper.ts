import { jsPDF } from 'jspdf';
import type {
  DailyReadings,
  HourPreparation,
  LiturgicalDayInfo,
  LiveLiturgyHourResponse,
  MonicionesSet,
  RitualDetail,
} from '../types/liturgy';

export function escapeHtml(raw: string): string {
  return raw
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function sanitizeFilenameSlug(raw: string): string {
  const ascii = raw
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return ascii || 'verbum-daily-documento';
}

/**
 * Normalizes typography that standard PDF Latin-1 fonts (Times/Helvetica) do not support,
 * while preserving Spanish accents, ñ, ü, ¿, ¡, «, », ·, and —.
 */
export function sanitizePdfText(raw: string): string {
  return raw
    .replace(/[\u2018\u2019\u201A]/g, "'")
    .replace(/[\u201C\u201D\u201E]/g, '"')
    .replace(/\u2026/g, '...')
    .replace(/\u00a0/g, ' ')
    .replace(/[\u2013]/g, '-')
    .replace(/[\u2022]/g, '·')
    .replace(/\u200B/g, '')
    .replace(/[\u271D\u2720\u2629]/g, '+')
    .replace(/[^\x09\x0A\x0D\x20-\x7E\xA0-\xFF\u2014]/g, '');
}

const CRIMSON: [number, number, number] = [158, 28, 32]; // #9E1C20
const INK: [number, number, number] = [28, 24, 21]; // #1C1815
const MUTED: [number, number, number] = [90, 80, 70]; // #5A5046
const RULE: [number, number, number] = [223, 213, 195]; // #DFD5C3
const CREAM_BG: [number, number, number] = [243, 238, 227]; // #F3EEE3

class RitualPdfWriter {
  public readonly doc: jsPDF;
  private readonly pageWidth: number;
  private readonly pageHeight: number;
  private readonly marginX = 20;
  private readonly marginTop = 22;
  private readonly marginBottom = 20;
  private readonly contentWidth: number;
  private y: number;

  constructor(private readonly footerLabel: string) {
    this.doc = new jsPDF({
      orientation: 'portrait',
      unit: 'mm',
      format: 'a4',
      compress: true,
    });
    this.pageWidth = this.doc.internal.pageSize.getWidth();
    this.pageHeight = this.doc.internal.pageSize.getHeight();
    this.contentWidth = this.pageWidth - this.marginX * 2;
    this.y = this.marginTop;
    this.drawTopAccentBar();
  }

  private drawTopAccentBar() {
    this.doc.setFillColor(...CRIMSON);
    this.doc.rect(this.marginX, 12, this.contentWidth, 1.4, 'F');
  }

  private ensureSpace(neededMm: number) {
    if (this.y + neededMm > this.pageHeight - this.marginBottom) {
      this.doc.addPage();
      this.drawTopAccentBar();
      this.y = this.marginTop;
    }
  }

  public addHeader(eyebrow: string, title: string, meta: string, sourceUrl?: string) {
    this.doc.setFont('helvetica', 'bold');
    this.doc.setFontSize(8.5);
    this.doc.setTextColor(...CRIMSON);
    const eyebrowLines = this.doc.splitTextToSize(
      sanitizePdfText(eyebrow.toUpperCase()),
      this.contentWidth
    );
    this.doc.text(eyebrowLines, this.marginX, this.y);
    this.y += eyebrowLines.length * 4 + 2;

    this.doc.setFont('times', 'bold');
    this.doc.setFontSize(22);
    this.doc.setTextColor(...INK);
    const titleLines = this.doc.splitTextToSize(sanitizePdfText(title), this.contentWidth);
    this.doc.text(titleLines, this.marginX, this.y);
    this.y += titleLines.length * 8.2 + 1.5;

    this.doc.setFont('times', 'italic');
    this.doc.setFontSize(10);
    this.doc.setTextColor(...MUTED);
    const metaLines = this.doc.splitTextToSize(sanitizePdfText(meta), this.contentWidth);
    this.doc.text(metaLines, this.marginX, this.y);
    this.y += metaLines.length * 4.5;

    if (sourceUrl && /^https:\/\//i.test(sourceUrl)) {
      this.doc.setFont('helvetica', 'normal');
      this.doc.setFontSize(8.5);
      this.doc.setTextColor(...CRIMSON);
      const label = sanitizePdfText(`Fuente original: ${sourceUrl}`);
      const linkLines = this.doc.splitTextToSize(label, this.contentWidth);
      this.doc.textWithLink(linkLines[0], this.marginX, this.y, { url: sourceUrl });
      this.y += 4.5;
    }

    this.y += 2;
    this.doc.setDrawColor(...RULE);
    this.doc.setLineWidth(0.35);
    this.doc.line(this.marginX, this.y, this.marginX + this.contentWidth, this.y);
    this.y += 7;
  }

  public addRubricHeading(text: string) {
    this.ensureSpace(16);
    this.y += 3;
    this.doc.setDrawColor(...RULE);
    this.doc.setLineWidth(0.2);
    this.doc.line(this.marginX, this.y - 3, this.marginX + this.contentWidth, this.y - 3);

    this.doc.setFont('times', 'bold');
    this.doc.setFontSize(13.5);
    this.doc.setTextColor(...CRIMSON);
    const lines = this.doc.splitTextToSize(sanitizePdfText(text), this.contentWidth);
    this.ensureSpace(lines.length * 5.8 + 4);
    this.doc.text(lines, this.marginX, this.y);
    this.y += lines.length * 5.8 + 2.5;
  }

  public addSubHeading(text: string) {
    this.ensureSpace(10);
    this.y += 2;
    this.doc.setFont('helvetica', 'bold');
    this.doc.setFontSize(9.5);
    this.doc.setTextColor(...CRIMSON);
    const lines = this.doc.splitTextToSize(sanitizePdfText(text), this.contentWidth);
    this.doc.text(lines, this.marginX, this.y);
    this.y += lines.length * 4.5 + 1.8;
  }

  public addParagraph(
    text: string,
    opts?: { italic?: boolean; muted?: boolean; fontSize?: number; spaceAfter?: number }
  ) {
    const fontSize = opts?.fontSize ?? 11;
    const lineHeight = fontSize * 0.48;
    const style = opts?.italic ? 'italic' : 'normal';
    const clean = sanitizePdfText(text);
    const rawLines = clean.split('\n');

    this.doc.setFont('times', style);
    this.doc.setFontSize(fontSize);
    this.doc.setTextColor(...(opts?.muted ? MUTED : INK));

    for (const segment of rawLines) {
      if (!segment.trim()) {
        this.y += lineHeight * 0.5;
        continue;
      }
      const wrapped = this.doc.splitTextToSize(segment, this.contentWidth);
      for (const line of wrapped) {
        this.ensureSpace(lineHeight + 1);
        this.doc.text(line, this.marginX, this.y);
        this.y += lineHeight;
      }
    }
    this.y += opts?.spaceAfter ?? 2.8;
  }

  public addLabeledParagraph(label: string, text: string, italic = false) {
    const fontSize = 11;
    const lineHeight = fontSize * 0.48;
    const safeLabel = sanitizePdfText(`${label} `);
    const safeText = sanitizePdfText(text);

    this.ensureSpace(lineHeight + 2);
    this.doc.setFont('times', 'bold');
    this.doc.setFontSize(fontSize);
    const labelWidth = this.doc.getTextWidth(safeLabel);

    this.doc.setFont('times', italic ? 'italic' : 'normal');
    const firstLineAvail = Math.max(20, this.contentWidth - labelWidth);
    const firstWrapped = this.doc.splitTextToSize(safeText, firstLineAvail);
    const firstLine = firstWrapped[0] ?? '';

    this.doc.setFont('times', 'bold');
    this.doc.setTextColor(...CRIMSON);
    this.doc.text(safeLabel, this.marginX, this.y);

    this.doc.setFont('times', italic ? 'italic' : 'normal');
    this.doc.setTextColor(...INK);
    this.doc.text(firstLine, this.marginX + labelWidth, this.y);
    this.y += lineHeight;

    const rest = safeText.slice(firstLine.length).trimStart();
    if (rest) {
      const restLines = this.doc.splitTextToSize(rest, this.contentWidth);
      for (const line of restLines) {
        this.ensureSpace(lineHeight + 1);
        this.doc.text(line, this.marginX, this.y);
        this.y += lineHeight;
      }
    }
    this.y += 2.6;
  }

  public addAntiphonBox(label: string, lines: string[]) {
    const padX = 4;
    const padY = 3.5;
    const fontSize = 10.2;
    const lineHeight = fontSize * 0.47;
    const innerWidth = this.contentWidth - padX * 2;

    this.doc.setFont('times', 'normal');
    this.doc.setFontSize(fontSize);

    const expanded: string[] = [];
    for (const raw of lines) {
      const clean = sanitizePdfText(raw);
      expanded.push(...this.doc.splitTextToSize(clean, innerWidth));
    }

    const boxHeight = padY * 2 + lineHeight + expanded.length * lineHeight;
    this.ensureSpace(boxHeight + 4);

    this.doc.setFillColor(...CREAM_BG);
    this.doc.setDrawColor(...RULE);
    this.doc.setLineWidth(0.25);
    this.doc.rect(this.marginX, this.y, this.contentWidth, boxHeight, 'FD');

    let cy = this.y + padY + 3.2;
    this.doc.setFont('helvetica', 'bold');
    this.doc.setFontSize(8.2);
    this.doc.setTextColor(...CRIMSON);
    this.doc.text(sanitizePdfText(label.toUpperCase()), this.marginX + padX, cy);
    cy += lineHeight;

    this.doc.setFont('times', 'normal');
    this.doc.setFontSize(fontSize);
    this.doc.setTextColor(...INK);
    for (const line of expanded) {
      this.doc.text(line, this.marginX + padX, cy);
      cy += lineHeight;
    }

    this.y += boxHeight + 4;
  }

  public finalize(): jsPDF {
    const totalPages = this.doc.getNumberOfPages();
    for (let p = 1; p <= totalPages; p++) {
      this.doc.setPage(p);
      this.doc.setDrawColor(...RULE);
      this.doc.setLineWidth(0.2);
      this.doc.line(
        this.marginX,
        this.pageHeight - 14,
        this.marginX + this.contentWidth,
        this.pageHeight - 14
      );
      this.doc.setFont('helvetica', 'normal');
      this.doc.setFontSize(7.8);
      this.doc.setTextColor(...MUTED);
      this.doc.text(sanitizePdfText(this.footerLabel), this.marginX, this.pageHeight - 9.5);
      this.doc.text(
        `Página ${p} de ${totalPages}`,
        this.marginX + this.contentWidth,
        this.pageHeight - 9.5,
        { align: 'right' }
      );
    }
    return this.doc;
  }
}

export function buildRitualPdf(detail: RitualDetail): jsPDF {
  const pdf = new RitualPdfWriter(`Verbum Daily · Rituale Romanum · ${detail.sourceName}`);
  pdf.addHeader(
    `Verbum Daily · Rituale Romanum · ${detail.category}`,
    detail.title,
    `Edición tomada de ${detail.sourceName}`,
    detail.url
  );

  for (const section of detail.sections) {
    if (section.rubricHeading) {
      pdf.addRubricHeading(section.rubricHeading);
    }
    for (const para of section.paragraphs) {
      const match = /^(\d{1,3}\.|[a-z]\)|V\/\.|R\/\.)\s*(.*)$/i.exec(para);
      if (match) {
        pdf.addLabeledParagraph(match[1], match[2]);
      } else {
        pdf.addParagraph(para);
      }
    }
  }

  return pdf.finalize();
}

export function buildRitualPdfBlob(detail: RitualDetail): Blob {
  return buildRitualPdf(detail).output('blob');
}

export function buildLiturgyHourPdf(
  day: LiturgicalDayInfo,
  rankLabel: string,
  hourPrep: HourPreparation,
  customPreces: string[],
  customNotes: string
): jsPDF {
  const pdf = new RitualPdfWriter(`Verbum Daily · Liturgia de las Horas · ${day.formattedDate}`);
  pdf.addHeader(
    `Verbum Daily · Liturgia de las Horas · ${day.formattedDate}`,
    `${hourPrep.hourLabel} — ${day.celebrationTitle}`,
    `${rankLabel} · Semana ${day.psalterWeek} del Salterio · Color ${day.color}`
  );

  pdf.addRubricHeading('Invocación Inicial');
  pdf.addParagraph(hourPrep.openingVerse);

  if (hourPrep.invitatory) {
    pdf.addRubricHeading(`Invitatorio — ${hourPrep.invitatory.psalmTitle}`);
    pdf.addAntiphonBox('Antífona', [hourPrep.invitatory.antiphon]);
    for (const stanza of hourPrep.invitatory.stanzas) {
      pdf.addParagraph(stanza, { spaceAfter: 3 });
    }
    pdf.addParagraph(`Antífona: ${hourPrep.invitatory.antiphon}`, { italic: true, muted: true });
  }

  pdf.addRubricHeading(`Himno — ${hourPrep.hymn.title}`);
  for (const stanza of hourPrep.hymn.stanzas) {
    pdf.addParagraph(stanza, { italic: true, spaceAfter: 3 });
  }

  pdf.addRubricHeading('Salmodia y Antífonas');
  hourPrep.psalms.forEach((psalm, idx) => {
    pdf.addSubHeading(`${idx + 1}. ${psalm.reference} — ${psalm.title} (${psalm.tone})`);
    pdf.addAntiphonBox(`Antífona ${idx + 1}`, [psalm.antiphon]);
    for (const stanza of psalm.stanzas) {
      pdf.addParagraph(stanza, { spaceAfter: 2.8 });
    }
    pdf.addParagraph(psalm.doxology, { italic: true, muted: true, fontSize: 10.2 });
    pdf.addParagraph(`Antífona: ${psalm.antiphon}`, { italic: true, muted: true, fontSize: 10.2 });
  });

  pdf.addRubricHeading(`${hourPrep.shortReading.label} (${hourPrep.shortReading.citation})`);
  for (const para of hourPrep.shortReading.paragraphs) {
    pdf.addParagraph(para);
  }
  pdf.addAntiphonBox('Responsorio', hourPrep.shortReading.responsory);

  if (hourPrep.patristicReading) {
    pdf.addRubricHeading(`Segunda Lectura — ${hourPrep.patristicReading.title}`);
    pdf.addParagraph(`${hourPrep.patristicReading.author} · ${hourPrep.patristicReading.work}`, {
      italic: true,
      muted: true,
      fontSize: 10,
    });
    for (const para of hourPrep.patristicReading.paragraphs) {
      pdf.addParagraph(para);
    }
    pdf.addAntiphonBox('Responsorio', hourPrep.patristicReading.responsory);
  }

  if (hourPrep.teDeum) {
    pdf.addRubricHeading(`Himno — ${hourPrep.teDeum.title}`);
    for (const stanza of hourPrep.teDeum.stanzas) {
      pdf.addParagraph(stanza, { spaceAfter: 2.8 });
    }
  }

  if (hourPrep.canticle) {
    pdf.addRubricHeading(`${hourPrep.canticle.name} (${hourPrep.canticle.reference})`);
    pdf.addAntiphonBox('Antífona propia', [hourPrep.canticle.antiphon]);
    for (const stanza of hourPrep.canticle.stanzas) {
      pdf.addParagraph(stanza, { spaceAfter: 2.8 });
    }
    pdf.addParagraph(hourPrep.canticle.doxology, { italic: true, muted: true, fontSize: 10.2 });
    pdf.addParagraph(`Antífona: ${hourPrep.canticle.antiphon}`, {
      italic: true,
      muted: true,
      fontSize: 10.2,
    });
  }

  pdf.addRubricHeading('Preces Comunitarias');
  pdf.addParagraph(hourPrep.preces.intro);
  pdf.addLabeledParagraph('R/.', hourPrep.preces.response, true);
  customPreces.forEach((prex, idx) => {
    pdf.addLabeledParagraph(`${String(idx + 1).padStart(2, '0')}.`, prex);
  });

  if (hourPrep.lordsPrayer) {
    pdf.addSubHeading('Padre Nuestro');
    for (const line of hourPrep.lordsPrayer) {
      pdf.addParagraph(line, { spaceAfter: 1.5 });
    }
  }

  pdf.addRubricHeading('Oración Conclusiva (Eucología CEM)');
  pdf.addParagraph(hourPrep.concludingPrayer);

  if (hourPrep.marianAntiphon) {
    pdf.addRubricHeading(`Antífona Mariana — ${hourPrep.marianAntiphon.title}`);
    pdf.addParagraph(hourPrep.marianAntiphon.text, { italic: true });
  }

  if (customNotes.trim()) {
    pdf.addRubricHeading('Notas Pastorales');
    pdf.addParagraph(customNotes.trim());
  }

  return pdf.finalize();
}

export function buildLiturgyHourPdfBlob(
  day: LiturgicalDayInfo,
  rankLabel: string,
  hourPrep: HourPreparation,
  customPreces: string[],
  customNotes: string
): Blob {
  return buildLiturgyHourPdf(day, rankLabel, hourPrep, customPreces, customNotes).output('blob');
}

export function buildLiveLiturgyHourPdf(
  day: LiturgicalDayInfo,
  rankLabel: string,
  liveData: LiveLiturgyHourResponse,
  customNotes: string
): jsPDF {
  const pdf = new RitualPdfWriter(
    `Verbum Daily · ${liveData.sourceName} · ${day.formattedDate}`
  );
  pdf.addHeader(
    `Verbum Daily · Liturgia de las Horas · ${liveData.sourceName}`,
    `${liveData.hourLabel} — ${day.celebrationTitle}`,
    `${rankLabel} · ${day.formattedDate} · ${liveData.dayTitle || `Semana ${day.psalterWeek}`}`,
    liveData.sourceUrl
  );

  for (const section of liveData.sections) {
    if (section.rubricHeading) {
      pdf.addRubricHeading(section.rubricHeading);
    }
    for (const line of section.lines) {
      if (!line.text) {
        pdf.addParagraph('', { spaceAfter: 1.8 });
        continue;
      }
      if (line.rubricPrefix) {
        pdf.addLabeledParagraph(line.rubricPrefix, line.text);
      } else if (line.isRubric) {
        pdf.addParagraph(line.text, { italic: true, muted: true, fontSize: 10, spaceAfter: 1.6 });
      } else {
        pdf.addParagraph(line.text, { spaceAfter: 1.4 });
      }
    }
  }

  if (customNotes.trim()) {
    pdf.addRubricHeading('Notas Pastorales');
    pdf.addParagraph(customNotes.trim());
  }

  return pdf.finalize();
}

export function buildLiveLiturgyHourPdfBlob(
  day: LiturgicalDayInfo,
  rankLabel: string,
  liveData: LiveLiturgyHourResponse,
  customNotes: string
): Blob {
  return buildLiveLiturgyHourPdf(day, rankLabel, liveData, customNotes).output('blob');
}

export function buildMonicionesPdf(
  day: LiturgicalDayInfo,
  moniciones: MonicionesSet
): jsPDF {
  const pdf = new RitualPdfWriter(`Verbum Daily · Moniciones · ${day.formattedDate}`);
  pdf.addHeader(
    `Verbum Daily · Servicio del Ambón · ${day.formattedDate}`,
    `Moniciones — ${moniciones.occasion}`,
    `${day.celebrationTitle} · ${day.season} · Color ${day.color}`
  );

  pdf.addRubricHeading('1. Monición de Entrada');
  pdf.addParagraph(moniciones.entrada, { fontSize: 12, spaceAfter: 5 });

  pdf.addRubricHeading('2. Monición a las Lecturas');
  pdf.addParagraph(moniciones.lecturas, { fontSize: 12, spaceAfter: 5 });

  pdf.addRubricHeading('3. Monición al Evangelio');
  pdf.addParagraph(moniciones.evangelio, { fontSize: 12, spaceAfter: 5 });

  if (moniciones.rubricTip?.trim()) {
    pdf.addAntiphonBox('Nota de rúbrica pastoral', [moniciones.rubricTip.trim()]);
  }

  return pdf.finalize();
}

export function buildMonicionesPdfBlob(
  day: LiturgicalDayInfo,
  moniciones: MonicionesSet
): Blob {
  return buildMonicionesPdf(day, moniciones).output('blob');
}

export interface ReadingsPdfOptions {
  includePrimera?: boolean;
  includeSalmo?: boolean;
  includeSegunda?: boolean;
  includeEvangelio?: boolean;
  sourceName?: string;
  sourceUrl?: string;
}

export function buildReadingsPdf(
  day: LiturgicalDayInfo,
  readings: DailyReadings,
  opts?: ReadingsPdfOptions
): jsPDF {
  const includePrimera = opts?.includePrimera ?? true;
  const includeSalmo = opts?.includeSalmo ?? true;
  const includeSegunda = opts?.includeSegunda ?? true;
  const includeEvangelio = opts?.includeEvangelio ?? true;
  const sourceLabel = opts?.sourceName || readings.sourceName || 'Leccionario';
  const sourceUrl = opts?.sourceUrl || readings.sourceUrl;

  const pdf = new RitualPdfWriter(
    `Verbum Daily · Lecturas del día · ${day.formattedDate}`
  );
  pdf.addHeader(
    `Verbum Daily · Lecturas · ${sourceLabel}`,
    day.celebrationTitle,
    `${day.formattedDate} · ${day.season} · ${readings.optionLabel}`,
    sourceUrl
  );

  if (includePrimera && readings.primeraLectura) {
    pdf.addRubricHeading(
      `${readings.primeraLectura.label} (${readings.primeraLectura.citation})`
    );
    if (
      readings.primeraLectura.title &&
      readings.primeraLectura.title.trim().toLowerCase() !==
        readings.primeraLectura.citation.trim().toLowerCase()
    ) {
      pdf.addParagraph(readings.primeraLectura.title, {
        italic: true,
        muted: true,
        fontSize: 10.5,
        spaceAfter: 2.2,
      });
    }
    for (const para of readings.primeraLectura.paragraphs) {
      pdf.addParagraph(para, { fontSize: 11.2, spaceAfter: 2.6 });
    }
  }

  if (includeSalmo && readings.salmoResponsorial) {
    pdf.addRubricHeading(
      `${readings.salmoResponsorial.label} (${readings.salmoResponsorial.citation})`
    );
    if (readings.salmoResponsorial.response) {
      pdf.addAntiphonBox('Respuesta', [readings.salmoResponsorial.response]);
    }
    const psalmBlocks =
      readings.salmoResponsorial.stanzas && readings.salmoResponsorial.stanzas.length > 0
        ? readings.salmoResponsorial.stanzas
        : readings.salmoResponsorial.paragraphs;
    for (const block of psalmBlocks) {
      pdf.addParagraph(block, { fontSize: 11, spaceAfter: 2.8 });
    }
  }

  if (includeSegunda && readings.segundaLectura) {
    pdf.addRubricHeading(
      `${readings.segundaLectura.label} (${readings.segundaLectura.citation})`
    );
    if (
      readings.segundaLectura.title &&
      readings.segundaLectura.title.trim().toLowerCase() !==
        readings.segundaLectura.citation.trim().toLowerCase()
    ) {
      pdf.addParagraph(readings.segundaLectura.title, {
        italic: true,
        muted: true,
        fontSize: 10.5,
        spaceAfter: 2.2,
      });
    }
    for (const para of readings.segundaLectura.paragraphs) {
      pdf.addParagraph(para, { fontSize: 11.2, spaceAfter: 2.6 });
    }
  }

  if (includeEvangelio && readings.evangelio) {
    if (readings.aclamacion?.trim()) {
      pdf.addAntiphonBox('Aclamación antes del Evangelio', [readings.aclamacion.trim()]);
    }
    pdf.addRubricHeading(`${readings.evangelio.label} (${readings.evangelio.citation})`);
    if (
      readings.evangelio.title &&
      readings.evangelio.title.trim().toLowerCase() !==
        readings.evangelio.citation.trim().toLowerCase()
    ) {
      pdf.addParagraph(readings.evangelio.title, {
        italic: true,
        muted: true,
        fontSize: 10.5,
        spaceAfter: 2.2,
      });
    }
    for (const para of readings.evangelio.paragraphs) {
      pdf.addParagraph(para, { fontSize: 11.2, spaceAfter: 2.6 });
    }
  }

  if (
    readings.sourceReflectionParagraphs &&
    readings.sourceReflectionParagraphs.length > 0
  ) {
    pdf.addRubricHeading(
      readings.sourceReflectionTitle
        ? `Comentario — ${readings.sourceReflectionTitle}`
        : 'Comentario'
    );
    if (readings.sourceReflectionAuthor) {
      pdf.addParagraph(readings.sourceReflectionAuthor, {
        italic: true,
        muted: true,
        fontSize: 10,
        spaceAfter: 2,
      });
    }
    for (const para of readings.sourceReflectionParagraphs) {
      pdf.addParagraph(para, { muted: true, fontSize: 10.5, spaceAfter: 2.4 });
    }
  }

  return pdf.finalize();
}

export function buildReadingsPdfBlob(
  day: LiturgicalDayInfo,
  readings: DailyReadings,
  opts?: ReadingsPdfOptions
): Blob {
  return buildReadingsPdf(day, readings, opts).output('blob');
}

export function buildRitualOriginalPdfProxyUrl(pdfUrl: string, title?: string): string {
  const params = new URLSearchParams({ url: pdfUrl });
  if (title) {
    params.set('filename', sanitizeFilenameSlug(title));
  }
  return `/api/rituales/pdf?${params.toString()}`;
}

export function buildRitualOriginalPdfPreviewUrl(pdfUrl: string): string {
  const params = new URLSearchParams({ url: pdfUrl, inline: '1' });
  return `/api/rituales/pdf?${params.toString()}`;
}

export function buildRitualOriginalPdfBundleProxyUrl(pdfUrls: string[], title?: string): string {
  const params = new URLSearchParams({ urls: pdfUrls.join(',') });
  if (title) {
    params.set('filename', sanitizeFilenameSlug(title));
  }
  return `/api/rituales/pdf-bundle?${params.toString()}`;
}

export function triggerBlobDownload(filename: string, blob: Blob): boolean {
  try {
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = filename;
    link.rel = 'noopener';
    link.style.display = 'none';
    document.body.appendChild(link);
    link.click();
    link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
    return true;
  } catch {
    return false;
  }
}

async function fetchVerifiedOriginalPdfBytes(pdfUrl: string, slug: string): Promise<Uint8Array> {
  const proxyUrl = buildRitualOriginalPdfProxyUrl(pdfUrl, slug);
  const res = await fetch(proxyUrl, {
    credentials: 'same-origin',
    cache: 'default',
  });
  if (!res.ok) {
    let serverMsg = '';
    try {
      const data = (await res.json()) as { error?: string };
      if (data?.error) serverMsg = data.error;
    } catch {
      // ignore non-JSON error body
    }
    throw new Error(serverMsg || 'No se pudo descargar el PDF original.');
  }
  const ab = await res.arrayBuffer();
  const bytes = new Uint8Array(ab);
  if (bytes.byteLength < 100) {
    throw new Error('El PDF recibido está vacío.');
  }
  const isPdfHeader =
    bytes[0] === 0x25 && // %
    bytes[1] === 0x50 && // P
    bytes[2] === 0x44 && // D
    bytes[3] === 0x46 && // F
    bytes[4] === 0x2d; // -
  if (!isPdfHeader) {
    throw new Error('El archivo recibido no es un PDF válido.');
  }
  return bytes;
}

export async function downloadOriginalRitualPdf(
  pdfUrl: string,
  filenameBase: string
): Promise<{ ok: true } | { ok: false; error: string }> {
  const slug = sanitizeFilenameSlug(filenameBase);
  try {
    const bytes = await fetchVerifiedOriginalPdfBytes(pdfUrl, slug);
    const pdfBuffer = bytes.slice().buffer;
    const blob = new Blob([pdfBuffer], { type: 'application/pdf' });
    const started = triggerBlobDownload(`${slug}.pdf`, blob);
    if (!started) {
      return { ok: false, error: 'El navegador bloqueó la descarga automática.' };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'No se pudo descargar el PDF original.',
    };
  }
}

export async function downloadMergedRitualPdfBundle(
  attachments: Array<{ title: string; url: string }>,
  title: string,
  onProgress?: (done: number, total: number) => void
): Promise<{ ok: true } | { ok: false; error: string }> {
  const slug = sanitizeFilenameSlug(title);
  if (!attachments.length) {
    return { ok: false, error: 'Este ritual no tiene archivos PDF adjuntos.' };
  }
  if (attachments.length === 1) {
    return downloadOriginalRitualPdf(attachments[0].url, title);
  }
  try {
    const { PDFDocument } = await import('pdf-lib');
    const merged = await PDFDocument.create();
    const total = attachments.length;
    onProgress?.(0, total);

    for (let i = 0; i < total; i++) {
      const att = attachments[i];
      const partSlug = sanitizeFilenameSlug(`${title}-${att.title}`);
      const bytes = await fetchVerifiedOriginalPdfBytes(att.url, partSlug);
      const srcDoc = await PDFDocument.load(bytes, { ignoreEncryption: true });
      const copiedPages = await merged.copyPages(srcDoc, srcDoc.getPageIndices());
      for (const page of copiedPages) {
        merged.addPage(page);
      }
      onProgress?.(i + 1, total);
    }

    const mergedBytes = await merged.save();
    const mergedBuffer = mergedBytes.slice().buffer;
    const blob = new Blob([mergedBuffer], { type: 'application/pdf' });
    const started = triggerBlobDownload(`${slug}.pdf`, blob);
    if (!started) {
      return { ok: false, error: 'El navegador bloqueó la descarga automática.' };
    }
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : 'No se pudo unir el PDF original.',
    };
  }
}

const RITUAL_CSS = `
  body {
    margin: 0;
    padding: 32px 16px;
    background: #F6F2EA;
    color: #1C1815;
    font-family: Georgia, "EB Garamond", "Times New Roman", serif;
    line-height: 1.7;
  }
  .sheet {
    max-width: 780px;
    margin: 0 auto;
    background: #FCFBF7;
    border: 1px solid #DFD5C3;
    border-top: 4px solid #9E1C20;
    padding: 40px 44px;
  }
  .eyebrow {
    font-size: 11px;
    letter-spacing: 0.14em;
    text-transform: uppercase;
    color: #9E1C20;
    font-weight: 700;
    margin: 0 0 8px 0;
  }
  h1 {
    margin: 0 0 8px 0;
    font-size: 30px;
    line-height: 1.2;
    color: #1C1815;
  }
  .meta {
    margin: 0 0 24px 0;
    padding-bottom: 16px;
    border-bottom: 1px solid #DFD5C3;
    font-size: 14px;
    color: #5A5046;
  }
  h2.rubric {
    margin: 28px 0 12px 0;
    padding-top: 12px;
    border-top: 1px solid #ECE4D4;
    font-size: 20px;
    color: #9E1C20;
  }
  h3.sub {
    margin: 18px 0 8px 0;
    font-size: 13px;
    letter-spacing: 0.1em;
    text-transform: uppercase;
    color: #9E1C20;
  }
  p {
    margin: 0 0 12px 0;
    font-size: 17px;
  }
  .num {
    color: #9E1C20;
    font-weight: 700;
    margin-right: 6px;
  }
  .antiphon {
    background: #F3EEE3;
    border: 1px solid #DFD5C3;
    padding: 10px 14px;
    margin: 10px 0 14px 0;
    font-size: 15px;
  }
  .stanza {
    white-space: pre-line;
  }
  .italic {
    font-style: italic;
    color: #5A5046;
  }
  .footer {
    margin-top: 32px;
    padding-top: 14px;
    border-top: 1px solid #DFD5C3;
    font-size: 12px;
    color: #5A5046;
  }
  @media print {
    body { background: #ffffff; padding: 0; }
    .sheet { border: none; border-top: 3px solid #9E1C20; padding: 0; }
  }
`;

export function buildRitualDownloadHtml(detail: RitualDetail): string {
  const sectionsHtml = detail.sections
    .map((sec) => {
      const heading = sec.rubricHeading
        ? `<h2 class="rubric">${escapeHtml(sec.rubricHeading)}</h2>`
        : '';
      const paragraphs = sec.paragraphs
        .map((para) => {
          const match = /^(\d{1,3}\.|[a-z]\)|V\/\.|R\/\.)\s*(.*)$/i.exec(para);
          if (match) {
            return `<p><span class="num">${escapeHtml(match[1])}</span>${escapeHtml(match[2])}</p>`;
          }
          return `<p>${escapeHtml(para)}</p>`;
        })
        .join('\n');
      return `${heading}\n${paragraphs}`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(detail.title)} — Verbum Daily</title>
  <style>${RITUAL_CSS}</style>
</head>
<body>
  <main class="sheet">
    <p class="eyebrow">Verbum Daily · Rituale Romanum · ${escapeHtml(detail.category)}</p>
    <h1>${escapeHtml(detail.title)}</h1>
    <p class="meta">Fuente: ${escapeHtml(detail.sourceName)} · ${escapeHtml(detail.url)}</p>
    ${sectionsHtml}
    <p class="footer">Descargado desde Verbum Daily — Edición de estudio litúrgico.</p>
  </main>
</body>
</html>`;
}

export function buildLiturgyHourDownloadHtml(
  day: LiturgicalDayInfo,
  rankLabel: string,
  hourPrep: HourPreparation,
  customPreces: string[],
  customNotes: string
): string {
  const parts: string[] = [];

  parts.push(`<h2 class="rubric">Invocación Inicial</h2>`);
  parts.push(`<p class="stanza">${escapeHtml(hourPrep.openingVerse)}</p>`);

  if (hourPrep.invitatory) {
    parts.push(`<h2 class="rubric">Invitatorio — ${escapeHtml(hourPrep.invitatory.psalmTitle)}</h2>`);
    parts.push(`<div class="antiphon"><span class="num">Antífona:</span>${escapeHtml(hourPrep.invitatory.antiphon)}</div>`);
    for (const s of hourPrep.invitatory.stanzas) {
      parts.push(`<p class="stanza">${escapeHtml(s)}</p>`);
    }
    parts.push(`<p class="italic">Antífona: ${escapeHtml(hourPrep.invitatory.antiphon)}</p>`);
  }

  parts.push(`<h2 class="rubric">Himno — ${escapeHtml(hourPrep.hymn.title)}</h2>`);
  for (const s of hourPrep.hymn.stanzas) {
    parts.push(`<p class="stanza italic">${escapeHtml(s)}</p>`);
  }

  parts.push(`<h2 class="rubric">Salmodia y Antífonas</h2>`);
  hourPrep.psalms.forEach((psalm, idx) => {
    parts.push(`<h3 class="sub">${idx + 1}. ${escapeHtml(psalm.reference)} — ${escapeHtml(psalm.title)} (${escapeHtml(psalm.tone)})</h3>`);
    parts.push(`<div class="antiphon"><span class="num">Antífona ${idx + 1}:</span>${escapeHtml(psalm.antiphon)}</div>`);
    for (const s of psalm.stanzas) {
      parts.push(`<p class="stanza">${escapeHtml(s)}</p>`);
    }
    parts.push(`<p class="stanza italic">${escapeHtml(psalm.doxology)}</p>`);
    parts.push(`<p class="italic">Antífona: ${escapeHtml(psalm.antiphon)}</p>`);
  });

  parts.push(`<h2 class="rubric">${escapeHtml(hourPrep.shortReading.label)} (${escapeHtml(hourPrep.shortReading.citation)})</h2>`);
  for (const p of hourPrep.shortReading.paragraphs) {
    parts.push(`<p>${escapeHtml(p)}</p>`);
  }
  parts.push(`<div class="antiphon"><span class="num">Responsorio:</span><br/>${hourPrep.shortReading.responsory.map(escapeHtml).join('<br/>')}</div>`);

  if (hourPrep.patristicReading) {
    parts.push(`<h2 class="rubric">Segunda Lectura — ${escapeHtml(hourPrep.patristicReading.title)}</h2>`);
    parts.push(`<p class="meta">${escapeHtml(hourPrep.patristicReading.author)} · ${escapeHtml(hourPrep.patristicReading.work)}</p>`);
    for (const p of hourPrep.patristicReading.paragraphs) {
      parts.push(`<p>${escapeHtml(p)}</p>`);
    }
    parts.push(`<div class="antiphon"><span class="num">Responsorio:</span><br/>${hourPrep.patristicReading.responsory.map(escapeHtml).join('<br/>')}</div>`);
  }

  if (hourPrep.teDeum) {
    parts.push(`<h2 class="rubric">Himno — ${escapeHtml(hourPrep.teDeum.title)}</h2>`);
    for (const s of hourPrep.teDeum.stanzas) {
      parts.push(`<p class="stanza">${escapeHtml(s)}</p>`);
    }
  }

  if (hourPrep.canticle) {
    parts.push(`<h2 class="rubric">${escapeHtml(hourPrep.canticle.name)} (${escapeHtml(hourPrep.canticle.reference)})</h2>`);
    parts.push(`<div class="antiphon"><span class="num">Antífona propia:</span>${escapeHtml(hourPrep.canticle.antiphon)}</div>`);
    for (const s of hourPrep.canticle.stanzas) {
      parts.push(`<p class="stanza">${escapeHtml(s)}</p>`);
    }
    parts.push(`<p class="stanza italic">${escapeHtml(hourPrep.canticle.doxology)}</p>`);
    parts.push(`<p class="italic">Antífona: ${escapeHtml(hourPrep.canticle.antiphon)}</p>`);
  }

  parts.push(`<h2 class="rubric">Preces Comunitarias</h2>`);
  parts.push(`<p>${escapeHtml(hourPrep.preces.intro)}</p>`);
  parts.push(`<p class="italic"><span class="num">R/.</span>${escapeHtml(hourPrep.preces.response)}</p>`);
  customPreces.forEach((prex, idx) => {
    parts.push(`<p><span class="num">${String(idx + 1).padStart(2, '0')}.</span>${escapeHtml(prex)}</p>`);
  });

  if (hourPrep.lordsPrayer) {
    parts.push(`<h3 class="sub">Padre Nuestro</h3>`);
    for (const line of hourPrep.lordsPrayer) {
      parts.push(`<p>${escapeHtml(line)}</p>`);
    }
  }

  parts.push(`<h2 class="rubric">Oración Conclusiva (Eucología CEM)</h2>`);
  parts.push(`<p>${escapeHtml(hourPrep.concludingPrayer)}</p>`);

  if (hourPrep.marianAntiphon) {
    parts.push(`<h2 class="rubric">Antífona Mariana — ${escapeHtml(hourPrep.marianAntiphon.title)}</h2>`);
    parts.push(`<p class="stanza italic">${escapeHtml(hourPrep.marianAntiphon.text)}</p>`);
  }

  if (customNotes.trim()) {
    parts.push(`<h2 class="rubric">Notas Pastorales</h2>`);
    parts.push(`<p class="stanza">${escapeHtml(customNotes.trim())}</p>`);
  }

  return `<!doctype html>
<html lang="es">
<head>
  <meta charset="UTF-8" />
  <title>${escapeHtml(hourPrep.hourLabel)} · ${escapeHtml(day.formattedDate)} — Verbum Daily</title>
  <style>${RITUAL_CSS}</style>
</head>
<body>
  <main class="sheet">
    <p class="eyebrow">Verbum Daily · Liturgia de las Horas · ${escapeHtml(day.formattedDate)}</p>
    <h1>${escapeHtml(hourPrep.hourLabel)} — ${escapeHtml(day.celebrationTitle)}</h1>
    <p class="meta">${escapeHtml(rankLabel)} · Semana ${day.psalterWeek} del Salterio · Color ${escapeHtml(day.color)}</p>
    ${parts.join('\n')}
    <p class="footer">Descargado desde Verbum Daily — Edición de estudio litúrgico.</p>
  </main>
</body>
</html>`;
}

export function triggerFileDownload(
  filename: string,
  content: string,
  mimeType = 'text/html;charset=utf-8'
): boolean {
  const blob = new Blob([content], { type: mimeType });
  return triggerBlobDownload(filename, blob);
}
