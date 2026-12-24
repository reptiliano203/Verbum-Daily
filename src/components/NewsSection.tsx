import React, { useState } from 'react';
import { ExternalLink, RefreshCw } from 'lucide-react';
import type { NewsCategory, NewsItem } from '../types/liturgy';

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
    ? 'w-full h-full object-contain p-2 bg-[#F3EEE3]'
    : 'w-full h-full object-cover object-top';

  if (index === 0) {
    return (
      <article
        className={`bg-[#FCFBF7] border border-[#DFD5C3] rounded-sm overflow-hidden md:col-span-2 ${
          showImage ? 'grid grid-cols-1 lg:grid-cols-12' : 'flex flex-col'
        }`}
      >
        {showImage && (
          <div className="lg:col-span-5 aspect-[16/10] lg:aspect-auto lg:min-h-[250px] overflow-hidden bg-[#F3EEE3] border-b lg:border-b-0 lg:border-r border-[#DFD5C3]">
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
          } flex flex-col justify-between p-5 sm:p-7`}
        >
          <div>
            <div className="flex flex-wrap items-center gap-x-2 text-xs text-[#5A5046]">
              <span className="font-semibold text-[#9E1C20]">{item.sourceName}</span>
              <span aria-hidden="true">·</span>
              <span>{item.date}</span>
            </div>

            <h3 className="mt-2 font-serif text-xl sm:text-2xl font-semibold text-[#1C1815] leading-snug">
              {item.title}
            </h3>

            <ul className="mt-3 space-y-1.5 text-sm text-[#1C1815] leading-relaxed list-disc pl-5">
              {item.bullets.slice(0, 3).map((bullet, bIdx) => (
                <li key={`${item.id}-b-${bIdx}`}>{bullet}</li>
              ))}
            </ul>
          </div>

          <a
            href={item.sourceUrl}
            target="_blank"
            rel="noopener noreferrer"
            className="mt-4 inline-flex items-center gap-1 text-xs font-medium text-[#9E1C20] hover:underline underline-offset-4 self-start"
          >
            <span>Leer nota</span>
            <ExternalLink className="w-3 h-3" />
          </a>
        </div>
      </article>
    );
  }

  return (
    <article className="bg-[#FCFBF7] border border-[#DFD5C3] rounded-sm overflow-hidden flex flex-col justify-between">
      <div>
        {showImage && (
          <div className="aspect-[16/9] w-full overflow-hidden bg-[#F3EEE3] border-b border-[#DFD5C3]">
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

        <div className="p-5">
          <div className="flex flex-wrap items-center gap-x-2 text-xs text-[#5A5046]">
            <span className="font-semibold text-[#9E1C20]">{item.sourceName}</span>
            <span aria-hidden="true">·</span>
            <span>{item.date}</span>
          </div>

          <h3 className="mt-2 font-serif text-lg sm:text-xl font-semibold text-[#1C1815] leading-snug">
            {item.title}
          </h3>

          <ul className="mt-3 space-y-1.5 text-sm text-[#5A5046] leading-relaxed list-disc pl-5">
            {item.bullets.slice(0, 2).map((bullet, bIdx) => (
              <li key={`${item.id}-b-${bIdx}`}>{bullet}</li>
            ))}
          </ul>
        </div>
      </div>

      <div className="px-5 pb-5 pt-2">
        <a
          href={item.sourceUrl}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-1 text-xs font-medium text-[#9E1C20] hover:underline underline-offset-4"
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
    <section id="noticias" className="py-6 sm:py-10">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-5 border-b border-[#DFD5C3]">
          <h1 className="font-serif text-3xl sm:text-4xl font-semibold text-[#1C1815] leading-tight">
            Noticias
          </h1>

          <button
            type="button"
            onClick={onRefreshLiveNews}
            disabled={newsLoading}
            className="inline-flex items-center gap-1.5 h-9 px-3.5 text-xs font-medium text-[#1C1815] bg-[#FCFBF7] hover:bg-[#F3EEE3] border border-[#D4C7B2] rounded-sm cursor-pointer disabled:opacity-60 whitespace-nowrap self-start sm:self-auto"
          >
            <RefreshCw className={`w-3.5 h-3.5 text-[#9E1C20] ${newsLoading ? 'animate-spin' : ''}`} />
            <span>{newsLoading ? 'Actualizando…' : 'Actualizar'}</span>
          </button>
        </div>

        {/* Single-line Category Tabs */}
        <div
          role="tablist"
          aria-label="Categorías de noticias"
          className="mt-4 flex flex-nowrap overflow-x-auto items-center gap-1 border-b border-[#DFD5C3]"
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
                className={`px-3 py-2 text-xs font-medium border-b-2 -mb-px transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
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
          <p role="alert" className="mt-4 text-xs text-[#9E1C20]">
            {newsError}
          </p>
        )}

        <div className="mt-6 space-y-10">
          {categoriesToRender.map((category) => {
            const categoryItems = news.filter((item) => item.category === category);
            return (
              <div key={category} className="space-y-4">
                <h2 className="font-serif text-2xl font-semibold text-[#1C1815] pb-2 border-b border-[#DFD5C3]">
                  {category}
                </h2>

                {categoryItems.length === 0 ? (
                  <p className="text-sm text-[#5A5046]">Sin noticias en esta categoría.</p>
                ) : (
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-5">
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
