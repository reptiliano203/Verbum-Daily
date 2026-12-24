import type {
  CanonicalHour,
  CelebrationRank,
  DailyReadings,
  EuchologySet,
  HourPreparation,
  LiturgicalDayInfo,
  PsalmEntry,
} from '../types/liturgy';

const DOXOLOGY =
  'Gloria al Padre, y al Hijo, y al Espíritu Santo. Como era en el principio, ahora y siempre, por los siglos de los siglos. Amén.';

const LORDS_PRAYER = [
  'Padre nuestro, que estás en el cielo, santificado sea tu Nombre; venga a nosotros tu reino; hágase tu voluntad en la tierra como en el cielo.',
  'Danos hoy nuestro pan de cada día; perdona nuestras ofensas, como también nosotros perdonamos a los que nos ofenden; no nos dejes caer en la tentación, y líbranos del mal.',
];

const INVITATORY_PSALM_94 = {
  psalmTitle: 'Salmo 94 (95) — Invitación a la alabanza de Dios',
  stanzas: [
    'Vengan, aclamemos al Señor, demos vítores a la Roca que nos salva; entremos a su presencia dándole gracias, aclamándolo con cantos.',
    'Porque el Señor es un Dios grande, soberano de todos los dioses: tiene en su mano las simas de la tierra, son suyas las cumbres de los montes; suyo es el mar, porque él lo hizo, la tierra firme que modelaron sus manos.',
    'Entren, postrémonos por tierra, bendiciendo al Señor, creador nuestro. Porque él es nuestro Dios, y nosotros su pueblo, el rebaño que él guía.',
    'Ojalá escuchen hoy su voz: «No endurezcan el corazón como en Meribá, como el día de Masá en el desierto, cuando sus padres me pusieron a prueba y me tentaron, aunque habían visto mis obras.»',
    'Durante cuarenta años aquella generación me asqueó, y dije: «Es un pueblo de corazón extraviado, que no reconoce mi camino; por eso he jurado en mi cólera que no entrarán en mi descanso.»',
    DOXOLOGY,
  ],
};

const TE_DEUM_HYMN = {
  title: 'Himno «Te Deum» (A ti, oh Dios, te alabamos)',
  stanzas: [
    'A ti, oh Dios, te alabamos, a ti, Señor, te reconocemos. A ti, eterno Padre, te venera toda la tierra.',
    'A ti todos los ángeles, a ti los cielos y todas las potestades, a ti los querubines y serafines te aclaman con voz incesante: Santo, Santo, Santo es el Señor, Dios del universo.',
    'Los cielos y la tierra están llenos de la majestad de tu gloria. A ti te ensalza el glorioso coro de los apóstoles, la multitud venerable de los profetas, el ejército resplandeciente de los mártires.',
    'A ti te confiesa la santa Iglesia extendida por toda la tierra: Padre de inmensa majestad, Hijo único y verdadero, digno de adoración, Espíritu Santo, Defensor.',
    'Tú eres el Rey de la gloria, Cristo. Tú eres el Hijo único del Padre. Tú, para liberar al hombre, aceptaste la condición humana sin desdeñar el seno de la Virgen.',
    'Tú, rotas las cadenas de la muerte, abriste a los creyentes el reino de los cielos. Tú te sientas a la derecha de Dios en la gloria del Padre. Creemos que un día has de venir como juez.',
    'Te rogamos, pues, que vengas en ayuda de tus siervos, a quienes redimiste con tu preciosa sangre. Haz que en la gloria eterna nos asociemos a tus santos.',
    'Salva a tu pueblo, Señor, y bendice tu heredad; sé su pastor y ensálzalos eternamente. Día tras día te bendecimos y alabamos tu nombre por siempre jamás.',
    'Dígnate, Señor, en este día guardarnos sin pecado. Ten piedad de nosotros, Señor, ten piedad de nosotros. Que tu misericordia, Señor, venga sobre nosotros, como lo esperamos de ti. En ti, Señor, confié, no me veré defraudado para siempre.',
  ],
};

function buildMarianAntiphon(season: string): { title: string; text: string } {
  if (season === 'Adviento' || season === 'Navidad') {
    return {
      title: 'Antífona Mariana — Alma Redemptoris Mater',
      text: 'Madre del Redentor, Virgen fecunda, puerta del cielo siempre abierta, estrella del mar, ven a librar al pueblo que tropieza y se quiere levantar. Ante la admiración de cielo y tierra, engendraste a tu santo Creador, y permaneces siempre Virgen: recibe el saludo del ángel Gabriel y ten piedad de nosotros, pecadores.',
    };
  }
  if (season === 'Pascua') {
    return {
      title: 'Antífona Mariana — Regina Caeli',
      text: 'Reina del cielo, alégrate, aleluya; porque el Señor, a quien mereciste llevar, aleluya, ha resucitado según su palabra, aleluya. Ruega al Señor por nosotros, aleluya.',
    };
  }
  return {
    title: 'Antífona Mariana — Salve Regina',
    text: 'Dios te salve, Reina y Madre de misericordia, vida, dulzura y esperanza nuestra. A ti llamamos los desterrados hijos de Eva; a ti suspiramos, gimiendo y llorando en este valle de lágrimas. Ea, pues, Señora, abogada nuestra, vuelve a nosotros esos tus ojos misericordiosos; y después de este destierro, muéstranos a Jesús, fruto bendito de tu vientre. ¡Oh clementísima, oh piadosa, oh dulce Virgen María!',
  };
}

export function buildCompleteHourPreparation(
  day: LiturgicalDayInfo,
  hour: CanonicalHour,
  rank: CelebrationRank,
  euchology: EuchologySet
): HourPreparation {
  const hourNames: Record<CanonicalHour, string> = {
    oficio: 'Oficio de Lectura',
    laudes: 'Laudes (Oración de la Mañana)',
    intermedia: 'Hora Intermedia (Tercia / Sexta / Nona)',
    visperas: 'Vísperas (Oración de la Tarde)',
    completas: 'Completas (Oración de la Noche)',
  };

  const isSolemnOrFeast = rank === 'solemnidad' || rank === 'fiesta';
  const psalterTag = isSolemnOrFeast
    ? 'Salmodia propia de Solemnidad / Fiesta (Domingo de la I semana)'
    : `Salterio · Semana ${day.psalterWeek} (${day.weekdayName})`;

  const invitatoryAntiphon =
    day.season === 'Adviento'
      ? 'Al Rey que ha de venir, al Señor, vengan, adorémoslo.'
      : day.season === 'Pascua'
        ? 'Verdaderamente ha resucitado el Señor, aleluya.'
        : 'Vengan, adoremos al Señor, rey de la gloria.';

  const hymns: Record<CanonicalHour, { title: string; stanzas: string[] }> = {
    oficio: {
      title:
        day.season === 'Adviento'
          ? 'Verbum supernum prodiens (Palabra eterna que sales del Padre)'
          : 'En la quietud vigilante de la noche',
      stanzas: [
        'Palabra que procedes del seno eterno del Padre, naciendo para socorrer al mundo cuando los tiempos llegan a su plenitud.',
        'Ilumina ahora nuestros corazones y enciéndelos con el fuego de tu amor, para que, desechadas las obras de tinieblas, solo nos alegre lo que te agrada.',
        'A fin de que, cuando vengas como juez justo a dar a cada uno según sus obras, no seamos condenados por nuestras culpas, sino acogidos con los bienaventurados.',
        'Gloria a Dios Padre, gloria a su Hijo único, junto con el Espíritu Paráclito, ahora y por los siglos eternos. Amén.',
      ],
    },
    laudes: {
      title:
        day.season === 'Adviento'
          ? 'En el umbral del día, Señor, te esperamos'
          : 'Al despuntar la aurora te alabamos, Señor',
      stanzas: [
        'En el umbral claro de la mañana, nuestro espíritu despierta para alabarte; sé tú la luz que oriente nuestros pasos y la fuerza de nuestro estudio y trabajo.',
        'Tú que disipas las sombras con tu palabra viva, limpia nuestras intenciones de toda vanidad y haznos dóciles a tu Espíritu.',
        'Concede a quienes nos preparamos para servir a tu pueblo un corazón humilde, atento a tu voz en la Escritura y cercano a los pobres.',
        'Alabanza al Padre, honor al Hijo y gloria al Espíritu Santo, un solo Dios por los siglos de los siglos. Amén.',
      ],
    },
    intermedia: {
      title: 'En medio de la jornada, oh Dios constante',
      stanzas: [
        'Oh Dios, roca firme y fiel en todas las horas, tú gobiernas el curso del día y renuevas la luz de la mañana hasta la tarde.',
        'Extingue en nosotros las llamas de la discordia y el desaliento; infunde paz en el cuerpo y perseverancia serena en el alma.',
        'Escucha, Padre piadoso, por Jesucristo tu Hijo, que contigo y el Espíritu Santo vive y reina por los siglos. Amén.',
      ],
    },
    visperas: {
      title:
        day.season === 'Adviento'
          ? 'Creator alme siderum (Creador bondadoso de los astros)'
          : 'Luz serena de la gloria del Padre',
      stanzas: [
        'Creador bondadoso de los astros y luz eterna de los que creen en ti, oh Cristo Redentor de todos los hombres, escucha las súplicas de quienes te invocan.',
        'Compadecido del mundo que languidecía en las sombras, acudiste como médico salvador y entregaste tu vida como precio de nuestra libertad.',
        'Al declinar la tarde, ponemos ante tu altar el trabajo cumplido, las palabras dichas y las fragilidades de esta jornada.',
        'Te rogamos, oh Santo de los santos, que nos guardes firmes en tu gracia y nos prepares para el encuentro definitivo contigo. Amén.',
      ],
    },
    completas: {
      title: 'Te lucis ante terminum (Antes que la luz se apague)',
      stanzas: [
        'Antes que termine la luz del día, te pedimos, Creador del universo, que por tu clemencia seas nuestro guardián y protector.',
        'Aléjense los temores y los fantasmas de la noche; guarda limpio nuestro corazón y reprime toda inquietud del espíritu.',
        'Concédenoslo, Padre misericordioso, por Jesucristo nuestro Señor, que contigo y el Espíritu Santo reina eternamente. Amén.',
      ],
    },
  };

  const psalmsByHour: Record<CanonicalHour, PsalmEntry[]> = {
    oficio: [
      {
        reference: 'Salmo 49 (50), 1-15',
        title: 'El sacrificio de alabanza y la rectitud del corazón',
        antiphon: 'Nuestro Dios viene y no callará; delante de él avanza la justicia.',
        stanzas: [
          'El Dios de los dioses, el Señor, habla: convoca a la tierra de oriente a occidente. Desde Sión, dechado de hermosura, Dios resplandece: viene nuestro Dios y no callará.',
          'Lo precede fuego voraz, lo rodea tempestad violenta. Convoca desde arriba al cielo y a la tierra, para juzgar a su pueblo: «Reúnanme a mis fieles, los que sellaron mi pacto con un sacrificio.»',
          'Proclame el cielo su justicia, porque Dios en persona es el juez. «Escucha, pueblo mío, que voy a hablarte; Israel, voy a dar testimonio contra ti: yo, Dios, tu Dios.',
          'No te reprocho tus sacrificios, pues siempre están tus holocaustos ante mí. Pero no aceptaré un becerro de tu casa ni un cabrito de tus rebaños; porque las fieras de la selva son mías, y los ganados de los montes a millares.',
          'Ofrece a Dios un sacrificio de alabanza, cumple tus votos al Altísimo e invócame el día del peligro: yo te libraré, y tú me darás gloria.»',
        ],
        doxology: DOXOLOGY,
        tone: 'Tono II — Recitación pausada a dos coros',
      },
      {
        reference: 'Salmo 84 (85)',
        title: 'La salvación está cerca de los que temen al Señor',
        antiphon: 'Muéstranos, Señor, tu misericordia y danos tu salvación.',
        stanzas: [
          'Señor, has sido bueno con tu tierra, has restaurado la suerte de Jacob; has perdonado la culpa de tu pueblo, has sepultado todos sus pecados; has reprimido toda tu cólera, has frenado el incendio de tu ira.',
          'Restáuranos, Dios salvador nuestro; cesa en tu rencor contra nosotros. ¿Vas a estar siempre enojado con nosotros, prolongando tu ira de edad en edad? ¿No vas a devolvernos la vida para que tu pueblo se alegre contigo?',
          'Muéstranos, Señor, tu misericordia y danos tu salvación. Voy a escuchar lo que dice el Señor: «Dios anuncia la paz a su pueblo y a sus amigos, a los que se convierten de corazón.»',
          'La salvación está ya cerca de sus fieles, y la gloria habitará en nuestra tierra. La misericordia y la fidelidad se encuentran, la justicia y la paz se besan; la fidelidad brota de la tierra y la justicia mira desde el cielo.',
          'El Señor nos dará la lluvia y nuestra tierra dará su fruto. La justicia marchará ante él, y la salvación seguirá sus pasos.',
        ],
        doxology: DOXOLOGY,
        tone: 'Tono IV — Meditativo',
      },
      {
        reference: 'Salmo 95 (96)',
        title: 'El Señor reina sobre toda la tierra',
        antiphon: 'Alégrese el cielo, goce la tierra delante del Señor que llega.',
        stanzas: [
          'Canten al Señor un cántico nuevo, cante al Señor toda la tierra; canten al Señor, bendigan su nombre, proclamen día tras día su victoria.',
          'Cuenten a los pueblos su gloria, sus maravillas a todas las naciones; porque es grande el Señor, y muy digno de alabanza, más temible que todos los dioses.',
          'Pues los dioses de los gentiles son apariencia, mientras que el Señor ha hecho el cielo; honor y majestad lo preceden, fuerza y esplendor están en su templo.',
          'Familias de los pueblos, aclamen al Señor, aclamen la gloria y el poder del Señor, aclamen la gloria del nombre del Señor, entren en sus atrios trayéndole ofrendas.',
          'Póstrense ante el Señor en el atrio sagrado, tiemble en su presencia la tierra toda; digan a los pueblos: «El Señor es rey, él afianzó el orbe, y no se moverá; él gobierna a los pueblos rectamente.»',
          'Alégrese el cielo, goce la tierra, retumbe el mar y cuanto lo llena; vitoreen los campos y cuanto hay en ellos, aclamen los árboles del bosque delante del Señor, que ya llega a regir la tierra: regirá el orbe con justicia y los pueblos con fidelidad.',
        ],
        doxology: DOXOLOGY,
        tone: 'Tono VIII — Solemne',
      },
    ],
    laudes: [
      {
        reference: 'Salmo 62 (63), 2-9',
        title: 'El alma sedienta de Dios al amanecer',
        antiphon:
          day.season === 'Adviento'
            ? 'Vigilen y oren, porque no saben el día ni la hora en que vendrá el Señor.'
            : 'Desde la aurora te busco, Dios mío; mi alma tiene sed de ti.',
        stanzas: [
          'Oh Dios, tú eres mi Dios, por ti madrugo; mi alma está sedienta de ti; mi carne tiene ansia de ti, como tierra reseca, agostada, sin agua.',
          '¡Cómo te contemplaba en el santuario viendo tu fuerza y tu gloria! Tu gracia vale más que la vida, te alabarán mis labios.',
          'Toda mi vida te bendeciré y alzaré las manos invocándote. Me saciaré como de enjundia y de manteca, y mis labios te alabarán jubilosos.',
          'En el lecho me acuerdo de ti y velando medito en ti, porque fuiste mi auxilio, y a la sombra de tus alas canto con júbilo; mi alma está unida a ti, y tu diestra me sostiene.',
        ],
        doxology: DOXOLOGY,
        tone: 'Tono I — Coro alterno',
      },
      {
        reference: 'Cántico de Daniel (Dn 3, 57-88.56)',
        title: 'Toda la creación bendice al Señor',
        antiphon: 'Bendigan al Señor todas sus obras, alábenlo y ensálcenlo por los siglos.',
        stanzas: [
          'Criaturas todas del Señor, bendigan al Señor, ensálcenlo con himnos por los siglos. Ángeles del Señor, bendigan al Señor; cielos, bendigan al Señor.',
          'Aguas del espacio, bendigan al Señor; ejércitos del Señor, bendigan al Señor. Sol y luna, bendigan al Señor; astros del cielo, bendigan al Señor.',
          'Lluvia y rocío, bendigan al Señor; vientos todos, bendigan al Señor. Fuego y calor, bendigan al Señor; fríos y heladas, bendigan al Señor.',
          'Noches y días, bendigan al Señor; luz y tinieblas, bendigan al Señor. Montes y cumbres, bendigan al Señor; cuanto germina en la tierra, bendiga al Señor.',
          'Hijos de los hombres, bendigan al Señor; bendiga Israel al Señor. Sacerdotes del Señor, bendigan al Señor; siervos del Señor, bendigan al Señor.',
          'Almas y espíritus justos, bendigan al Señor; santos y humildes de corazón, bendigan al Señor. Bendigamos al Padre, al Hijo y al Espíritu Santo; ensalcémoslo con himnos por los siglos.',
        ],
        doxology: 'Bendito eres, Señor, en la bóveda del cielo, alabado y glorioso por los siglos. Amén.',
        tone: 'Tono VI — Festivo',
      },
      {
        reference: 'Salmo 149',
        title: 'Alegría de los santos en el Señor',
        antiphon: 'Canten al Señor un cántico nuevo, su alabanza en la asamblea de los santos.',
        stanzas: [
          'Canten al Señor un cántico nuevo, resuene su alabanza en la asamblea de los fieles; que se alegre Israel por su Creador, los hijos de Sión por su Rey.',
          'Alaben su nombre con danzas, cántenle con tambores y cítaras; porque el Señor ama a su pueblo y adorna con la victoria a los humildes.',
          'Que los fieles festejen su gloria y canten jubilosos en filas: con vítores a Dios en la boca y espadas de dos filos en las manos, para ejecutar la sentencia que está escrita. Es un honor para todos sus fieles.',
        ],
        doxology: DOXOLOGY,
        tone: 'Tono VIII',
      },
    ],
    intermedia: [
      {
        reference: 'Salmo 118 (119), 33-40',
        title: 'Muéstrame, Señor, el camino de tus leyes',
        antiphon: 'Llega pronto, Señor, no tardes; inclina mi corazón hacia tus preceptos.',
        stanzas: [
          'Muéstrame, Señor, el camino de tus leyes, y lo seguiré puntualmente; enséñame a cumplir tu voluntad y a guardarla de todo corazón.',
          'Guíame por la senda de tus mandatos, porque ella es mi gozo; inclina mi corazón a tus preceptos y no al interés.',
          'Aparta mis ojos de las vanidades, dame vida con tu palabra; cumple a tu siervo tu promesa, la que hiciste a tus fieles.',
          'Aparta de mí el oprobio que temo, porque tus mandamientos son buenos; mira que ansío tus decretos: dame vida con tu justicia.',
        ],
        doxology: DOXOLOGY,
        tone: 'Tono recto o Salmodia breve',
      },
      {
        reference: 'Salmo 122 (123)',
        title: 'El Señor, esperanza de su pueblo',
        antiphon: 'A ti levanto mis ojos, oh Dios que habitas en el cielo.',
        stanzas: [
          'A ti levanto mis ojos, a ti que habitas en el cielo. Como están los ojos de los esclavos fijos en las manos de sus señores, como están los ojos de la esclava fijos en las manos de su señora, así están nuestros ojos en el Señor, Dios nuestro, esperando su misericordia.',
          'Misericordia, Señor, misericordia, que estamos saciados de desprecios; nuestra alma está saciada del sarcasmo de los satisfechos, del desprecio de los orgullosos.',
        ],
        doxology: DOXOLOGY,
        tone: 'Tono IV',
      },
      {
        reference: 'Salmo 123 (124)',
        title: 'Nuestro auxilio es el nombre del Señor',
        antiphon: 'Nuestro auxilio es el nombre del Señor, que hizo el cielo y la tierra.',
        stanzas: [
          'Si el Señor no hubiera estado de nuestra parte —que lo diga Israel—, si el Señor no hubiera estado de nuestra parte cuando nos asaltaban los hombres, nos habrían tragado vivos: tanto ardía su ira contra nosotros.',
          'Nos habrían arrollado las aguas, llegándonos el torrente hasta el cuello; nos habrían llegado hasta el cuello las aguas espumosas.',
          'Bendito el Señor, que no nos entregó en presa a sus dientes; hemos salvado la vida, como un pájaro de la trampa del cazador: la trampa se rompió, y escapamos. Nuestro auxilio es el nombre del Señor, que hizo el cielo y la tierra.',
        ],
        doxology: DOXOLOGY,
        tone: 'Tono IV',
      },
    ],
    visperas: [
      {
        reference: 'Salmo 140 (141), 1-9',
        title: 'Oración vespertina como incienso',
        antiphon: 'Suba mi oración como incienso en tu presencia, Señor.',
        stanzas: [
          'Señor, a ti te llamo, ven aprisa, escucha mi voz cuando te llamo. Suba mi oración como incienso en tu presencia, el alzar de mis manos como ofrenda de la tarde.',
          'Coloca, Señor, una guardia en mi boca, un centinela a la puerta de mis labios; no dejes inclinarse mi corazón a la maldad, a cometer crímenes con hombres malvados.',
          'Que el justo me golpee y me corrija por amor, pero que el ungüento del impío no perfume mi cabeza. A ti, Señor mi Dios, se vuelven mis ojos; en ti me refugio, no me dejes indefenso.',
        ],
        doxology: DOXOLOGY,
        tone: 'Tono II — Vespertino',
      },
      {
        reference: 'Salmo 141 (142)',
        title: 'Tú eres mi refugio en la tierra de los vivos',
        antiphon: 'Escucha, Señor, mi clamor; tú eres mi refugio y mi heredad.',
        stanzas: [
          'A voz en grito clamo al Señor, a voz en grito suplico al Señor; desahogo ante él mis afanes, expongo ante él mi angustia, mientras me va faltando el aliento. Pero tú conoces mis senderos.',
          'En el camino por donde avanzo me han escondido una trampa. Mira a la derecha, fíjate: nadie me hace caso; no tengo adónde huir, nadie mira por mi vida.',
          'A ti grito, Señor; te digo: «Tú eres mi refugio y mi lote en el país de la vida.» Atiende a mi clamor, que estoy agotado; líbrame de mis perseguidores, que son más fuertes que yo. Sácame de la prisión, y daré gracias a tu nombre: me rodearán los justos cuando me devuelvas tu favor.',
        ],
        doxology: DOXOLOGY,
        tone: 'Tono IV',
      },
      {
        reference: 'Cántico de Filipenses (Flp 2, 6-11)',
        title: 'Cristo, Siervo humillado y Señor glorioso',
        antiphon: 'El Señor Jesucristo viene con poder y gloria; toda lengua lo confesará.',
        stanzas: [
          'Cristo, a pesar de su condición divina, no hizo alarde de su categoría de Dios; al contrario, se despojó de su rango y tomó la condición de esclavo, pasando por uno de tantos.',
          'Y así, actuando como un hombre cualquiera, se rebajó hasta someterse incluso a la muerte, y una muerte de cruz.',
          'Por eso Dios lo levantó sobre todo y le concedió el Nombre-sobre-todo-nombre; de modo que al nombre de Jesús toda rodilla se doble —en el cielo, en la tierra, en el abismo— y toda lengua proclame: Jesucristo es Señor, para gloria de Dios Padre.',
        ],
        doxology: DOXOLOGY,
        tone: 'Tono VIII',
      },
    ],
    completas: [
      {
        reference: 'Salmo 90 (91)',
        title: 'Bajo las alas del Altísimo descansarás seguro',
        antiphon: 'Durante la noche me cubrirá con sus plumas, bajo sus alas tendré refugio.',
        stanzas: [
          'Tú que habitas al amparo del Altísimo, que vives a la sombra del Omnipotente, di al Señor: «Refugio mío, alcázar mío, Dios mío, confío en ti.» Él te librará de la red del cazador, de la peste funesta.',
          'Te cubrirá con sus plumas, bajo sus alas te refugiarás: su brazo es escudo y armadura. No temerás el espanto nocturno, ni la flecha que vuela de día, ni la peste que se desliza en las tinieblas.',
          'Porque hiciste del Señor tu refugio, tomaste al Altísimo por defensa, no se te acercará la desgracia, ni la plaga llegará hasta tu tienda, porque a sus ángeles ha dado órdenes para que te guarden en tus caminos.',
          '«Se puso junto a mí: lo libraré; lo protegeré porque conoce mi nombre, me invocará y lo escucharé. Con él estaré en la tribulación, lo defenderé, lo glorificaré, lo saciaré de largos días y le haré ver mi salvación.»',
        ],
        doxology: DOXOLOGY,
        tone: 'Tono solemne y sereno',
      },
    ],
  };

  const canticleByHour: Partial<
    Record<
      CanonicalHour,
      {
        name: string;
        reference: string;
        antiphon: string;
        stanzas: string[];
        doxology: string;
      }
    >
  > = {
    laudes: {
      name: 'Cántico Evangélico — Benedictus',
      reference: 'Lc 1, 68-79',
      antiphon:
        day.season === 'Adviento'
          ? 'Prepárenle el camino al Señor, allanen sus senderos; todos verán la salvación de Dios.'
          : 'Bendito sea el Señor, Dios de Israel, porque ha visitado y redimido a su pueblo.',
      stanzas: [
        'Bendito sea el Señor, Dios de Israel, porque ha visitado y redimido a su pueblo, suscitándonos una fuerza de salvación en la casa de David, su siervo, según lo había predicho desde antiguo por boca de sus santos profetas.',
        'Es la salvación que nos libra de nuestros enemigos y de la mano de todos los que nos odian; ha realizado así la misericordia que tuvo con nuestros padres, recordando su santa alianza y el juramento que juró a nuestro padre Abraham.',
        'Para concedernos que, libres de temor, arrancados de la mano de los enemigos, le sirvamos con santidad y justicia, en su presencia, todos nuestros días.',
        'Y a ti, niño, te llamarán Profeta del Altísimo, porque irás delante del Señor a preparar sus caminos, anunciando a su pueblo la salvación, el perdón de sus pecados.',
        'Por la entrañable misericordia de nuestro Dios, nos visitará el sol que nace de lo alto, para iluminar a los que viven en tinieblas y en sombra de muerte, para guiar nuestros pasos por el camino de la paz.',
      ],
      doxology: DOXOLOGY,
    },
    visperas: {
      name: 'Cántico Evangélico — Magníficat',
      reference: 'Lc 1, 46-55',
      antiphon:
        day.season === 'Adviento'
          ? 'Proclama mi alma la grandeza del Señor; dichosa tú que has creído, porque se cumplirá lo que el Señor te anunció.'
          : 'Proclama mi alma la grandeza del Señor, y se alegra mi espíritu en Dios mi Salvador.',
      stanzas: [
        'Proclama mi alma la grandeza del Señor, se alegra mi espíritu en Dios, mi salvador; porque ha mirado la humillación de su esclava.',
        'Desde ahora me felicitarán todas las generaciones, porque el Poderoso ha hecho obras grandes por mí: su nombre es santo, y su misericordia llega a sus fieles de generación en generación.',
        'Él hace proezas con su brazo: dispersa a los soberbios de corazón, derriba del trono a los poderosos y enaltece a los humildes; a los hambrientos los colma de bienes y a los ricos los despide vacíos.',
        'Auxilia a Israel, su siervo, acordándose de la misericordia —como lo había prometido a nuestros padres— en favor de Abraham y su descendencia por siempre.',
      ],
      doxology: DOXOLOGY,
    },
    completas: {
      name: 'Cántico Evangélico — Nunc Dimittis',
      reference: 'Lc 2, 29-32',
      antiphon:
        'Sálvanos, Señor, despiertos; protégenos mientras dormimos, para que velemos con Cristo y descansemos en paz.',
      stanzas: [
        'Ahora, Señor, según tu promesa, puedes dejar a tu siervo irse en paz.',
        'Porque mis ojos han visto a tu Salvador, a quien has presentado ante todos los pueblos: luz para alumbrar a las naciones y gloria de tu pueblo Israel.',
      ],
      doxology: DOXOLOGY,
    },
  };

  const shortReadingByHour: HourPreparation['shortReading'] =
    hour === 'oficio'
      ? {
          label: 'Primera Lectura (Bíblica)',
          citation: day.season === 'Adviento' ? 'Is 45, 1-8. 18-25' : 'Ef 1, 3-14',
          paragraphs:
            day.season === 'Adviento'
              ? [
                  'Así dice el Señor a su ungido, a Ciro, a quien tomó de la diestra para doblegar ante él las naciones: «Yo iré delante de ti y allanaré los cerros; romperé las puertas de bronce y arrancaré los cerrojos de hierro. Por amor a Jacob, mi siervo, y a Israel, mi elegido, te llamé por tu nombre y te di un título de honor, aunque no me conocías.»',
                  '«Yo soy el Señor y no hay otro; fuera de mí no hay ningún dios. Yo formo la luz y creo las tinieblas, hago la paz y permito el mal; yo, el Señor, realizo todo esto. Cielos, destilen el rocío desde lo alto; nubes, derramen la justicia; ábrase la tierra y brote la salvación, y germine con ella la justicia. Yo, el Señor, lo he creado.»',
                ]
              : [
                  'Bendito sea Dios, Padre de nuestro Señor Jesucristo, que nos ha bendecido en Cristo con toda clase de bendiciones espirituales en los cielos. Él nos eligió en Cristo antes de la fundación del mundo para que fuésemos santos e irreprochables ante él por el amor.',
                  'Nos destinó de antemano a ser hijos adoptivos suyos por medio de Jesucristo, según el beneplácito de su voluntad, para alabanza de la gloria de su gracia, con la que nos agració en el Amado.',
                ],
          responsory: [
            'R/. Destilen, cielos, el rocío de lo alto; nubes, derramen al Justo. * Ábrase la tierra y brote el Salvador.',
            'V/. Que la justicia marche delante de él y la paz siga sus pasos. * Ábrase la tierra y brote el Salvador.',
          ],
        }
      : {
          label: 'Lectura Breve',
          citation: day.season === 'Adviento' ? 'Sant 5, 7-8' : 'Rm 12, 1-2',
          paragraphs: [
            day.season === 'Adviento'
              ? 'Tengan paciencia, hermanos, hasta la venida del Señor. Miren al labrador cómo espera el fruto precioso de la tierra, aguardando con paciencia hasta que reciba la lluvia temprana y la tardía. Tengan también ustedes paciencia y fortalezcan sus corazones, porque la venida del Señor está cerca.'
              : 'Hermanos, por la misericordia de Dios les ruego que presenten sus cuerpos como sacrificio vivo, santo y agradable a Dios: este es su culto espiritual. No se amolden a este mundo; al contrario, transfórmense mediante la renovación de su mente, para que disciernan cuál es la voluntad de Dios, lo bueno, lo agradable y lo perfecto.',
          ],
          responsory:
            hour === 'laudes'
              ? [
                  'V/. Cristo, Hijo de Dios vivo, ten piedad de nosotros. R/. Cristo, Hijo de Dios vivo, ten piedad de nosotros.',
                  'V/. Tú que estás pronto a venir al mundo. R/. Ten piedad de nosotros.',
                  'V/. Gloria al Padre, y al Hijo, y al Espíritu Santo. R/. Cristo, Hijo de Dios vivo, ten piedad de nosotros.',
                ]
              : [
                  'V/. En tus manos, Señor, encomiendo mi espíritu. R/. En tus manos, Señor, encomiendo mi espíritu.',
                  'V/. Tú, el Dios leal, nos librarás. R/. Encomiendo mi espíritu.',
                  'V/. Gloria al Padre, y al Hijo, y al Espíritu Santo. R/. En tus manos, Señor, encomiendo mi espíritu.',
                ],
        };

  return {
    hour,
    hourLabel: hourNames[hour],
    openingVerse:
      hour === 'oficio' || hour === 'laudes'
        ? `Señor, ábreme los labios. / R/. Y mi boca proclamará tu alabanza. (${psalterTag})`
        : `Dios mío, ven en mi auxilio. / R/. Señor, date prisa en socorrerme. (${psalterTag})`,
    invitatory:
      hour === 'oficio' || hour === 'laudes'
        ? {
            antiphon: invitatoryAntiphon,
            psalmTitle: INVITATORY_PSALM_94.psalmTitle,
            stanzas: INVITATORY_PSALM_94.stanzas,
          }
        : undefined,
    hymn: hymns[hour],
    psalms: psalmsByHour[hour],
    shortReading: shortReadingByHour,
    patristicReading:
      hour === 'oficio'
        ? {
            author: 'San Bernardo de Claraval',
            work: 'Sermón 5 en el Adviento del Señor, 1-3',
            title: 'La triple venida del Señor en la historia y en el alma',
            paragraphs: [
              'Conocemos una triple venida del Señor. Además de la primera y de la última, hay una venida intermedia. Aquellas dos son visibles, pero esta no lo es. En la primera se manifestó en la tierra y convivió con los hombres, cuando, según su propio testimonio, lo vieron y lo odiaron. En la última, todo hombre verá la salvación de Dios y mirarán al que traspasaron.',
              'La venida intermedia está oculta, y en ella solo los elegidos lo ven dentro de sí mismos, y sus almas se salvan. En la primera vino en la carne y en la debilidad; en esta intermedia viene en espíritu y en poder; en la última vendrá en gloria y majestad.',
              'Esta venida intermedia es como el camino que une la primera con la última: en la primera fue nuestra redención; en la última se manifestará como nuestra vida; en esta intermedia es nuestro descanso y nuestra consolación. Si alguien pregunta si es verdad lo que decimos de esta venida intermedia, escuche al mismo Señor: «El que me ama guardará mi palabra, y mi Padre lo amará, y vendremos a él.»',
            ],
            responsory: [
              'R/. Alégrense, cielos, y exulte la tierra, porque viene nuestro Señor. * Y tendrá compasión de sus pobres.',
              'V/. En sus días florecerá la justicia y abundará la paz. * Y tendrá compasión de sus pobres.',
            ],
          }
        : undefined,
    teDeum:
      hour === 'oficio' && isSolemnOrFeast
        ? TE_DEUM_HYMN
        : undefined,
    canticle: canticleByHour[hour],
    preces: {
      intro:
        hour === 'visperas'
          ? 'Oremos con confianza a Cristo Señor, esperanza y luz de las naciones, diciendo:'
          : 'Bendigamos al Señor que renueva nuestra esperanza al comenzar la jornada, y supliquémosle:',
      response: 'R/. Escúchanos, Señor, y ven a salvarnos.',
      intentions: [
        'Por la Iglesia peregrina en México y por nuestro Obispo, para que guíen al pueblo con sabiduría evangélica.',
        'Por nuestro Seminario, formadores y hermanos seminaristas, para que crezcamos en docilidad al Espíritu y amor pastoral.',
        'Por los enfermos, los migrantes y quienes sufren violencia en nuestra patria, para que hallen consuelo y justicia.',
        'Por las vocaciones sacerdotales y religiosas, para que haya obreros generosos y fieles en la mies del Señor.',
      ],
    },
    lordsPrayer: hour === 'laudes' || hour === 'visperas' ? LORDS_PRAYER : undefined,
    concludingPrayer: euchology.colecta,
    blessingAndDismissal:
      hour === 'completas'
        ? 'El Señor todopoderoso nos conceda una noche tranquila y una santa muerte. R/. Amén.'
        : 'El Señor nos bendiga, nos guarde de todo mal y nos lleve a la vida eterna. R/. Amén. — Podemos ir en paz.',
    marianAntiphon: hour === 'completas' ? buildMarianAntiphon(day.season) : undefined,
    rubricSuggestion: isSolemnOrFeast
      ? 'Rúbrica (OGLH): En Solemnidades y Fiestas se toma la salmodia del Domingo de la semana I y en el Oficio de Lectura se reza o canta el himno «Te Deum» antes de la oración conclusiva.'
      : `Rúbrica (CEM / OGLH): ${day.cemNote}`,
  };
}

export function buildCompleteDailyReadings(
  day: LiturgicalDayInfo,
  variant: 'feria' | 'propio_santo'
): DailyReadings {
  if (variant === 'propio_santo') {
    return {
      optionLabel: 'Lecturas del Propio / Común de Santos o Pastores',
      primeraLectura: {
        id: 'propio-1',
        label: 'Primera Lectura (Común de Pastores / Santos)',
        citation: '2 Cor 4, 1-2. 5-7',
        title: 'Llevamos este tesoro en vasijas de barro',
        paragraphs: [
          'Hermanos: Ya que por misericordia de Dios tenemos este ministerio, no nos acobardamos. Al contrario, rechazamos todo proceder oculto y vergonzoso, sin andar con astucias ni falsificar la palabra de Dios, sino recomendándonos a la conciencia de todos delante de Dios mediante la manifestación de la verdad.',
          'Porque no nos predicamos a nosotros mismos, sino a Cristo Jesús como Señor, y a nosotros como siervos suyos por Jesús. Pues el mismo Dios que dijo: «De las tinieblas brille la luz», ha brillado en nuestros corazones para que iluminemos con el conocimiento de la gloria de Dios reflejada en el rostro de Cristo.',
          'Pero llevamos este tesoro en vasijas de barro, para que se vea que esa fuerza extraordinaria es de Dios y no procede de nosotros.',
        ],
      },
      salmoResponsorial: {
        id: 'propio-salmo',
        label: 'Salmo Responsorial',
        citation: 'Salmo 125 (126), 1-6',
        title: 'Los que sembraban con lágrimas cosechan entre cantares',
        response: 'R/. Grandes cosas ha hecho el Señor por nosotros; estamos alegres.',
        paragraphs: [],
        stanzas: [
          'Cuando el Señor cambió la suerte de Sión, nos parecía soñar: la boca se nos llenaba de risas, la lengua de cantares.',
          'Hasta los gentiles decían: «El Señor ha estado grande con ellos.» El Señor ha estado grande con nosotros, y estamos alegres.',
          'Que el Señor cambie nuestra suerte, como los torrentes del Negueb. Los que sembraban con lágrimas cosechan entre cantares.',
          'Al ir, iba llorando, llevando la semilla; al volver, vuelve cantando, trayendo sus gavillas.',
        ],
      },
      segundaLectura: {
        id: 'propio-2',
        label: 'Segunda Lectura (Opcional en Solemnidades y Fiestas)',
        citation: 'Ef 4, 1-7. 11-13',
        title: 'Un solo Señor, una sola fe, un solo bautismo',
        paragraphs: [
          'Hermanos: Yo, el prisionero por el Señor, les ruego que caminen como pide la vocación a la que han sido llamados: sean siempre humildes y amables, sean comprensivos, sobrellevándose mutuamente con amor, esforzándose por mantener la unidad del Espíritu con el vínculo de la paz.',
          'Un solo cuerpo y un solo Espíritu, como una sola es la esperanza de la vocación a la que fueron llamados. Un Señor, una fe, un bautismo. Un Dios, Padre de todos, que está sobre todos, actúa por medio de todos y está en todos.',
          'Y él mismo constituyó a unos apóstoles, a otros profetas, a otros evangelistas, a otros pastores y maestros, para perfeccionar a los santos en la obra del ministerio y edificar el cuerpo de Cristo, hasta que lleguemos todos a la unidad de la fe y del conocimiento del Hijo de Dios.',
        ],
      },
      aclamacion: 'Aleluya, aleluya. Vayan y den fruto, un fruto que permanezca, dice el Señor. Aleluya.',
      evangelio: {
        id: 'propio-evangelio',
        label: 'Santo Evangelio',
        citation: 'Jn 15, 9-17',
        title: 'Permanezcan en mi amor; ya no los llamo siervos, sino amigos',
        paragraphs: [
          'En aquel tiempo, dijo Jesús a sus discípulos: «Como el Padre me amó, así los he amado yo; permanezcan en mi amor. Si guardan mis mandamientos, permanecerán en mi amor, como yo he guardado los mandamientos de mi Padre y permanezco en su amor.',
          'Les he dicho estas cosas para que mi alegría esté en ustedes y su alegría sea plena. Este es mi mandamiento: que se amen unos a otros como yo los he amado. Nadie tiene amor más grande que el que da la vida por sus amigos.',
          'Ustedes son mis amigos si hacen lo que yo les mando. Ya no los llamo siervos, porque el siervo no sabe lo que hace su señor; a ustedes los llamo amigos, porque todo lo que he oído a mi Padre se lo he dado a conocer.',
          'No me eligieron ustedes a mí; fui yo quien los elegí a ustedes y los destiné para que vayan y den fruto, y su fruto permanezca. Así todo lo que pidan al Padre en mi nombre se lo concederá. Esto les mando: que se amen unos a otros.»',
        ],
      },
      euchologyNote: `Eucología sugerida (CEM): Si se celebra memoria, fiesta o votación pastoral, usar las oraciones del Común correspondiente conservando el prefacio del tiempo (${day.season}).`,
    };
  }

  if (day.season === 'Adviento') {
    const mmdd = day.date.slice(5);

    if (mmdd === '12-16') {
      return {
        optionLabel: `Lecturas completas de la Feria (${day.weekLabel})`,
        primeraLectura: {
          id: 'feria-1216-1',
          label: 'Primera Lectura',
          citation: 'Is 45, 6-8. 18. 21-25',
          title: 'Del libro del profeta Isaías — «Dejen, cielos, caer su rocío»',
          paragraphs: [
            '«Yo soy el Señor y no hay otro. Yo soy el artífice de la luz y el creador de las tinieblas, el autor de la felicidad y el hacedor de la desgracia; yo, el Señor, hago todo esto. Dejen, cielos, caer su rocío y que las nubes lluevan al justo; que la tierra se abra y haga germinar al salvador y que brote juntamente la justicia. Yo, el Señor, he creado todo esto».',
            'Esto dice el Señor, el que creó los cielos, el mismo Dios que plasmó y consolidó la tierra; él no la hizo para que quedara vacía, sino para que fuera habitada: «Yo soy el Señor y no hay otro. Fuera de mí no hay otro Dios. Soy un Dios justo y salvador y no hay otro fuera de mí.',
            'Vuélvanse a mí y serán salvados, pueblos todos de la tierra, porque yo soy Dios y no hay otro. Ante mí se doblará toda rodilla y por mí jurará toda lengua, diciendo: "Sólo el Señor es justo y poderoso". Gracias al Señor, triunfarán gloriosamente todos los descendientes de Israel».',
          ],
        },
        salmoResponsorial: {
          id: 'feria-1216-salmo',
          label: 'Salmo Responsorial',
          citation: 'Salmo 84 (85), 9ab-10. 11-12. 13-14',
          title: 'Salmo 84 — Está ya cerca nuestra salvación',
          response: 'R/. ¡Dejen, cielos, caer su rocío y que las nubes lluevan al justo!',
          paragraphs: [],
          stanzas: [
            'Escucharé las palabras del Señor, palabras de paz para su pueblo santo. Está ya cerca nuestra salvación y la gloria del Señor habitará en la tierra.',
            'La misericordia y la verdad se encontraron, la justicia y la paz se besaron, la fidelidad brotó en la tierra y la justicia vino del cielo.',
            'Cuando el Señor nos muestre su bondad, nuestra tierra producirá su fruto. La justicia le abrirá camino al Señor e irá siguiendo sus pisadas.',
          ],
        },
        aclamacion:
          'Aleluya, aleluya. Levanta tu voz para anunciar la buena nueva: ya viene el Señor, nuestro Dios, con todo su poder. Aleluya.',
        evangelio: {
          id: 'feria-1216-ev',
          label: 'Santo Evangelio',
          citation: 'Lc 7, 19-23',
          title: 'Del santo Evangelio según san Lucas — «Vayan a contarle a Juan lo que han visto y oído»',
          paragraphs: [
            'En aquel tiempo, Juan envió a dos de sus discípulos a preguntar a Jesús: «¿Eres tú el que ha de venir o tenemos que esperar a otro?» Cuando llegaron a donde estaba Jesús, le dijeron: «Juan el Bautista nos ha mandado a preguntarte si eres tú el que ha de venir o tenemos que esperar a otro».',
            'En aquel momento, Jesús curó a muchos de varias enfermedades y dolencias y de espíritus malignos, y a muchos ciegos les concedió la vista.',
            'Después contestó a los enviados: «Vayan a contarle a Juan lo que han visto y oído: los ciegos ven, los cojos andan, los leprosos quedan limpios, los sordos oyen, los muertos resucitan y a los pobres se les anuncia el Evangelio. Dichoso el que no se escandalice de mí».',
          ],
        },
        euchologyNote: `Sugerencia CEM: Emplear la Oración Colecta propia del 16 de diciembre (${day.weekLabel}), unida al Prefacio de Adviento I o II.`,
      };
    }

    if (mmdd === '12-17') {
      return {
        optionLabel: `Lecturas completas de la Feria Mayor (${day.celebrationTitle})`,
        primeraLectura: {
          id: 'feria-1217-1',
          label: 'Primera Lectura',
          citation: 'Gn 49, 2. 8-10',
          title: 'Del libro del Génesis — El cetro no se apartará de Judá',
          paragraphs: [
            'En aquellos días, Jacob llamó a sus hijos y les dijo: «Reúnanse y escuchen, hijos de Jacob; escuchen a Israel, su padre.',
            'A ti, Judá, te alabarán tus hermanos; pondrás tu mano sobre el cuello de tus enemigos, y los hijos de tu padre se inclinarán ante ti. Judá es un cachorro de león; de la presa has vuelto, hijo mío. Se agacha y se tiende como león o como leona: ¿quién se atreverá a despertarlo?',
            'No se apartará de Judá el cetro ni el bastón de mando de entre sus pies, hasta que venga aquel a quien le pertenece, a quien rendirán homenaje las naciones».',
          ],
        },
        salmoResponsorial: {
          id: 'feria-1217-salmo',
          label: 'Salmo Responsorial',
          citation: 'Salmo 71 (72), 1-2. 3-4ab. 7-8. 17',
          title: 'Salmo 71 — Que en sus días florezca la justicia',
          response: 'R/. Ven, Señor, rey de justicia y de paz.',
          paragraphs: [],
          stanzas: [
            'Dios mío, confía tu juicio al rey, tu justicia al hijo de reyes, para que rija a tu pueblo con justicia, a tus humildes con rectitud.',
            'Que en sus días florezca la justicia y la paz abunde eternamente. Que domine de mar a mar, del Gran Río al confín de la tierra.',
            'Que su nombre sea eterno y su fama dure como el sol; que él sea la bendición de todos los pueblos y lo proclamen dichoso todas las naciones.',
          ],
        },
        aclamacion:
          'Aleluya, aleluya. Oh Sabiduría, que brotaste de los labios del Altísimo: ven a enseñarnos el camino de la prudencia. Aleluya.',
        evangelio: {
          id: 'feria-1217-ev',
          label: 'Santo Evangelio',
          citation: 'Mt 1, 1-17',
          title: 'Genealogía de Jesucristo, hijo de David, hijo de Abrahán',
          paragraphs: [
            'Libro de la genealogía de Jesucristo, hijo de David, hijo de Abrahán: Abrahán engendró a Isaac, Isaac a Jacob, Jacob a Judá y a sus hermanos.',
            'Salmón engendró de Rahab a Booz; Booz engendró de Rut a Obed; Obed a Jesé, y Jesé engendró al rey David. David engendró a Salomón de la que fue mujer de Urías.',
            'Jacob engendró a José, el esposo de María, de la cual nació Jesús, llamado Cristo. Así que las generaciones desde Abrahán hasta David fueron catorce; desde David hasta la deportación a Babilonia, catorce; y desde la deportación a Babilonia hasta Cristo, catorce.',
          ],
        },
        euchologyNote: `Sugerencia CEM: Feria Mayor de Adviento (17 de diciembre, Antífona "O Sapientia"). Se utiliza el Prefacio de Adviento II.`,
      };
    }

    if (mmdd === '12-20') {
      return {
        optionLabel: `Lecturas del IV Domingo de Adviento (${day.cycleSunday})`,
        primeraLectura: {
          id: 'dom-1220-1',
          label: 'Primera Lectura',
          citation: '2 Sam 7, 1-5. 8b-12. 14a. 16',
          title: 'Del segundo libro de Samuel — La promesa del reino eterno de David',
          paragraphs: [
            'Tan pronto como el rey David se instaló en su palacio y el Señor le concedió descanso de todos sus enemigos, dijo al profeta Natán: «Mira, yo habito en una casa de cedro, mientras el arca de Dios habita en una tienda de campaña».',
            'Aquella noche vino la palabra del Señor a Natán: «Ve y dile a mi siervo David: Así dice el Señor: Yo te saqué de los apriscos, de andar tras las ovejas, para que fueras jefe de mi pueblo Israel.',
            'Cuando se cumplan tus días y reposes con tus padres, suscitaré un descendiente tuyo después de ti, salido de tus entrañas, y consolidaré su reino. Tu casa y tu reino durarán por siempre en mi presencia, y tu trono permanecerá eternamente».',
          ],
        },
        salmoResponsorial: {
          id: 'dom-1220-salmo',
          label: 'Salmo Responsorial',
          citation: 'Salmo 88 (89), 2-3. 4-5. 27 y 29',
          title: 'Salmo 88 — Proclamaré sin cesar la misericordia del Señor',
          response: 'R/. Proclamaré sin cesar la misericordia del Señor.',
          paragraphs: [],
          stanzas: [
            'Proclamaré sin cesar la misericordia del Señor, y daré a conocer que su fidelidad es eterna; pues el Señor ha dicho: «Mi amor es para siempre y mi lealtad más firme que los cielos».',
            '«Un pacto he hecho con mi elegido, un juramento a mi siervo David: estableceré tu linaje para siempre y afirmaré tu trono por todas las edades».',
            '«Él me invocará: "Tú eres mi Padre, mi Dios, la roca de mi salvación". Conservaré eternamente mi amor hacia él y mi alianza con él será inviolable».',
          ],
        },
        segundaLectura: {
          id: 'dom-1220-2',
          label: 'Segunda Lectura',
          citation: 'Rm 16, 25-27',
          title: 'De la carta del apóstol san Pablo a los romanos — El misterio mantenido en secreto',
          paragraphs: [
            'Hermanos: Al que puede fortalecerlos según el Evangelio que yo predico y el anuncio de Jesucristo, conforme a la revelación del misterio mantenido en secreto durante siglos eternos,',
            'pero manifestado ahora y dado a conocer por medio de las Escrituras proféticas, según el mandato del Dios eterno, a todas las naciones para que respondan con la obediencia de la fe:',
            'a Dios, único sabio, por Jesucristo, sea la gloria por los siglos de los siglos. Amén.',
          ],
        },
        aclamacion:
          'Aleluya, aleluya. Aquí está la esclava del Señor; hágase en mí según tu palabra. Aleluya.',
        evangelio: {
          id: 'dom-1220-ev',
          label: 'Santo Evangelio',
          citation: 'Lc 1, 26-38',
          title: 'La Anunciación del Señor a la Virgen María',
          paragraphs: [
            'En aquel tiempo, el ángel Gabriel fue enviado por Dios a una ciudad de Galilea, llamada Nazaret, a una virgen desposada con un varón de la estirpe de David, llamado José. La virgen se llamaba María.',
            'Entró el ángel a donde ella estaba y le dijo: «Alégrate, llena de gracia, el Señor está contigo». Ella se turbó al oír estas palabras y pensaba qué significaría aquel saludo. El ángel le dijo: «No temas, María, porque has hallado gracia delante de Dios: vas a concebir y a dar a luz un hijo y le pondrás por nombre Jesús».',
            'Entonces dijo María: «He aquí la esclava del Señor; hágase en mí según tu palabra». Y el ángel se retiró de su presencia.',
          ],
        },
        euchologyNote: `Sugerencia CEM: IV Domingo de Adviento. Se proclaman las tres lecturas (con Segunda Lectura de Romanos) y se reza el Credo.`,
      };
    }

    return {
      optionLabel: `Lecturas completas de la Feria (${day.weekLabel})`,
      primeraLectura: {
        id: 'feria-1',
        label: 'Primera Lectura',
        citation: 'Sof 3, 1-2. 9-13',
        title: 'Un pueblo humilde y pobre buscará refugio en el nombre del Señor',
        paragraphs: [
          'Así dice el Señor: «¡Ay de la ciudad rebelde, manchada y opresora! No escuchó la voz, no aceptó la corrección, no confió en el Señor ni se acercó a su Dios.',
          'Entonces daré a los pueblos labios puros, para que todos invoquen el nombre del Señor y le sirvan de común acuerdo. Desde más allá de los ríos de Etiopía, mis suplicantes, la hija de mis dispersos, me traerán ofrendas.',
          'Aquel día no tendrás que avergonzarte de todas las rebeldías con que pecaste contra mí, porque entonces quitaré de en medio de ti a tus arrogantes fanfarrones y no volverás a enorgullecerte en mi santo monte.',
          'Dejaré en medio de ti un pueblo humilde y pobre, que buscará refugio en el nombre del Señor. El resto de Israel no cometerá injusticias ni dirá mentiras; en su boca no habrá lengua engañosa. Pastarán y reposarán sin que nadie los espante.»',
        ],
      },
      salmoResponsorial: {
        id: 'feria-salmo',
        label: 'Salmo Responsorial',
        citation: 'Salmo 33 (34), 2-3. 6-7. 17-19. 23',
        title: 'El pobre gritó y el Señor lo escuchó',
        response: 'R/. Si el afligido invoca al Señor, él lo escucha.',
        paragraphs: [],
        stanzas: [
          'Bendeciré al Señor en todo momento, su alabanza estará siempre en mi boca; mi alma se gloría en el Señor: que los humildes lo escuchen y se alegren.',
          'Contemplen al Señor y quedarán radiantes, su rostro no se avergonzará. Este pobre gritó y el Señor lo escuchó, y lo salvó de todas sus angustias.',
          'El Señor se enfrenta con los malhechores, para borrar de la tierra su memoria. Cuando claman los justos, el Señor los escucha y los libra de todas sus angustias.',
          'El Señor está cerca de los atribulados, salva a los abatidos. El Señor redime la vida de sus siervos; no será castigado quien se acoge a él.',
        ],
      },
      aclamacion:
        'Aleluya, aleluya. Ven, Señor, no tardes más; perdona los pecados de tu pueblo. Aleluya.',
      evangelio: {
        id: 'feria-evangelio',
        label: 'Santo Evangelio',
        citation: 'Mt 21, 28-32',
        title: 'La parábola de los dos hijos: la conversión de obras y no solo de palabras',
        paragraphs: [
          'En aquel tiempo, dijo Jesús a los sumos sacerdotes y a los ancianos del pueblo: «¿Qué les parece? Un hombre tenía dos hijos. Acercándose al primero, le dijo: "Hijo, ve hoy a trabajar en la viña". Él le contestó: "No quiero". Pero después se arrepintió y fue.',
          'Acercándose al segundo, le dijo lo mismo. Él le contestó: "Voy, señor". Pero no fue. ¿Cuál de los dos cumplió la voluntad del padre?» Contestaron: «El primero».',
          'Jesús les dijo: «En verdad les digo que los publicanos y las prostitutas van por delante de ustedes en el reino de Dios. Porque vino Juan a ustedes enseñándoles el camino de la justicia y no le creyeron; en cambio, los publicanos y las prostitutas le creyeron. Y ustedes, ni siquiera después de ver esto se arrepintieron ni le creyeron.»',
        ],
      },
      euchologyNote: `Sugerencia CEM: Emplear la Oración Colecta propia de ${day.weekLabel}, ${day.weekdayName}, unida al Prefacio de Adviento I o II.`,
    };
  }

  return {
    optionLabel: `Lecturas completas del día (${day.weekLabel} · ${day.cycleWeekday})`,
    primeraLectura: {
      id: 'feria-ord-1',
      label: 'Primera Lectura',
      citation: 'Sir 44, 1. 10-15',
      title: 'La alianza fiel de generación en generación',
      paragraphs: [
        'Elogiemos a los hombres ilustres, a nuestros antepasados por orden de generaciones. Ellos fueron hombres de bien, cuyas obras de justicia no han caído en el olvido.',
        'En su descendencia permanece la rica herencia de su posteridad; su descendencia se mantiene fiel a la alianza, y sus hijos también por amor a ellos. Su linaje permanecerá para siempre, y su gloria no se borrará.',
        'Sus cuerpos fueron sepultados en paz, y su nombre vive por generaciones. Los pueblos narran su sabiduría, y la asamblea proclama su alabanza.',
      ],
    },
    salmoResponsorial: {
      id: 'feria-ord-salmo',
      label: 'Salmo Responsorial',
      citation: 'Salmo 102 (103), 1-4. 8. 13-14',
      title: 'El Señor es compasivo y misericordioso',
      response: 'R/. El Señor es compasivo y misericordioso.',
      paragraphs: [],
      stanzas: [
        'Bendice, alma mía, al Señor, y todo mi ser a su santo nombre; bendice, alma mía, al Señor, y no olvides sus beneficios.',
        'Él perdona todas tus culpas y cura todas tus enfermedades; él rescata tu vida de la fosa y te colma de gracia y de ternura.',
        'El Señor es compasivo y misericordioso, lento a la ira y rico en clemencia. Como un padre siente ternura por sus hijos, siente el Señor ternura por sus fieles; porque él conoce nuestra masa, se acuerda de que somos barro.',
      ],
    },
    aclamacion:
      'Aleluya, aleluya. Tu palabra, Señor, es la verdad; santifícanos en la verdad. Aleluya.',
    evangelio: {
      id: 'feria-ord-evangelio',
      label: 'Santo Evangelio',
      citation: 'Mc 10, 42-45',
      title: 'El Hijo del hombre no vino a ser servido, sino a servir',
      paragraphs: [
        'En aquel tiempo, Jesús llamó a los Doce y les dijo: «Saben que los que son reconocidos como jefes de las naciones las gobiernan como señores absolutos, y los grandes las oprimen con su poder.',
        'Pero no ha de ser así entre ustedes; al contrario, el que quiera llegar a ser grande entre ustedes, será su servidor, y el que quiera ser el primero entre ustedes, será esclavo de todos.',
        'Porque tampoco el Hijo del hombre ha venido a ser servido, sino a servir y a dar su vida en rescate por todos.»',
      ],
    },
    euchologyNote: `Sugerencia CEM: Tomar la eucología de la feria correspondiente (${day.weekLabel}) o la propia de la memoria del día.`,
  };
}
