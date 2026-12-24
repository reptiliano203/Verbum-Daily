import React, { useState } from 'react';
import { ExternalLink, RefreshCw } from 'lucide-react';
import type { NewsCategory, NewsItem } from '../types/liturgy';
import { SectionBackdrop } from './SectionBackdrop';

interface NewsSectionProps {
  news: NewsItem[];
  categoryFilter: NewsCategory;
  onCategoryChange: (cat: NewsCategory) => void;
  onRefreshLiveNews: () => void;
  newsLoading: boolean;
  newsError: string | null;
  onBackHome: () => void;
}

const NEWS_TABS: NewsCategory[] = [
  'Todas',
  'Vaticano',
  'Iglesia en el Mundo',
  'CEM',
  'México',
  'Veracruz Puerto',
];

const ORDERED_CATEGORIES: Array<Exclude<NewsCategory, 'Todas'>> = [
  'Vaticano',
  'Iglesia en el Mundo',
  'CEM',
  'México',
  'Veracruz Puerto',
];

function isLikelyPortraitDocument(url: string): boolean {
  return /cem\.org\.mx.*(?:captura|comunicado|mensaje|carta)/i.test(url);
}

const NewsCard: React.FC<{ item: NewsItem; index: number }> = ({ item, index }) => {
  const imgSrc = item.imagePath?.trim() || '';
  const [imageFailed, setImageFailed] = useState(false);
  const [isPortrait, setIsPortrait] = useState(() =>
    imgSrc ? isLikelyPortraitDocument(imgSrc) : false
  );

  const showImage = Boolean(imgSrc) && !imageFailed;

  const handleLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    if (img.naturalWidth === 0) {
      setImageFailed(true);
      return;
    }
    if (img.naturalHeight > img.naturalWidth * 1.15) {
      setIsPortrait(true);
    }
  };

  const imageFitClass = isPortrait
    ? 'w-full h-full object-contain p-2 bg-[#F1EAE0]'
    : 'w-full h-full object-cover object-top';

  if (index === 0) {
    return (
      <article
        className={`bg-[#FCFBF7]/95 backdrop-blur-[2px] border border-[#D7CCB5] rounded-sm overflow-hidden md:col-span-2 shadow-[0_1px_4px_rgba(28,24,21,0.06)] ${
          showImage ? 'grid grid-cols-1 lg:grid-cols-12' : 'flex flex-col'
        }`}
      >
        {showImage && (
          <div className="lg:col-span-5 aspect-[16/10] lg:aspect-auto lg:min-h-[220px] overflow-hidden bg-[#F1EAE0] border-b lg:border-b-0 lg:border-r border-[#DCD2BE]">
            <img
              src={imgSrc}
              alt={item.imageAlt || item.title}
              loading="eager"
              decoding="async"
              referrerPolicy="no-referrer"
              onLoad={handleLoad}
              onError={() => setImageFailed(true)}
              className={imageFitClass}
            />
          </div>
        )}
        <div
          className={`${
            showImage ? 'lg:col-span-7' : ''
          } flex flex-col justify-between p-4 sm:p-5`}
        >
          <div>
            <div className="flex flex-wrap items-center gap-x-2 text-xs text-[#5A5046]">
              <span className="font-semibold text-[#9E1C20]">{item.sourceName}</span>
              <span aria-hidden="true">·</span>
              <span>{item.date}</span>
            </div>

            <h3 className="mt-1.5 font-serif text-xl sm:text-2xl font-semibold text-[#1C1815] leading-snug">
              {item.title}
            </h3>

            <ul className="mt-2 space-y-1 text-sm text-[#1C1815] leading-[1.35] list-disc pl-5">
              {item.bullets.slice(0, 3).map((bullet, bIdx) => (
                <li key={`${item.id}-b-${bIdx}`}>{bullet}</li>
              ))}
            </ul>
          </div>

          <a
            href={item.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-3 inline-flex items-center gap-1 text-xs font-medium text-[#1C1815] hover:text-[#9E1C20] hover:underline underline-offset-4 self-start"
          >
            <span>Leer nota</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </article>
    );
  }

  return (
    <article className="bg-[#FCFBF7]/95 backdrop-blur-[2px] border border-[#D7CCB5] rounded-sm overflow-hidden flex flex-col justify-between shadow-[0_1px_4px_rgba(28,24,21,0.05)]">
      <div>
        {showImage && (
          <div className="aspect-[16/9] w-full overflow-hidden bg-[#F1EAE0] border-b border-[#DCD2BE]">
            <img
              src={imgSrc}
              alt={item.imageAlt || item.title}
              loading="lazy"
              decoding="async"
              referrerPolicy="no-referrer"
              onLoad={handleLoad}
              onError={() => setImageFailed(true)}
              className={imageFitClass}
            />
          </div>
        )}

        <div className="p-4">
          <div className="flex flex-wrap items-center gap-x-2 text-xs text-[#5A5046]">
            <span className="font-semibold text-[#9E1C20]">{item.sourceName}</span>
            <span aria-hidden="true">·</span>
            <span>{item.date}</span>
          </div>

          <h3 className="mt-1 font-serif text-lg sm:text-[1.18rem] font-semibold text-[#1C1815] leading-snug">
            {item.title}
          </h3>

          <ul className="mt-2 space-y-1 text-sm text-[#5A5046] leading-[1.35] list-disc pl-5">
            {item.bullets.slice(0, 2).map((bullet, bIdx) => (
              <li key={`${item.id}-b-${bIdx}`}>{bullet}</li>
            ))}
          </ul>
        </div>
      </div>

      <div className="px-4 pb-3.5 pt-1">
        <a
          href={item.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs font-medium text-[#1C1815] hover:text-[#9E1C20] hover:underline underline-offset-4"
        >
          <span>Leer nota</span>
          <ExternalLink className="w-3 h-3" />
        </a>
      </div>
    </article>
  );
};

export const NewsSection: React.FC<NewsSectionProps> = ({
  news,
  categoryFilter,
  onCategoryChange,
  onRefreshLiveNews,
  newsLoading,
  newsError,
}) => {
  const categoriesToRender =
    categoryFilter === 'Todas'
      ? ORDERED_CATEGORIES
      : [categoryFilter];

  return (
    <section
      id="noticias"
      className="relative isolate overflow-x-clip flex-1 w-full bg-[#EFE7D6]"
    >
      <SectionBackdrop
        imageSrc="/images/news_vatican_basilica_1797355525027.jpg"
        imageClassName="opacity-[0.44] sepia-[0.65] saturate-[0.55] brightness-[1.03]"
        veilClassName="bg-gradient-to-b from-[#FAF7F0]/52 via-[#F4EEE1]/66 to-[#EBE2CE]/82"
        subtlePattern="broadsheet"
      />
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-4 sm:py-6">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3 px-4 py-3 bg-[#FCFBF7]/90 backdrop-blur-[2px] border border-[#D7CCB5] rounded-sm">
          <h1 className="font-serif text-3xl sm:text-[2.15rem] font-semibold text-[#1C1815] leading-tight">
            Noticias
          </h1>

          <button
            type="button"
            onClick={onRefreshLiveNews}
            disabled={newsLoading}
            className="inline-flex items-center gap-1.5 h-8 px-3 text-xs font-medium text-[#1C1815] bg-[#FCFBF7] hover:bg-[#EFE9DC] border border-[#D4C7B2] rounded-sm cursor-pointer disabled:opacity-60 whitespace-nowrap self-start sm:self-auto"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#9E1C20] ${newsLoading ? 'animate-spin' : ''}`} />
            <span>{newsLoading ? 'Actualizando…' : 'Actualizar'}</span>
          </button>
        </div>

        {/* Single-line Category Tabs */}
        <div
          role="tablist"
          aria-label="Categorías de noticias"
          className="mt-2.5 flex flex-nowrap overflow-x-auto items-center gap-1 px-2.5 py-0.5 bg-[#FCFBF7]/86 backdrop-blur-[2px] border border-[#D7CCB5] rounded-sm"
        >
          {NEWS_TABS.map((tab) => {
            const isActive = categoryFilter === tab;
            const count =
              tab === 'Todas'
                ? news.length
                : news.filter((item) => item.category === tab).length;
            return (
              <button
                key={tab}
                type="button"
                role="tab"
                aria-selected={isActive}
                onClick={() => onCategoryChange(tab)}
                className={`px-3 py-1.5 text-xs font-medium border-b-2 transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                  isActive
                    ? 'border-[#9E1C20] text-[#9E1C20] font-semibold'
                    : 'border-transparent text-[#5A5046] hover:text-[#1C1815]'
                }`}
              >
                {tab} <span className="font-mono text-[11px] opacity-75">({count})</span>
              </button>
            );
          })}
        </div>

        {newsError && (
          <p role="alert" className="mt-3 text-xs text-[#9E1C20]">
            {newsError}
          </p>
        )}

        <div className="mt-4 space-y-6">
          {categoriesToRender.map((category) => {
            const categoryItems = news.filter((item) => item.category === category);
            return (
              <div key={category} className="space-y-3">
                <h2 className="font-serif text-xl sm:text-2xl font-semibold text-[#1C1815] px-3 py-1.5 bg-[#FCFBF7]/86 backdrop-blur-[2px] border border-[#D7CCB5] rounded-sm">
                  {category}
                </h2>

                {categoryItems.length === 0 ? (
                  <p className="text-sm text-[#5A5046]">Sin noticias en esta categoría.</p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                    {categoryItems.map((item, idx) => (
                      <NewsCard key={item.id} item={item} index={idx} />
                    ))}
                  </div>
                )}
              </div>
            );
          })}
        </div>
      </div>
    </section>
  );
};
