import React from 'react';

export type CatholicSymbolName =
  | 'chiRho'
  | 'alphaOmega'
  | 'liturgicalSun'
  | 'chaliceHost'
  | 'openGospel'
  | 'psalmHarp'
  | 'ichthys'
  | 'palmMartyr'
  | 'papalKeys'
  | 'marianMonogram'
  | 'holySpiritDove'
  | 'sacredHeart'
  | 'amboScroll'
  | 'ritualCross'
  | 'anointingVessel'
  | 'mitreStaff'
  | 'guadalupeRose'
  | 'anchorCross'
  | 'trefoilCross'
  | 'globeCross'
  | 'incenseThurible'
  | 'fleurDeLis'
  | 'wheatGrapes';

interface CatholicEmblemProps {
  name: CatholicSymbolName;
  className?: string;
  label?: string;
}

const SYMBOL_LABELS: Record<CatholicSymbolName, string> = {
  chiRho: 'Crismón (Chi-Rho)',
  alphaOmega: 'Alfa y Omega',
  liturgicalSun: 'Custodia solar',
  chaliceHost: 'Cáliz y Sagrada Hostia',
  openGospel: 'Evangeliario abierto',
  psalmHarp: 'Lira de David',
  ichthys: 'Ichthys',
  palmMartyr: 'Palma del martirio',
  papalKeys: 'Llaves de San Pedro',
  marianMonogram: 'Monograma mariano AM',
  holySpiritDove: 'Paloma del Espíritu Santo',
  sacredHeart: 'Sagrado Corazón de Jesús',
  amboScroll: 'Rollo de la Palabra',
  ritualCross: 'Cruz de Jerusalén',
  anointingVessel: 'Crismera de los óleos',
  mitreStaff: 'Báculo pastoral',
  guadalupeRose: 'Rosa y estrella mariana',
  anchorCross: 'Cruz ancla de la esperanza',
  trefoilCross: 'Cruz trebolada',
  globeCross: 'Cruz sobre el orbe',
  incenseThurible: 'Incensario litúrgico',
  fleurDeLis: 'Flor de lis mariana',
  wheatGrapes: 'Pan y espiga eucarística',
};

function renderSymbolGlyph(name: CatholicSymbolName): React.ReactNode {
  switch (name) {
    case 'chiRho':
      return (
        <path
          d="M32 13v38M32 14c7 0 11 3.5 11 8.5S39 31 32 31M18 22l28 20M46 22L18 42"
          stroke="#9E1C20"
          strokeWidth="2.4"
          strokeLinecap="round"
        />
      );

    case 'alphaOmega':
      return (
        <>
          <path
            d="M32 14v12M27 19h10"
            stroke="#B88C32"
            strokeWidth="1.9"
            strokeLinecap="round"
          />
          <path
            d="M16.5 44L22.5 28L28.5 44M18.8 39H26.2"
            stroke="#9E1C20"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M35.5 44H39C36.6 41.8 35.8 39 35.8 36.2C35.8 32 38.6 28.5 42.5 28.5C46.4 28.5 49.2 32 49.2 36.2C49.2 39 48.4 41.8 46 44H49.5"
            stroke="#9E1C20"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      );

    case 'liturgicalSun':
      return (
        <>
          <circle cx="32" cy="32" r="7" stroke="#9E1C20" strokeWidth="2.1" />
          <path
            d="M32 13v7M32 44v7M13 32h7M44 32h7M18.5 18.5l5 5M40.5 40.5l5 5M45.5 18.5l-5 5M23.5 40.5l-5 5"
            stroke="#9E1C20"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M27.5 15.8l2 5M36.5 15.8l-2 5M27.5 48.2l2-5M36.5 48.2l-2-5"
            stroke="#B88C32"
            strokeWidth="1.5"
            strokeLinecap="round"
          />
          <path d="M32 28.5v7M28.5 32h7" stroke="#B88C32" strokeWidth="1.7" strokeLinecap="round" />
        </>
      );

    case 'chaliceHost':
      return (
        <>
          <circle cx="32" cy="20" r="6" stroke="#B88C32" strokeWidth="1.9" />
          <path d="M32 16.5v7M28.5 20h7" stroke="#9E1C20" strokeWidth="1.5" strokeLinecap="round" />
          <path
            d="M22 29h20l-2 8.5c-1.1 4.2-4.4 6.5-8 6.5s-6.9-2.3-8-6.5L22 29z"
            stroke="#9E1C20"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path d="M32 44v6M24 50h16" stroke="#9E1C20" strokeWidth="2.2" strokeLinecap="round" />
        </>
      );

    case 'openGospel':
      return (
        <>
          <path
            d="M32 21c-3.5-2.5-9.5-3.2-15-2v23c5.5-1.2 11.5-.5 15 2 3.5-2.5 9.5-3.2 15-2V19c-5.5-1.2-11.5-.5-15 2z"
            stroke="#9E1C20"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path d="M32 21v23" stroke="#9E1C20" strokeWidth="1.8" strokeLinecap="round" />
          <path
            d="M21 25.5h7M21 30.5h7M21 35.5h6M36 25.5h7M36 30.5h7M36 35.5h6"
            stroke="#B88C32"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <path d="M32 12v5M29.5 14.5h5" stroke="#9E1C20" strokeWidth="1.8" strokeLinecap="round" />
        </>
      );

    case 'psalmHarp':
      return (
        <>
          <path
            d="M22 46h20M24 46V21c0-3 2.5-4 4.5-3 2 1 3.5 3.5 7 3.5 3.5 0 5-2.5 7-2.5v27"
            stroke="#9E1C20"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M28.5 22v24M33 23.5v22.5M37.5 23v23"
            stroke="#B88C32"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <path d="M22 19h5" stroke="#9E1C20" strokeWidth="2.1" strokeLinecap="round" />
        </>
      );

    case 'ichthys':
      return (
        <>
          <path
            d="M15 32c4.8-7.8 12.6-11.2 21.8-9.5 4.2.8 8.2 3.2 12.2 9.5M15 32c4.8 7.8 12.6 11.2 21.8 9.5 4.2-.8 8.2-3.2 12.2-9.5"
            stroke="#9E1C20"
            strokeWidth="2.3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <circle cx="24" cy="30" r="1.6" fill="#9E1C20" />
          <path d="M40 27.5l8 9M40 36.5l8-9" stroke="#9E1C20" strokeWidth="2" strokeLinecap="round" />
          <path d="M28 24.5c2 4.8 2 10.2 0 15" stroke="#B88C32" strokeWidth="1.6" strokeLinecap="round" />
        </>
      );

    case 'palmMartyr':
      return (
        <>
          <path
            d="M24 48c4-11 9-21 17-31"
            stroke="#9E1C20"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <path
            d="M36 23l-7-1M33 27.5l-8.5-.5M29.8 32.5L22 33M27.3 37.5l-6.8 1M36.5 23l4.5 5M33.5 28l4.5 5M30 33l4.5 4.5M27.5 38l4 3.5"
            stroke="#9E1C20"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
          <path d="M20 21l2.2 1.6M20 21l-1.6 2.2M22 14v5M19.5 16.5h5" stroke="#B88C32" strokeWidth="1.6" strokeLinecap="round" />
        </>
      );

    case 'papalKeys':
      return (
        <>
          <path
            d="M22 44L41 21M42 44L23 21"
            stroke="#9E1C20"
            strokeWidth="2.3"
            strokeLinecap="round"
          />
          <circle cx="20.5" cy="45.5" r="3.6" stroke="#9E1C20" strokeWidth="2" />
          <circle cx="43.5" cy="45.5" r="3.6" stroke="#9E1C20" strokeWidth="2" />
          <path
            d="M37.5 21h5v5M26.5 21h-5v5"
            stroke="#9E1C20"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path d="M32 13v8M28.5 16.5h7" stroke="#B88C32" strokeWidth="1.9" strokeLinecap="round" />
        </>
      );

    case 'marianMonogram':
      return (
        <>
          <path
            d="M20 45L32 18L44 45"
            stroke="#9E1C20"
            strokeWidth="2.4"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M21 43V27l11 11 11-11v16"
            stroke="#B88C32"
            strokeWidth="1.8"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M25.5 36.5h13"
            stroke="#9E1C20"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path
            d="M32 12v4M29.8 14h4.4"
            stroke="#9E1C20"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </>
      );

    case 'holySpiritDove':
      return (
        <>
          <path
            d="M32 28c-3-8-10-12-17-10 1.5 6.5 5 11.5 11.5 13.5-5.5 1-10.5 3.8-13.5 8 6.5 0 12.2-1.5 16.5-4.5"
            stroke="#9E1C20"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M32 28c3-8 10-12 17-10-1.5 6.5-5 11.5-11.5 13.5 5.5 1 10.5 3.8 13.5 8-6.5 0-12.2-1.5-16.5-4.5"
            stroke="#9E1C20"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M32 28v15M27 42c1.8 3.2 3.4 4.8 5 6 1.6-1.2 3.2-2.8 5-6"
            stroke="#9E1C20"
            strokeWidth="2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M32 12v5M21 15l2 4M43 15l-2 4"
            stroke="#B88C32"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
        </>
      );

    case 'sacredHeart':
      return (
        <>
          <path
            d="M32 48s-12-7.4-12-16.5c0-4.2 3.2-7.5 7.2-7.5 2.4 0 4 1.2 4.8 2.8.8-1.6 2.4-2.8 4.8-2.8 4 0 7.2 3.3 7.2 7.5C44 40.6 32 48 32 48z"
            stroke="#9E1C20"
            strokeWidth="2.2"
            strokeLinejoin="round"
          />
          <path
            d="M21.5 34.5c3.5-1.2 7-1.2 10.5 0s7 1.2 10.5 0"
            stroke="#B88C32"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
          <path
            d="M32 24c-2.5-2.5-2.5-6.5 0-9 2.5 2.5 2.5 6.5 0 9z"
            stroke="#B88C32"
            strokeWidth="1.8"
            strokeLinejoin="round"
          />
          <path d="M32 11v6M29.5 13.5h5" stroke="#9E1C20" strokeWidth="1.8" strokeLinecap="round" />
        </>
      );

    case 'amboScroll':
      return (
        <>
          <path
            d="M21 18c0-2.2 1.8-4 4-4h18c2.2 0 4 1.8 4 4v2.5h-4V42c0 2.8-2.2 5-5 5H20c-2.8 0-5-2.2-5-5v-2h4V18z"
            stroke="#9E1C20"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M26 24h11M26 30h11M26 36h7"
            stroke="#B88C32"
            strokeWidth="1.7"
            strokeLinecap="round"
          />
          <path d="M38 17v4.5M35.5 19.2h5" stroke="#9E1C20" strokeWidth="1.5" strokeLinecap="round" />
        </>
      );

    case 'ritualCross':
      return (
        <>
          <path
            d="M32 15v34M15 32h34M27 15h10M27 49h10M15 27v10M49 27v10"
            stroke="#9E1C20"
            strokeWidth="2.4"
            strokeLinecap="round"
          />
          <path
            d="M22.5 19.5v6M19.5 22.5h6M41.5 19.5v6M38.5 22.5h6M22.5 38.5v6M19.5 41.5h6M41.5 38.5v6M38.5 41.5h6"
            stroke="#B88C32"
            strokeWidth="1.8"
            strokeLinecap="round"
          />
        </>
      );

    case 'anointingVessel':
      return (
        <>
          <path
            d="M28 17h8M30 17v5l-7 8c-2 2.4-2.5 6.8-.8 10.6 1.5 3.4 5 5.4 9.8 5.4s8.3-2 9.8-5.4c1.7-3.8 1.2-8.2-.8-10.6l-7-8v-5"
            stroke="#9E1C20"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path d="M32 30c-2 2.8-3 4.8-3 6.2a3 3 0 0 0 6 0c0-1.4-1-3.4-3-6.2z" stroke="#B88C32" strokeWidth="1.8" />
          <path d="M32 12v3M30.5 13.5h3" stroke="#9E1C20" strokeWidth="1.6" strokeLinecap="round" />
        </>
      );

    case 'mitreStaff':
      return (
        <>
          <path
            d="M21 48V24c0-5.2 3.8-9 8.5-9 3.6 0 6.5 2.5 6.5 5.8 0 2.5-1.9 4.2-4.2 4.2-2.2 0-3.5-1.5-3.5-3.2"
            stroke="#9E1C20"
            strokeWidth="2.2"
            strokeLinecap="round"
          />
          <path
            d="M36 47l5.5-20L47 47H36z"
            stroke="#9E1C20"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path d="M41.5 32v9M38.5 35.5h6" stroke="#B88C32" strokeWidth="1.7" strokeLinecap="round" />
        </>
      );

    case 'guadalupeRose':
      return (
        <>
          <path
            d="M32 14l2.8 7.5 8 .4-6.2 5 2 7.8L32 30.3l-6.6 4.4 2-7.8-6.2-5 8-.4L32 14z"
            stroke="#B88C32"
            strokeWidth="1.9"
            strokeLinejoin="round"
          />
          <circle cx="32" cy="24.5" r="2.2" fill="#9E1C20" />
          <path
            d="M32 34v14M32 39c-3.5-2.2-6.8-1.8-9 0M32 42c3.5-2.2 6.8-1.8 9 0"
            stroke="#9E1C20"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </>
      );

    case 'anchorCross':
      return (
        <>
          <circle cx="32" cy="17.5" r="3" stroke="#B88C32" strokeWidth="1.9" />
          <path
            d="M32 20.5V46M23.5 27.5h17"
            stroke="#9E1C20"
            strokeWidth="2.3"
            strokeLinecap="round"
          />
          <path
            d="M17.5 37c2.4 6.5 8.1 10.2 14.5 10.2S44.1 43.5 46.5 37M16.5 39.5l1.5-3.2 3.2 1.5M47.5 39.5l-1.5-3.2-3.2 1.5"
            stroke="#9E1C20"
            strokeWidth="2.1"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </>
      );

    case 'trefoilCross':
      return (
        <>
          <path d="M32 18v28M18 32h28" stroke="#9E1C20" strokeWidth="2.4" strokeLinecap="round" />
          <circle cx="32" cy="15.5" r="3" stroke="#9E1C20" strokeWidth="1.8" />
          <circle cx="32" cy="48.5" r="3" stroke="#9E1C20" strokeWidth="1.8" />
          <circle cx="15.5" cy="32" r="3" stroke="#9E1C20" strokeWidth="1.8" />
          <circle cx="48.5" cy="32" r="3" stroke="#9E1C20" strokeWidth="1.8" />
          <circle cx="32" cy="32" r="4.5" stroke="#B88C32" strokeWidth="1.6" />
        </>
      );

    case 'globeCross':
      return (
        <>
          <circle cx="32" cy="37" r="11.5" stroke="#9E1C20" strokeWidth="2.1" />
          <path d="M20.5 37h23" stroke="#B88C32" strokeWidth="1.7" />
          <ellipse cx="32" cy="37" rx="5.5" ry="11.5" stroke="#B88C32" strokeWidth="1.5" />
          <path d="M32 13v12.5M26.5 18.5h11" stroke="#9E1C20" strokeWidth="2.3" strokeLinecap="round" />
        </>
      );

    case 'incenseThurible':
      return (
        <>
          <path
            d="M32 13v6M25 22l7-3 7 3M24 22l-2 11M40 22l2 11"
            stroke="#B88C32"
            strokeWidth="1.6"
            strokeLinecap="round"
          />
          <path
            d="M21 33h22c0 6-4.5 11-11 11s-11-5-11-11z"
            stroke="#9E1C20"
            strokeWidth="2.1"
            strokeLinejoin="round"
          />
          <path d="M24 33c1.8-4 4.8-6.5 8-6.5s6.2 2.5 8 6.5M28 48h8M32 44v4" stroke="#9E1C20" strokeWidth="2" strokeLinecap="round" />
        </>
      );

    case 'fleurDeLis':
      return (
        <>
          <path
            d="M32 13c-3 5-4 11-4 17 0 6 1.5 11 4 15 2.5-4 4-9 4-15 0-6-1-12-4-17z"
            stroke="#9E1C20"
            strokeWidth="2"
            strokeLinejoin="round"
          />
          <path
            d="M28 36c-5.5 0-9.5-3.2-9.5-8 0-3 2-5.2 4.5-5.2 2.3 0 3.7 1.8 3.7 4M36 36c5.5 0 9.5-3.2 9.5-8 0-3-2-5.2-4.5-5.2-2.3 0-3.7 1.8-3.7 4"
            stroke="#9E1C20"
            strokeWidth="2"
            strokeLinecap="round"
          />
          <path d="M23 36.5h18M32 45v4" stroke="#B88C32" strokeWidth="2" strokeLinecap="round" />
        </>
      );

    case 'wheatGrapes':
      return (
        <>
          <path
            d="M24 47V22M24 28l-4-3.5M24 28l4-3.5M24 34.5l-4-3.5M24 34.5l4-3.5M24 41l-3.5-3M24 41l3.5-3"
            stroke="#B88C32"
            strokeWidth="1.9"
            strokeLinecap="round"
          />
          <path d="M40 21v5M40 23h-4" stroke="#9E1C20" strokeWidth="1.7" strokeLinecap="round" />
          <circle cx="37" cy="31" r="2.6" stroke="#9E1C20" strokeWidth="1.8" />
          <circle cx="43" cy="31" r="2.6" stroke="#9E1C20" strokeWidth="1.8" />
          <circle cx="35.5" cy="36.5" r="2.6" stroke="#9E1C20" strokeWidth="1.8" />
          <circle cx="41.5" cy="36.5" r="2.6" stroke="#9E1C20" strokeWidth="1.8" />
          <circle cx="38.5" cy="42" r="2.6" stroke="#9E1C20" strokeWidth="1.8" />
        </>
      );
  }
}

export const CatholicEmblem: React.FC<CatholicEmblemProps> = ({
  name,
  className = 'w-8 h-8',
  label,
}) => {
  const title = label ?? SYMBOL_LABELS[name];
  return (
    <svg
      viewBox="0 0 64 64"
      fill="none"
      role="img"
      aria-label={title}
      className={`${className} shrink-0`}
    >
      <title>{title}</title>
      <circle cx="32" cy="32" r="29" stroke="#B88C32" strokeWidth="1.5" />
      <circle cx="32" cy="32" r="24" stroke="#9E1C20" strokeWidth="1" strokeDasharray="2 2" />
      {renderSymbolGlyph(name)}
    </svg>
  );
};

interface CatholicDividerProps {
  symbol?: CatholicSymbolName;
  className?: string;
}

export const CatholicDivider: React.FC<CatholicDividerProps> = ({
  symbol = 'trefoilCross',
  className = '',
}) => (
  <div
    className={`flex items-center justify-center gap-3.5 ${className}`}
    aria-hidden="true"
  >
    <span className="h-px flex-1 bg-gradient-to-r from-transparent via-[#B88C32]/60 to-[#9E1C20]/45" />
    <CatholicEmblem name={symbol} className="w-7 h-7" />
    <span className="h-px flex-1 bg-gradient-to-l from-transparent via-[#B88C32]/60 to-[#9E1C20]/45" />
  </div>
);

interface SectionEmblemHeaderProps {
  symbol: CatholicSymbolName;
  kicker: string;
  title: string;
  subtitle?: string;
  children?: React.ReactNode;
}

export const SectionEmblemHeader: React.FC<SectionEmblemHeaderProps> = ({
  symbol,
  kicker,
  title,
  subtitle,
  children,
}) => (
  <div className="flex items-start gap-4 sm:gap-5">
    <CatholicEmblem
      name={symbol}
      className="w-12 h-12 sm:w-14 sm:h-14 mt-0.5 hidden sm:block"
    />
    <div className="min-w-0">
      <div className="flex items-center gap-2">
        <CatholicEmblem name={symbol} className="w-7 h-7 sm:hidden" />
        <p className="text-xs font-semibold uppercase tracking-widest text-[#9E1C20]">
          {kicker}
        </p>
      </div>
      <h1 className="mt-2 font-serif text-3xl sm:text-4xl font-semibold text-[#1C1815] leading-tight">
        {title}
      </h1>
      {subtitle && (
        <p className="mt-2 text-base text-[#5A5046] max-w-2xl leading-relaxed">
          {subtitle}
        </p>
      )}
      {children}
    </div>
  </div>
);
