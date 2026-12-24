import React from 'react';
import type { AppRoute } from '../types/liturgy';

export interface SectionMenuItem {
  route: AppRoute;
  label: string;
  compactLabel: string;
  hash: string;
}

export const SECTION_MENU_ITEMS: SectionMenuItem[] = [
  {
    route: 'inicio',
    label: 'Inicio',
    compactLabel: 'Inicio',
    hash: '#/',
  },
  {
    route: 'liturgia',
    label: 'Liturgia de las Horas',
    compactLabel: 'Liturgia',
    hash: '#/liturgia',
  },
  {
    route: 'lecturas',
    label: 'Lecturas',
    compactLabel: 'Lecturas',
    hash: '#/lecturas',
  },
  {
    route: 'santoral',
    label: 'Santoral',
    compactLabel: 'Santoral',
    hash: '#/santoral',
  },
  {
    route: 'angelus',
    label: 'Ángelus',
    compactLabel: 'Ángelus',
    hash: '#/angelus',
  },
  {
    route: 'reflexiones',
    label: 'Reflexiones',
    compactLabel: 'Reflexiones',
    hash: '#/reflexiones',
  },
  {
    route: 'moniciones',
    label: 'Moniciones',
    compactLabel: 'Moniciones',
    hash: '#/moniciones',
  },
  {
    route: 'rituales',
    label: 'Rituales',
    compactLabel: 'Rituales',
    hash: '#/rituales',
  },
  {
    route: 'noticias',
    label: 'Noticias',
    compactLabel: 'Noticias',
    hash: '#/noticias',
  },
];
