import React, { useEffect, useState } from 'react';
import { BookOpen } from 'lucide-react';

interface SafeImageProps {
  src: string;
  fallbackSrc?: string;
  alt: string;
  className?: string;
  fallbackTitle?: string;
  loading?: 'lazy' | 'eager';
  onDimensions?: (dims: { width: number; height: number }) => void;
}

export const SafeImage: React.FC<SafeImageProps> = ({
  src,
  fallbackSrc,
  alt,
  className = '',
  fallbackTitle = 'Archivo Litúrgico y Eclesial',
  loading = 'lazy',
  onDimensions,
}) => {
  const [activeSrc, setActiveSrc] = useState(src);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    setActiveSrc(src);
    setFailed(false);
  }, [src]);

  const handleError = () => {
    if (fallbackSrc && activeSrc !== fallbackSrc) {
      setActiveSrc(fallbackSrc);
    } else {
      setFailed(true);
    }
  };

  const handleLoad = (e: React.SyntheticEvent<HTMLImageElement>) => {
    const img = e.currentTarget;
    if (img.naturalWidth === 0) {
      handleError();
      return;
    }
    onDimensions?.({ width: img.naturalWidth, height: img.naturalHeight });
  };

  if (failed || !activeSrc) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#F3EEE3] border border-[#DFD5C3] text-[#5A5046] p-6 text-center ${className}`}
        role="img"
        aria-label={alt}
      >
        <BookOpen className="w-7 h-7 mb-2 text-[#9E1C20]" strokeWidth={1.5} />
        <span className="font-serif text-base text-[#1C1815]">{fallbackTitle}</span>
      </div>
    );
  }

  return (
    <img
      src={activeSrc}
      alt={alt}
      loading={loading}
      decoding="async"
      referrerPolicy="no-referrer"
      onLoad={handleLoad}
      onError={handleError}
      className={className}
    />
  );
};
