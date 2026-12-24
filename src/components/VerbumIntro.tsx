import React, { useEffect, useState } from 'react';

interface VerbumIntroProps {
  subtitle?: string;
}

const INTRO_SESSION_KEY = 'verbum_intro_seen_v1';

export const VerbumIntro: React.FC<VerbumIntroProps> = ({ subtitle }) => {
  const [phase, setPhase] = useState<'visible' | 'exiting' | 'done'>(() => {
    try {
      if (typeof window === 'undefined') return 'done';
      if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) {
        return 'done';
      }
      return sessionStorage.getItem(INTRO_SESSION_KEY) ? 'done' : 'visible';
    } catch {
      return 'visible';
    }
  });

  useEffect(() => {
    if (phase === 'done') return;

    try {
      sessionStorage.setItem(INTRO_SESSION_KEY, '1');
    } catch {
      // ignore storage errors
    }

    const exitTimer = window.setTimeout(() => {
      setPhase('exiting');
    }, 1050);

    const doneTimer = window.setTimeout(() => {
      setPhase('done');
    }, 1520);

    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ') {
        setPhase('exiting');
      }
    };
    window.addEventListener('keydown', onKeyDown);

    return () => {
      window.clearTimeout(exitTimer);
      window.clearTimeout(doneTimer);
      window.removeEventListener('keydown', onKeyDown);
    };
    // Run once on mount when entering the app
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  if (phase === 'done') return null;

  return (
    <div
      role="status"
      aria-label="Iniciando Verbum Daily"
      onClick={() => setPhase('exiting')}
      onTransitionEnd={() => {
        if (phase === 'exiting') setPhase('done');
      }}
      className={`fixed inset-0 z-50 flex flex-col items-center justify-center bg-[#FBF9F4] border-t-[3px] border-t-[#9E1C20] cursor-pointer select-none transition-opacity duration-500 ease-out no-print ${
        phase === 'exiting' ? 'opacity-0 pointer-events-none' : 'opacity-100'
      }`}
    >
      <div className="flex flex-col items-center px-6 text-center">
        <img
          src="/images/verbum-logo-full.png"
          alt="Verbum Daily"
          width={512}
          height={576}
          className="verbum-intro-mark w-44 sm:w-52 h-auto object-contain"
        />
        <div
          aria-hidden="true"
          className="verbum-intro-rule mt-5 h-px w-24 bg-[#B88C32]"
        />
        {subtitle && (
          <p className="verbum-intro-caption mt-3 font-serif italic text-xs sm:text-sm text-[#5A5046] tracking-wide">
            {subtitle}
          </p>
        )}
      </div>
    </div>
  );
};
