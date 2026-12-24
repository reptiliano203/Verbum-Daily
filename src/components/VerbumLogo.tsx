import React from 'react';

interface VerbumLogoProps {
  sizeClassName?: string;
  showWordmark?: boolean;
  stacked?: boolean;
}

export const VerbumLogo: React.FC<VerbumLogoProps> = ({
  sizeClassName = 'w-10 h-10',
  showWordmark = true,
  stacked = false,
}) => {
  return (
    <span className={`inline-flex items-center ${stacked ? 'flex-col gap-1.5' : 'gap-2.5'}`}>
      <svg
        viewBox="0 0 120 120"
        fill="none"
        aria-hidden="true"
        className={`${sizeClassName} shrink-0`}
      >
        <defs>
          <linearGradient id="verbumGold" x1="20" y1="10" x2="100" y2="110" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#C8A452" />
            <stop offset="55%" stopColor="#B08A38" />
            <stop offset="100%" stopColor="#8A6A24" />
          </linearGradient>
          <linearGradient id="verbumNavy" x1="16" y1="16" x2="96" y2="108" gradientUnits="userSpaceOnUse">
            <stop offset="0%" stopColor="#224966" />
            <stop offset="100%" stopColor="#173347" />
          </linearGradient>
        </defs>
        {/* Double concentric gold ring */}
        <path
          d="M34 15.5 A49 49 0 0 1 107 60 A49 49 0 0 1 73 106.5"
          stroke="url(#verbumGold)"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <path
          d="M12.5 52 A49 49 0 0 0 27 94"
          stroke="url(#verbumGold)"
          strokeWidth="3.2"
          strokeLinecap="round"
        />
        <path
          d="M40 22.5 A41.5 41.5 0 0 1 99.5 60 A41.5 41.5 0 0 1 76 97.2"
          stroke="url(#verbumGold)"
          strokeWidth="2.5"
          strokeLinecap="round"
        />
        {/* Gold Latin Cross */}
        <path
          d="M54 16 H66 V36 H82 V46 H66 V103 H54 V46 H37 V36 H54 Z"
          stroke="url(#verbumGold)"
          strokeWidth="2.8"
          strokeLinejoin="round"
        />
        {/* Deep slate-navy Dove sweeping across the emblem */}
        <path
          d="M27 14 C23 30 28 45 48 53 C36 52 24 46 18 33 C17 48 25 60 44 65 C33 67 24 66 17 63 C22 72 34 75 49 71 C43 79 34 86 24 91 C36 93 47 88 54 78 C66 72 78 58 81 40 C83 34 87 32 92 31 C88 27 82 24 76 25 C69 26 65 30 62 36 C65 34 70 33 74 36 C75 49 66 63 51 70 C40 75 34 81 30 86"
          stroke="url(#verbumNavy)"
          strokeWidth="3.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <path
          d="M27 14 C31 28 41 39 54 44"
          stroke="url(#verbumNavy)"
          strokeWidth="3.1"
          strokeLinecap="round"
        />
        {/* Gold profile of Christ facing right */}
        <path
          d="M51 61 C54 57 56 50 59 45 C62 40 69 40 72 45 C74 49 73 53 75 55 L72 57 C73 59 71 61 69 61 C69 64 66 67 62 68 C58 69 56 72 54 76"
          stroke="url(#verbumGold)"
          strokeWidth="2.8"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        {/* Raised open hand */}
        <path
          d="M66 75 C73 72 80 68 86 62 C88 60 90 61 88 64 C85 68 81 71 76 73 L91 65 C93 64 94 66 91 69 C85 75 76 79 68 82"
          stroke="url(#verbumGold)"
          strokeWidth="2.6"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
      </svg>

      {showWordmark && (
        <span className={`font-serif font-bold tracking-[0.06em] uppercase text-[#1C1815] leading-none ${stacked ? 'text-center' : ''}`}>
          <span className="block text-base sm:text-lg">Verbum</span>
          <span className="block text-[11px] sm:text-xs tracking-[0.22em] text-[#9E1C20] mt-0.5">
            Daily
          </span>
        </span>
      )}
    </span>
  );
};
