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
  if (stacked && showWordmark) {
    return (
      <img
        src="/images/verbum-logo-full.png"
        alt="Verbum Daily"
        width={512}
        height={576}
        decoding="async"
        className={`${sizeClassName} object-contain select-none`}
      />
    );
  }

  return (
    <span className="inline-flex items-center gap-2.5">
      <img
        src="/images/verbum-emblem.png"
        alt=""
        aria-hidden="true"
        width={512}
        height={512}
        decoding="async"
        className={`${sizeClassName} shrink-0 object-contain select-none`}
      />

      {showWordmark && (
        <span className="font-serif font-bold uppercase text-[#2A2A27] leading-none">
          <span className="block text-[17px] sm:text-[18px] tracking-[0.06em]">
            Verbum
          </span>
          <span className="block text-[11px] sm:text-[11.5px] tracking-[0.22em] text-[#2A2A27]/85 mt-0.5 font-semibold">
            Daily
          </span>
        </span>
      )}
    </span>
  );
};
