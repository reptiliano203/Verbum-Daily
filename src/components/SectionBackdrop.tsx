import React from 'react';

interface SectionBackdropProps {
  imageSrc: string;
  veilClassName: string;
  imageClassName?: string;
  subtlePattern?: 'none' | 'broadsheet' | 'botanical';
}

export const SectionBackdrop: React.FC<SectionBackdropProps> = ({
  imageSrc,
  veilClassName,
  imageClassName = 'opacity-[0.34] saturate-[0.88]',
  subtlePattern = 'none',
}) => {
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none select-none absolute inset-0 -z-10 overflow-hidden"
    >
      <img
        src={imageSrc}
        alt=""
        decoding="async"
        className={`absolute inset-0 w-full h-full object-cover object-center ${imageClassName}`}
      />
      <div className={`absolute inset-0 ${veilClassName}`} />
      {subtlePattern === 'broadsheet' && (
        <div
          className="absolute inset-0 opacity-[0.14]"
          style={{
            backgroundImage:
              'linear-gradient(90deg, rgba(124,77,37,0.08) 1px, transparent 1px), linear-gradient(180deg, rgba(124,77,37,0.05) 1px, transparent 1px)',
            backgroundSize: '64px 64px',
          }}
        />
      )}
      {subtlePattern === 'botanical' && (
        <div
          className="absolute inset-0 opacity-[0.2]"
          style={{
            backgroundImage:
              'radial-gradient(circle at 12% 18%, rgba(184,140,50,0.12) 0, transparent 42%), radial-gradient(circle at 88% 82%, rgba(158,28,32,0.08) 0, transparent 38%)',
          }}
        />
      )}
    </div>
  );
};
