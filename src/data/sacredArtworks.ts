import type { CelebrationRank, LiturgicalDayInfo, SacredArtwork } from '../types/liturgy';

const ART_PATHS = {
  annunciation: '/images/sacred_baroque_artwork_1797357890976.jpg',
  guadalupe: '/images/artwork_guadalupe_tepeyac_1797360193655.jpg',
  nativity: '/images/artwork_nativity_baroque_1797360195271.jpg',
  passion: '/images/artwork_passion_agony_1797360197074.jpg',
  resurrection: '/images/artwork_easter_resurrection_1797360195590.jpg',
  joseph: '/images/artwork_saint_joseph_1797360198184.jpg',
  manuscript: '/images/saint_manuscript_art_1797355527177.jpg',
} as const;

export function selectSacredArtworkForDay(
  day: LiturgicalDayInfo,
  rank?: CelebrationRank
): SacredArtwork {
  const effectiveRank = rank ?? day.defaultRank;
  const mmdd = day.date.slice(5, 10);

  // 1. Fixed Solemnities & CEM Feasts
  if (mmdd === '12-12') {
    return {
      id: `art-guadalupe-${day.date}`,
      imagePath: ART_PATHS.guadalupe,
      imageAlt:
        'Obra de arte eclesial: Nuestra Señora de Guadalupe en estilo barroco novohispano, óleo sobre lienzo',
      title: 'Nuestra Señora de Guadalupe (Aparición del Tepeyac)',
      artist: 'Tradición iconográfica novohispana (Juan Correa / Miguel Cabrera)',
      museumOrSource: 'Insigne y Nacional Basílica de Santa María de Guadalupe / MUNAL',
      yearOrPeriod: 'Siglo XVII–XVIII',
      sourceUrl: 'https://virgendeguadalupe.org.mx/',
      styleAndTechnique:
        'Arte sacro barroco novohispano · Óleo sobre lienzo con estofado en oro y claroscuro devocional.',
      iconography:
        'La Virgen del Tepeyac con túnica rosada florida y manto turquesa estrellado sobre el cuarto creciente lunar, rodeada de rayos solares y ángeles portadores.',
      liturgicalMeaning:
        'Solemnidad patronal en México y América Latina: maternidad cercana que acompaña el discernimiento vocacional y la misión evangelizadora.',
    };
  }

  if (mmdd === '12-09') {
    return {
      id: `art-juandiego-${day.date}`,
      imagePath: ART_PATHS.guadalupe,
      imageAlt:
        'Obra de arte eclesial: El mensaje guadalupano entregado a San Juan Diego, pintura barroca novohispana',
      title: 'El Mensaje del Tepeyac (San Juan Diego Cuauhtlatoatzin)',
      artist: 'Escuela Barroca Novohispana',
      museumOrSource: 'Acervo Sacro Guadalupano (Ciudad de México)',
      yearOrPeriod: 'Siglo XVIII',
      sourceUrl: 'https://virgendeguadalupe.org.mx/',
      styleAndTechnique:
        'Escuela barroca novohispana · Óleo sobre tela con luz áurea central.',
      iconography:
        'Santa María de Guadalupe envuelta en la claridad solar del sol naciente, signo del Evangelio inculturado entregado al humilde mensajero indígena.',
      liturgicalMeaning:
        'Memoria obligatoria en la CEM: docilidad de los pequeños para llevar la Palabra y construir la "casita sagrada" de la Iglesia.',
    };
  }

  if (mmdd === '12-08' || mmdd === '03-25') {
    const isImmaculate = mmdd === '12-08';
    return {
      id: `art-marian-${day.date}`,
      imagePath: ART_PATHS.annunciation,
      imageAlt:
        'Obra de arte eclesial: La Anunciación del Señor en estilo barroco novohispano, óleo sobre lienzo',
      title: isImmaculate
        ? 'Inmaculada Concepción (La Llena de Gracia en Oración)'
        : 'La Anunciación del Señor (El «Fiat» de María)',
      artist: 'Tradición Barroca Novohispana',
      museumOrSource: 'Colección de Arte Sacro Catedralicio',
      yearOrPeriod: 'Siglo XVII',
      styleAndTechnique:
        'Arte sacro barroco novohispano · Óleo sobre lienzo con claroscuro dorado.',
      iconography:
        'El Arcángel San Gabriel con azucenas de pureza anuncia el misterio bajo la luz del Espíritu Santo; María ora ante el atril de las Escrituras.',
      liturgicalMeaning: isImmaculate
        ? 'Solemnidad en Adviento: contemplación de la pureza original de María, aurora de la salvación que prepara el camino del Redentor.'
        : 'Solemnidad de la Encarnación: disponibilidad sacerdotal y escucha fiel de la Palabra («Hágase en mí según tu palabra»).',
    };
  }

  if (mmdd === '03-19') {
    return {
      id: `art-sanjose-${day.date}`,
      imagePath: ART_PATHS.joseph,
      imageAlt:
        'Obra de arte eclesial: San José sosteniendo al Niño Jesús con vara de azucenas, óleo barroco novohispano',
      title: 'San José, Esposo de la Virgen y Custodio del Redentor',
      artist: 'Escuela Hispano-Novohispana',
      museumOrSource: 'Pinacoteca Virreinal / Colección Sacra',
      yearOrPeriod: 'Siglo XVIII',
      styleAndTechnique:
        'Pintura sacra barroca novohispana · Óleo sobre lienzo con veladuras cálidas de ocre y oro.',
      iconography:
        'San José porta la vara florecida de azucenas blancas, símbolo de castidad y elección divina, mientras sostiene con ternura al Niño Jesús que bendice al mundo.',
      liturgicalMeaning:
        'Solemnidad del Patrono de la Iglesia Universal: silencio trabajador, paternidad espiritual y fidelidad sin reservas al plan de Dios.',
    };
  }

  if (mmdd === '12-25' || mmdd === '01-06' || mmdd === '02-02') {
    const label =
      mmdd === '01-06'
        ? 'Epifanía del Señor (Luz para Todas las Naciones)'
        : mmdd === '02-02'
          ? 'Presentación del Señor (Luz que Alumbra a las Naciones)'
          : 'La Natividad del Señor (Adoración en Belén)';
    return {
      id: `art-nativity-${day.date}`,
      imagePath: ART_PATHS.nativity,
      imageAlt:
        'Obra de arte eclesial: La Natividad del Señor y adoración en el pesebre, óleo barroco español',
      title: label,
      styleAndTechnique:
        'Barroco hispano · Óleo sobre lienzo con tenebrismo luminoso centrado en el pesebre.',
      iconography:
        'La Virgen María y San José contemplan al Verbo encarnado que irradia luz propia desde las pajas del pesebre ante la adoración humilde de los pastores.',
      liturgicalMeaning:
        'Misterio de la kénosis y manifestación de Cristo: el Dios invisible se hace cercano, pobre y adorable en el silencio de Belén.',
    };
  }

  if (mmdd === '01-01' || mmdd === '08-15') {
    return {
      id: `art-mother-of-god-${day.date}`,
      imagePath: ART_PATHS.guadalupe,
      imageAlt:
        'Obra de arte eclesial: Santa María bajo gloria celestial barroca, óleo sobre lienzo',
      title:
        mmdd === '01-01'
          ? 'Santa María, Madre de Dios (Theotokos)'
          : 'Asunción de la Bienaventurada Virgen María',
      styleAndTechnique:
        'Arte sacro barroco novohispano · Óleo sobre lienzo con aura dorada y ángeles.',
      iconography:
        'María coronada de estrellas y revestida del resplandor solar aparece como Madre del Príncipe de la Paz y primicia de la gloria futura.',
      liturgicalMeaning:
        mmdd === '01-01'
          ? 'Octava de Navidad: ponerse bajo la bendición maternal de María al inaugurar el nuevo año civil.'
          : 'Solemnidad pascual de María: esperanza firme de la Iglesia peregrina orientada hacia el cielo.',
    };
  }

  if (mmdd === '02-05' || mmdd === '05-21' || mmdd === '11-23' || mmdd === '06-29') {
    return {
      id: `art-martyrs-${day.date}`,
      imagePath: ART_PATHS.passion,
      imageAlt:
        'Obra de arte eclesial: Cristo orando en Getsemaní en claroscuro barroco, modelo de los mártires',
      title: `Conformidad con Cristo en el Martirio · ${day.celebrationTitle}`,
      styleAndTechnique:
        'Pintura sacra barroca · Óleo sobre lienzo con tenebrismo y haz de luz celestial.',
      iconography:
        'Cristo en Getsemaní acoge el cáliz de la entrega bajo una ráfaga de luz divina, arquetipo de la fortaleza de los apóstoles y mártires mexicanos.',
      liturgicalMeaning:
        'Testimonio sacerdotal y martirial en México (CEM): fidelidad hasta dar la vida por Cristo Rey y el Evangelio.',
    };
  }

  if (mmdd === '11-01') {
    return {
      id: `art-allsaints-${day.date}`,
      imagePath: ART_PATHS.manuscript,
      imageAlt:
        'Obra de arte eclesial: Códice iluminado medieval sobre la comunión de todos los santos',
      title: 'Todos los Santos (La Ciudad Celestial)',
      styleAndTechnique:
        'Iluminación de códice eclesial · Temple al huevo y pan de oro sobre pergamino.',
      iconography:
        'Inicial historiada con filigrana dorada y motivos litúrgicos que evocan la asamblea incontable de los bienaventurados ante el Cordero.',
      liturgicalMeaning:
        'Solemnidad de la Iglesia triunfante: llamada universal a la santidad en las bienaventuranzas cotidianas.',
    };
  }

  if (mmdd === '11-02') {
    return {
      id: `art-allsouls-${day.date}`,
      imagePath: ART_PATHS.passion,
      imageAlt:
        'Obra de arte eclesial: Oración nocturna de Cristo mirando hacia la luz eterna',
      title: 'Conmemoración de Todos los Fieles Difuntos',
      styleAndTechnique:
        'Óleo sacro barroco · Claroscuro nocturno abierto hacia la claridad del cielo.',
      iconography:
        'En la noche del huerto, la mirada alzada hacia el rayo de luz simboliza la intercesión de la Iglesia por quienes duermen en la esperanza de la resurrección.',
      liturgicalMeaning:
        'Día de sufragio sacerdotal (tres Misas según uso en México): caridad fraterna que acompaña a los difuntos hasta la luz perpetua.',
    };
  }

  // 2. Seasonal & Weekday Rhythm
  if (day.season === 'Semana Santa' || day.season === 'Cuaresma') {
    return {
      id: `art-lent-${day.date}`,
      imagePath: ART_PATHS.passion,
      imageAlt:
        'Obra de arte eclesial: Cristo orando en el Huerto de Getsemaní, óleo barroco sobre lienzo',
      title:
        day.season === 'Semana Santa'
          ? `Semana Mayor · ${day.celebrationTitle}`
          : `Camino Cuaresmal · Cristo en Getsemaní`,
      styleAndTechnique:
        'Barroco contemplativo · Óleo sobre lienzo con tenebrismo nocturno y luz de gracia.',
      iconography:
        'Jesús de rodillas sobre la roca del huerto de los olivos une su voluntad humana a la del Padre mientras un rayo de luz rompe la oscuridad.',
      liturgicalMeaning:
        'Invitación a la vigilia de oración, conversión del corazón y entrega obediente junto al Señor.',
    };
  }

  if (day.season === 'Navidad') {
    const weekday = day.weekdayName;
    if (weekday === 'Miércoles') {
      return {
        id: `art-christmas-wed-${day.date}`,
        imagePath: ART_PATHS.joseph,
        imageAlt:
          'Obra de arte eclesial: San José con el Niño Jesús y vara de azucenas',
        title: 'San José en la Octava y Tiempo de Navidad',
        styleAndTechnique:
          'Barroco novohispano · Óleo sobre lienzo con veladuras doradas.',
        iconography:
          'El santo custodio sostiene al Verbo hecho niño, velando por la Sagrada Familia en la humildad de Nazaret y Belén.',
        liturgicalMeaning:
          'Custodia silenciosa del misterio de la Encarnación en la vida ordinaria de oración y servicio.',
      };
    }

    return {
      id: `art-christmas-${day.date}`,
      imagePath: ART_PATHS.nativity,
      imageAlt:
        'Obra de arte eclesial: La Natividad del Señor en el portal de Belén, óleo barroco',
      title: 'El Verbo Encarnado (Luz de la Natividad)',
      styleAndTechnique:
        'Barroco español · Óleo sobre lienzo con luminosidad irradiada desde el Niño.',
      iconography:
        'María y José rodean el pesebre junto a los pastores humildes bajo la noche estrellada de Belén.',
      liturgicalMeaning:
        'Contemplación alegre de la manifestación de Dios hecho hombre en la pequeñez y la paz.',
    };
  }

  if (day.season === 'Pascua') {
    const weekday = day.weekdayName;
    if (weekday === 'Miércoles' || weekday === 'Jueves') {
      return {
        id: `art-easter-midweek-${day.date}`,
        imagePath: ART_PATHS.manuscript,
        imageAlt:
          'Obra de arte eclesial: Códice iluminado del anuncio pascual apostólico',
        title: 'Testimonio Pascual de la Iglesia Naciente',
        styleAndTechnique:
          'Miniatura litúrgica clásica · Pergamino iluminado con pan de oro y pigmentos minerales.',
        iconography:
          'Ornamentación sagrada que custodia los Hechos de los Apóstoles y el anuncio kerigmático de la Resurrección.',
        liturgicalMeaning:
          'Fidelidad a la predicación apostólica del Resucitado durante las semanas del Tiempo Pascual.',
      };
    }

    return {
      id: `art-easter-${day.date}`,
      imagePath: ART_PATHS.resurrection,
      imageAlt:
        'Obra de arte eclesial: La Resurrección del Señor al alba sobre el sepulcro',
      title: 'La Resurrección del Señor (Victoria Pascual)',
      styleAndTechnique:
        'Renacimiento tardío y barroco clásico · Óleo sobre lienzo con luz matinal de gloria.',
      iconography:
        'Cristo resucitado, portando el estandarte blanco con cruz de victoria, se eleva luminoso sobre el sepulcro abierto al despuntar el alba.',
      liturgicalMeaning:
        'Centro de la fe cristiana y de cada domingo: el Señor vive y renueva la esperanza sacerdotal.',
    };
  }

  if (day.season === 'Adviento') {
    const weekday = day.weekdayName;
    if (weekday === 'Lunes') {
      return {
        id: `art-advent-mon-${day.date}`,
        imagePath: ART_PATHS.manuscript,
        imageAlt:
          'Obra de arte eclesial: Códice iluminado de las profecías mesiánicas de Isaías',
        title: 'Códice de las Promesas Mesiánicas (Isaías)',
        styleAndTechnique:
          'Iluminación sacra medieval · Oro bruñido y tintas minerales sobre vitela.',
        iconography:
          'Página coral iluminada con motivos proféticos que custodian el clamor de Israel: «¡Cielos, destilad el rocío!».',
        liturgicalMeaning:
          'Vigilancia bíblica al inicio de la semana de Adviento para preparar los caminos del Señor.',
      };
    }

    if (weekday === 'Miércoles') {
      return {
        id: `art-advent-wed-${day.date}`,
        imagePath: ART_PATHS.joseph,
        imageAlt:
          'Obra de arte eclesial: San José con el Niño Jesús y vara florida de azucenas',
        title: 'San José en la Espera del Mesías',
        styleAndTechnique:
          'Arte sacro barroco novohispano · Óleo sobre lienzo con claroscuro cálido.',
        iconography:
          'San José, varón justo de la casa de David, acoge con fe el misterio anunciado en sueños y custodia al Salvador.',
        liturgicalMeaning:
          'Discernimiento confiado y obediencia silenciosa ante la venida cercana de Cristo.',
      };
    }

    if (weekday === 'Jueves') {
      return {
        id: `art-advent-thu-${day.date}`,
        imagePath: ART_PATHS.nativity,
        imageAlt:
          'Obra de arte eclesial: Expectación de Belén y preparación del pesebre',
        title: 'Expectación de la Luz de Belén',
        styleAndTechnique:
          'Barroco español · Óleo sobre lienzo con foco luminoso en el pesebre.',
        iconography:
          'La sagrada escena de Belén anticipa la ternura del Verbo que viene a habitar entre los suyos en pobreza y humildad.',
        liturgicalMeaning:
          'Preparación interior del corazón como pesebre acogedor ante la cercanía de la Navidad.',
      };
    }

    if (weekday === 'Viernes') {
      return {
        id: `art-advent-fri-${day.date}`,
        imagePath: ART_PATHS.guadalupe,
        imageAlt:
          'Obra de arte eclesial: Nuestra Señora de Guadalupe, Virgen de la Expectación',
        title: 'Virgen de la Dulce Espera (Estrella del Adviento)',
        styleAndTechnique:
          'Barroco novohispano · Óleo sobre lienzo con resplandor solar y manto estelar.',
        iconography:
          'La Virgen encinta porta el cíngulo oscuro de la maternidad y ofrece al mundo el Sol que nace de lo alto.',
        liturgicalMeaning:
          'Contemplar con María de Guadalupe la inminencia del nacimiento del Redentor para América y la Iglesia.',
      };
    }

    // Domingo, Martes, Sábado (o Ferias Mayores y Solemnidades de Adviento)
    return {
      id: `art-advent-annunciation-${day.date}`,
      imagePath: ART_PATHS.annunciation,
      imageAlt:
        'Obra de arte eclesial: La Anunciación del Señor en estilo barroco novohispano, óleo sobre lienzo',
      title: 'La Anunciación del Señor (El «Fiat» de María)',
      styleAndTechnique:
        'Arte sacro barroco novohispano · Óleo sobre lienzo con claroscuro dorado.',
      iconography:
        'El Arcángel San Gabriel con azucenas de pureza anuncia el misterio bajo la luz del Espíritu Santo; María ora ante el atril de las Escrituras.',
      liturgicalMeaning:
        'Contemplación de la disponibilidad sacerdotal y escucha fiel de la Palabra («Hágase en mí según tu palabra»).',
    };
  }

  // 3. Tiempo Ordinario + Rank overrides (Memoria / Fiesta / Solemnidad)
  if (effectiveRank === 'memoria_obligatoria' || effectiveRank === 'memoria_libre') {
    return {
      id: `art-ordinary-mem-${day.date}`,
      imagePath: ART_PATHS.manuscript,
      imageAlt:
        'Obra de arte eclesial: Códice iluminado del santoral y testimonio cristiano',
      title: `Memoria de la Santidad · ${day.celebrationTitle}`,
      styleAndTechnique:
        'Códice litúrgico iluminado · Temple y oro bruñido sobre pergamino.',
      iconography:
        'Letra capitular dorada con entrelazos vegetales que enmarcan el testimonio fiel de los santos en el calendario eclesial.',
      liturgicalMeaning:
        'Inspiración diaria en la nube de testigos que vivieron el Evangelio con entrega concreta.',
    };
  }

  switch (day.weekdayName) {
    case 'Domingo':
      return {
        id: `art-ordinary-sun-${day.date}`,
        imagePath: ART_PATHS.resurrection,
        imageAlt:
          'Obra de arte eclesial: Cristo Resucitado, Señor del Domingo cristiano',
        title: `Pascua Semanal · ${day.celebrationTitle}`,
        styleAndTechnique:
          'Pintura sacra clásica · Óleo sobre lienzo con luz matinal triunfante.',
        iconography:
          'Cristo resucitado con el lábaro pascual recuerda que todo domingo celebra la victoria sobre la muerte.',
        liturgicalMeaning:
          'Asamblea eucarística dominical como fuente y culmen de la semana del seminarista.',
      };
    case 'Lunes':
      return {
        id: `art-ordinary-mon-${day.date}`,
        imagePath: ART_PATHS.manuscript,
        imageAlt:
          'Obra de arte eclesial: Códice patrístico iluminado para la lectio divina',
        title: 'Lectio Divina y Sabiduría Patrística',
        styleAndTechnique:
          'Manuscrito iluminado · Pigmentos minerales y hoja de oro sobre pergamino.',
        iconography:
          'Folio sagrado con escritura uncial y orlas geométricas, símbolo de la escucha meditada de las Escrituras.',
        liturgicalMeaning:
          'Comenzar la semana con estudio orante de la Palabra y de los Padres de la Iglesia.',
      };
    case 'Martes':
      return {
        id: `art-ordinary-tue-${day.date}`,
        imagePath: ART_PATHS.annunciation,
        imageAlt:
          'Obra de arte eclesial: La Anunciación del Señor en óleo barroco',
        title: 'El «Fiat» de María (Vocación y Escucha)',
        styleAndTechnique:
          'Arte sacro barroco novohispano · Óleo sobre lienzo con claroscuro dorado.',
        iconography:
          'María inclinada ante la Escritura abierta acoge la Palabra anunciada por el Arcángel Gabriel.',
        liturgicalMeaning:
          'Disponibilidad interior para responder cada día al llamado de Dios.',
      };
    case 'Miércoles':
      return {
        id: `art-ordinary-wed-${day.date}`,
        imagePath: ART_PATHS.joseph,
        imageAlt:
          'Obra de arte eclesial: San José sosteniendo al Niño Jesús',
        title: 'San José, Custodio del Discipulado',
        styleAndTechnique:
          'Barroco novohispano · Óleo sobre lienzo con luz cálida de taller y santuario.',
        iconography:
          'San José con la vara de azucenas sostiene al Niño Jesús, modelo de servicio fiel y discreto.',
        liturgicalMeaning:
          'Tradición de los miércoles: encomendar a San José la castidad, el trabajo y la vocación.',
      };
    case 'Jueves':
      return {
        id: `art-ordinary-thu-${day.date}`,
        imagePath: ART_PATHS.nativity,
        imageAlt:
          'Obra de arte eclesial: Adoración del Niño Jesús en el pesebre',
        title: 'Adoración del Verbo Hecho Cercano',
        styleAndTechnique:
          'Barroco español · Óleo sobre lienzo con foco dorado sobre el Niño.',
        iconography:
          'La humildad del pesebre anticipa la entrega eucarística de Cristo que permanece con los suyos.',
        liturgicalMeaning:
          'Jueves sacerdotal y eucarístico: adoración silenciosa ante el misterio de la cercanía de Dios.',
      };
    case 'Viernes':
      return {
        id: `art-ordinary-fri-${day.date}`,
        imagePath: ART_PATHS.passion,
        imageAlt:
          'Obra de arte eclesial: Oración de Cristo en Getsemaní',
        title: 'Vigilancia con Cristo en Getsemaní',
        styleAndTechnique:
          'Barroco contemplativo · Óleo sobre lienzo en nocturno de olivos.',
        iconography:
          'Cristo ora con las manos entrelazadas sobre la roca, iluminado por la luz que desciende de lo alto.',
        liturgicalMeaning:
          'Viernes penitencial: acompañar al Señor en su entrega por la salvación del mundo.',
      };
    case 'Sábado':
    default:
      return {
        id: `art-ordinary-sat-${day.date}`,
        imagePath: ART_PATHS.guadalupe,
        imageAlt:
          'Obra de arte eclesial: Santa María de Guadalupe en óleo barroco novohispano',
        title: 'Sábado Mariano · Santa María de Guadalupe',
        styleAndTechnique:
          'Barroco novohispano · Óleo sobre lienzo con manto estrellado y rayos dorados.',
        iconography:
          'La Virgen del Tepeyac con las manos juntas en intercesión constante por sus hijos.',
        liturgicalMeaning:
          'Memoria sabatina de Santa María: confianza filial bajo el amparo de la Madre de la Iglesia.',
      };
  }
}
