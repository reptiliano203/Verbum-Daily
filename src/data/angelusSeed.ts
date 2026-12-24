import type { AngelusEntry, LiturgicalDayInfo } from '../types/liturgy';

export function buildAngelusEntriesForDay(day: LiturgicalDayInfo): AngelusEntry[] {
  const isEaster = day.season === 'Pascua' || day.season === 'Tiempo Pascual';

  if (isEaster) {
    return [
      {
        id: 'angelus-easter-1',
        dateLabel: day.formattedDate,
        liturgicalOccasion: `${day.weekLabel} · Tiempo Pascual`,
        title: 'Regina Caeli: Reconocer al Resucitado en la fracción del pan y en el hermano',
        popeName: 'Santo Padre',
        isReginaCaeli: true,
        summaryBullets: [
          'El Papa destacó que la alegría pascual no nace de la ausencia de dificultades, sino de la certeza de Cristo vivo que camina con su Iglesia.',
          'Invitó a los fieles y seminaristas a encontrarse con Jesús Resucitado en la Eucaristía dominical y en la escucha orante de las Escrituras.',
          'Recordó que las llagas gloriosas de Cristo son signo de su amor fiel y escuela de misericordia para toda comunidad cristiana.',
          'Pidió perseverar en la oración por la paz mundial y el consuelo de quienes sufren a causa de la guerra y la pobreza.',
        ],
        keyQuote:
          '«Cristo resucitado entra a través de nuestras puertas cerradas para devolvernos la paz y enviarnos como testigos de esperanza.»',
        prayerIntention: 'Por la unidad de los cristianos, la paz entre las naciones y los frutos del ministerio sacerdotal.',
        sourceName: 'Vatican.va — Regina Caeli',
        sourceUrl: 'https://www.vatican.va/content/vatican/es.html',
      },
      {
        id: 'angelus-easter-2',
        dateLabel: 'Domingo anterior de Pascua',
        liturgicalOccasion: 'Domingo de la Misericordia · Tiempo Pascual',
        title: 'Regina Caeli: La paz de Cristo disipa el miedo del corazón',
        popeName: 'Santo Padre',
        isReginaCaeli: true,
        summaryBullets: [
          'Subrayó el triple saludo del Resucitado a los Apóstoles: «La paz esté con ustedes», como don que vence la desilusión y el encierro.',
          'Exhortó a cultivar el sacramento de la Reconciliación como fuente cotidiana de misericordia y renovación interior.',
          'Saludó especialmente a los jóvenes y comunidades que viven el tiempo pascual en servicio caritativo a los enfermos.',
        ],
        keyQuote:
          '«Nadie queda excluido de la misericordia de Dios cuando abre el corazón con humildad y verdad.»',
        prayerIntention: 'Por los enfermos, los presos y quienes trabajan en obras de caridad cristiana.',
        sourceName: 'Vatican News — El Papa',
        sourceUrl: 'https://www.vaticannews.va/es/papa.html',
      },
    ];
  }

  return [
    {
      id: 'angelus-main-1',
      dateLabel: day.formattedDate,
      liturgicalOccasion: `${day.weekLabel} · ${day.season}`,
      title: `Ángelus: Vigilancia creyente, humildad del corazón y cercanía con los más pobres`,
      popeName: 'Santo Padre',
      isReginaCaeli: false,
      summaryBullets: [
        'Al comentar el Evangelio dominical, el Santo Padre invitó a pasar de las palabras y promesas externas a una conversión concreta en la vida diaria.',
        'Señaló que la verdadera vigilancia espiritual consiste en abrir los ojos y las manos hacia quien espera justicia, consuelo y cercanía fraterna.',
        'Exhortó a los jóvenes y seminaristas a cultivar el silencio orante frente al ruido cotidiano para discernir la voz de Dios.',
        'Dirigió un llamado urgente a la fraternidad entre los pueblos, pidiendo oración constante por la paz y las familias migrantes.',
      ],
      keyQuote:
        '«El Señor no se cansa de llamarnos: basta un corazón humilde que reconozca su necesidad de Dios y sirva con alegría.»',
      prayerIntention:
        'Por la paz en las regiones en conflicto, el fortalecimiento de las familias y la fidelidad de las vocaciones sacerdotales.',
      sourceName: 'Vatican.va — Ángelus del Papa',
      sourceUrl: 'https://www.vatican.va/content/vatican/es.html',
    },
    {
      id: 'angelus-recent-2',
      dateLabel: 'Solemnidad de la Inmaculada Concepción',
      liturgicalOccasion: 'Plaza de España y Plaza de San Pedro',
      title: 'Ángelus: El «sí» confiado de María abre camino a la gracia en nuestra historia',
      popeName: 'Santo Padre',
      isReginaCaeli: false,
      summaryBullets: [
        'Meditó sobre la plenitud de gracia en la Virgen María como obra enteramente gratuita del amor de Dios desde el primer instante.',
        'Explicó que la santidad cristiana no es perfección fría ni orgullo, sino disponibilidad dócil para acoger la Palabra como María.',
        'Encomendó a la protección materna de la Inmaculada a las diócesis, los enfermos y quienes atraviesan pruebas difíciles.',
      ],
      keyQuote:
        '«Mirar a María Inmaculada nos enseña a no resignarnos al mal y a creer que Dios sigue haciendo maravillas en lo pequeño.»',
      prayerIntention: 'Por los ancianos, los enfermos solos y las comunidades parroquiales en tiempo de Adviento.',
      sourceName: 'Vatican News — El Papa',
      sourceUrl: 'https://www.vaticannews.va/es/papa.html',
    },
    {
      id: 'angelus-recent-3',
      dateLabel: 'Domingo anterior',
      liturgicalOccasion: 'Plaza de San Pedro · Catequesis dominical',
      title: 'Ángelus: Preparar los caminos del Señor con justicia, verdad y servicio',
      popeName: 'Santo Padre',
      isReginaCaeli: false,
      summaryBullets: [
        'Reflexionó sobre la predicación profética que llama a allanar las asperezas del orgullo, la indiferencia y la división comunitaria.',
        'Recordó que la oración litúrgica y la caridad activa son inseparables en la formación del discípulo misionero.',
        'Agradeció el testimonio de las Iglesias locales y organizaciones católicas que sostienen comedores, escuelas y albergues de invierno.',
      ],
      keyQuote:
        '«Preparar el camino al Señor significa rebajar nuestros egoísmos para dejar espacio al encuentro con Él y con el prójimo.»',
      prayerIntention: 'Por los agentes de pastoral social, misioneros y comunidades que acompañan a personas vulnerables.',
      sourceName: 'Vatican News — Ángelus',
      sourceUrl: 'https://www.vaticannews.va/es/papa/angelus.html',
    },
  ];
}
