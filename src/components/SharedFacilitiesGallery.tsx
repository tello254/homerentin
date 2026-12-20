import { useState } from 'react';
import { ChevronLeft, ChevronRight, Maximize2 } from 'lucide-react';
import RoomImage from '@/components/RoomImage';
import SharedFacilityLightbox from '@/components/SharedFacilityLightbox';
import type { PropertyImage } from '@/lib/supabase';

interface SharedFacilitiesGalleryProps {
  images: PropertyImage[];
  className?: string;
  aspectClassName?: string;
  eager?: boolean;
}

/**
 * Shows shared facility photos one at a time with a readable caption and
 * previous/next controls. Clicking the photo opens the full-size viewer.
 */
const SharedFacilitiesGallery = ({
  images,
  className = '',
  aspectClassName = 'aspect-[16/10]',
  eager = false,
}: SharedFacilitiesGalleryProps) => {
  const [index, setIndex] = useState(0);
  const [lightboxOpen, setLightboxOpen] = useState(false);

  const usableImages = images.filter((image) => image.url);
  if (usableImages.length === 0) return null;

  const safeIndex = Math.min(index, usableImages.length - 1);
  const current = usableImages[safeIndex];

  const goTo = (nextIndex: number) => {
    setIndex((nextIndex + usableImages.length) % usableImages.length);
  };

  return (
    <>
      <div
        className={`overflow-hidden rounded-2xl border border-gray-100 bg-white ${className}`}
      >
        <div className="relative bg-gray-100">
          <RoomImage
            src={current.url}
            alt={current.caption || `Shared facility ${safeIndex + 1}`}
            containerClassName={`${aspectClassName} w-full cursor-zoom-in`}
            eager={eager}
            onClick={() => setLightboxOpen(true)}
          />

          <div className="pointer-events-none absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent px-3 pb-3 pt-12">
            <div className="flex items-end justify-between gap-3">
              <div className="min-w-0">
                {current.caption && (
                  <p className="inline-block max-w-full rounded-lg bg-black/70 px-2.5 py-1.5 text-sm font-medium leading-snug text-white">
                    {current.caption}
                  </p>
                )}
                <p className="mt-1 text-[11px] font-medium text-white/80">
                  Tap the photo to view it full size
                </p>
              </div>
              <span className="shrink-0 rounded-full bg-black/65 px-2.5 py-1 text-[11px] font-semibold text-white">
                {safeIndex + 1} / {usableImages.length}
              </span>
            </div>
          </div>

          {usableImages.length > 1 && (
            <>
              <button
                type="button"
                onClick={() => goTo(safeIndex - 1)}
                className="absolute left-2 top-1/2 z-10 -translate-y-1/2 rounded-full bg-black/55 p-2 text-white transition-colors hover:bg-black/75"
                aria-label="Previous shared facility"
              >
                <ChevronLeft className="h-5 w-5" />
              </button>
              <button
                type="button"
                onClick={() => goTo(safeIndex + 1)}
                className="absolute right-2 top-1/2 z-10 -translate-y-1/2 rounded-full bg-black/55 p-2 text-white transition-colors hover:bg-black/75"
                aria-label="Next shared facility"
              >
                <ChevronRight className="h-5 w-5" />
              </button>
            </>
          )}

          <button
            type="button"
            onClick={() => setLightboxOpen(true)}
            className="absolute right-2 top-2 z-10 rounded-full bg-black/55 p-2 text-white transition-colors hover:bg-black/75"
            aria-label="View shared facility full size"
          >
            <Maximize2 className="h-4 w-4" />
          </button>
        </div>

        {usableImages.length > 1 && (
          <div className="flex flex-wrap items-center justify-center gap-1.5 border-t border-gray-100 px-3 py-2">
            {usableImages.map((image, dotIndex) => (
              <button
                key={`${image.url}-${dotIndex}`}
                type="button"
                onClick={() => goTo(dotIndex)}
                className={`h-2 rounded-full transition-all ${
                  dotIndex === safeIndex
                    ? 'w-6 bg-kisu-green'
                    : 'w-2 bg-gray-300 hover:bg-gray-400'
                }`}
                aria-label={`Go to shared facility ${dotIndex + 1}`}
              />
            ))}
          </div>
        )}
      </div>

      <SharedFacilityLightbox
        images={usableImages}
        index={safeIndex}
        open={lightboxOpen}
        onIndexChange={setIndex}
        onClose={() => setLightboxOpen(false)}
      />
    </>
  );
};

export default SharedFacilitiesGallery;
