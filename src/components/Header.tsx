import React, { useEffect, useRef } from 'react';
import type { AppRoute } from '../types/liturgy';
import { VerbumLogo } from './VerbumLogo';
import { SECTION_MENU_ITEMS } from './SectionMenuMeta';

interface HeaderProps {
  currentRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
}

export const Header: React.FC<HeaderProps> = ({
  currentRoute,
  onNavigate,
}) => {
  const mobileActiveRef = useRef<HTMLAnchorElement | null>(null);

  useEffect(() => {
    mobileActiveRef.current?.scrollIntoView({
      behavior: 'auto',
      block: 'nearest',
      inline: 'center',
    });
  }, [currentRoute]);

  return (
    <header className="sticky top-0 z-30 bg-[#FCFBF7]/95 backdrop-blur-md border-t-[3px] border-t-[#9E1C20] border-b border-[#D8CBB4] shadow-[0_1px_6px_rgba(28,24,21,0.05)] no-print">
      <div className="h-[2px] w-full bg-gradient-to-r from-[#9E1C20]/25 via-[#B88C32] to-[#9E1C20]/25" />

      {/* Desktop single-row header + Mobile compact brand row */}
      <div className="max-w-7xl mx-auto px-3 sm:px-6 lg:px-8 h-11 lg:h-[60px] flex items-center justify-between gap-4 xl:gap-6">
        <a
          href="#/"
          aria-label="Verbum Daily — Inicio"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('inicio');
          }}
          aria-current={currentRoute === 'inicio' ? 'page' : undefined}
          className="inline-flex items-center whitespace-nowrap shrink-0 py-0.5 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#9E1C20]"
        >
          <VerbumLogo sizeClassName="w-8 h-8 lg:w-10 lg:h-10" />
        </a>

        {/* Desktop Primary Section Menu (clean typography, no icons, no dropdown) */}
        <nav
          aria-label="Secciones principales"
          className="hidden lg:flex items-center bg-[#EFE8DA]/90 border border-[#D8CBB4] rounded-sm p-1 gap-0.5 shadow-[inset_0_1px_2px_rgba(28,24,21,0.04)]"
        >
          {SECTION_MENU_ITEMS.map((item) => {
            const isActive = currentRoute === item.route;
            return (
              <a
                key={item.route}
                href={item.hash}
                aria-label={item.label}
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate(item.route);
                }}
                aria-current={isActive ? 'page' : undefined}
                className={`group relative inline-flex items-center px-3 xl:px-3.5 py-1.5 min-h-[36px] text-[13.5px] tracking-[0.01em] rounded-[2px] transition-all duration-150 whitespace-nowrap shrink-0 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#9E1C20] ${
                  isActive
                    ? 'bg-[#FCFBF7] border border-[#D4C5AA] border-t-2 border-t-[#9E1C20] text-[#9E1C20] font-semibold shadow-[0_1px_3px_rgba(28,24,21,0.08)]'
                    : 'border border-transparent border-t-2 border-t-transparent text-[#4E443A] font-medium hover:bg-[#FCFBF7]/80 hover:border-[#DFD4BF]/80 hover:text-[#9E1C20]'
                }`}
              >
                {item.route === 'liturgia' ? (
                  <span>
                    Liturgia<span className="hidden xl:inline"> de las Horas</span>
                  </span>
                ) : (
                  <span>{item.label}</span>
                )}

                {isActive ? (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute -bottom-[4px] left-1/2 -translate-x-1/2 w-1.5 h-1.5 rotate-45 bg-[#B88C32] border border-[#FCFBF7]"
                  />
                ) : (
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-0.5 left-2.5 right-2.5 h-[1.5px] bg-[#9E1C20] opacity-75 scale-x-0 group-hover:scale-x-100 origin-center transition-transform duration-150"
                  />
                )}
              </a>
            );
          })}
        </nav>
      </div>

      {/* Mobile Slim Sticky Section Strip (moves with scroll, clean single-line text, no icons, no bulk) */}
      <nav
        aria-label="Secciones principales móvil"
        className="lg:hidden border-t border-[#E6DCC9]/90 bg-[#F8F3E8]/95 px-3 flex flex-nowrap items-center gap-4 h-9 overflow-x-auto no-scrollbar"
      >
        {SECTION_MENU_ITEMS.map((item) => {
          const isActive = currentRoute === item.route;
          return (
            <a
              key={item.route}
              ref={isActive ? mobileActiveRef : undefined}
              href={item.hash}
              aria-label={item.label}
              onClick={(e) => {
                e.preventDefault();
                onNavigate(item.route);
              }}
              aria-current={isActive ? 'page' : undefined}
              className={`relative h-full inline-flex items-center text-[12.5px] tracking-[0.01em] whitespace-nowrap shrink-0 transition-colors ${
                isActive
                  ? 'text-[#9E1C20] font-semibold'
                  : 'text-[#5A5046] font-medium hover:text-[#9E1C20]'
              }`}
            >
              <span>{item.compactLabel}</span>
              {isActive && (
                <>
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute bottom-0 inset-x-0 h-[2px] bg-[#9E1C20]"
                  />
                  <span
                    aria-hidden="true"
                    className="pointer-events-none absolute -bottom-[2px] left-1/2 -translate-x-1/2 w-1 h-1 rotate-45 bg-[#B88C32]"
                  />
                </>
              )}
            </a>
          );
        })}
      </nav>
    </header>
  );
};
