import React from 'react';
import type { AppRoute } from '../types/liturgy';
import { VerbumLogo } from './VerbumLogo';

interface HeaderProps {
  currentRoute: AppRoute;
  onNavigate: (route: AppRoute) => void;
}

const NAV_ITEMS: Array<{ route: AppRoute; label: string; hash: string }> = [
  { route: 'liturgia', label: 'Liturgia de las Horas', hash: '#/liturgia' },
  { route: 'lecturas', label: 'Lecturas', hash: '#/lecturas' },
  { route: 'santoral', label: 'Santoral', hash: '#/santoral' },
  { route: 'angelus', label: 'Ángelus', hash: '#/angelus' },
  { route: 'reflexiones', label: 'Reflexiones', hash: '#/reflexiones' },
  { route: 'moniciones', label: 'Moniciones', hash: '#/moniciones' },
  { route: 'rituales', label: 'Rituales', hash: '#/rituales' },
  { route: 'noticias', label: 'Noticias', hash: '#/noticias' },
];

export const Header: React.FC<HeaderProps> = ({
  currentRoute,
  onNavigate,
}) => {
  return (
    <header className="sticky top-0 z-30 bg-[#FCFBF7]/95 backdrop-blur-sm border-t-[3px] border-t-[#9E1C20] border-b border-[#DFD5C3] no-print">
      <div className="h-[2px] w-full bg-gradient-to-r from-[#9E1C20]/20 via-[#B88C32] to-[#9E1C20]/20" />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 h-14 lg:h-16 flex items-center justify-between gap-4 xl:gap-5">
        <a
          href="#/"
          aria-label="Verbum Daily — Inicio"
          onClick={(e) => {
            e.preventDefault();
            onNavigate('inicio');
          }}
          aria-current={currentRoute === 'inicio' ? 'page' : undefined}
          className="inline-flex items-center whitespace-nowrap shrink-0 py-1 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#9E1C20]"
        >
          <VerbumLogo sizeClassName="w-10 h-10 lg:w-11 lg:h-11" />
        </a>

        <nav
          aria-label="Secciones principales"
          className="hidden lg:flex items-center gap-3 xl:gap-5 text-sm font-medium text-[#5A5046]"
        >
          {NAV_ITEMS.map((item) => {
            const isActive = currentRoute === item.route;
            return (
              <a
                key={item.route}
                href={item.hash}
                onClick={(e) => {
                  e.preventDefault();
                  onNavigate(item.route);
                }}
                aria-current={isActive ? 'page' : undefined}
                className={`transition-colors whitespace-nowrap shrink-0 py-2 underline-offset-4 ${
                  isActive
                    ? 'text-[#9E1C20] font-semibold underline decoration-[#9E1C20] decoration-2'
                    : 'hover:text-[#9E1C20] hover:underline decoration-[#9E1C20]/50'
                }`}
              >
                {item.label}
              </a>
            );
          })}
        </nav>
      </div>
    </header>
  );
};
