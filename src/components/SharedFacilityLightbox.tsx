import { useEffect, useRef } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import type { PropertyImage } from '@/lib/supabase';

interface SharedFacilityLightboxProps {
  images: PropertyImage[];
  index: number;
  open: boolean;
  onIndexChange: (index: number) => void;
  onClose: () => void;
}

/**
 * Full-size shared facility viewer. One photo is shown at a time so the
 * caption stays readable, with arrows, dots and swipe gestures to move on.
 */
const SharedFacilityLightbox = ({
  images,
  index,
  open,
  onIndexChange,
  onClose,
}: SharedFacilityLightboxProps) => {
  const touchStartX = useRef<number | null>(null);
  const usableImages = images.filter((image) => image.url);
  const count = usableImages.length;
  const safeIndex = count > 0 ? Math.min(Math.max(index, 0), count - 1) : 0;
  const current = usableImages[safeIndex];

  const goTo = (nextIndex: number) => {
    if (count === 0) return;
    onIndexChange((nextIndex + count) % count);
  };

  useEffect(() => {
    if (!open || count < 2) return;

    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'ArrowLeft') {
        event.preventDefault();
        onIndexChange((safeIndex - 1 + count) % count);
      } else if (event.key === 'ArrowRight') {
        event.preventDefault();
        onIndexChange((safeIndex + 1) % count);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [open, count, safeIndex, onIndexChange]);

  if (!current) return null;

  const handleTouchStart = (event: React.TouchEvent<HTMLDivElement>) => {
    touchStartX.current = event.touches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (event: React.TouchEvent<HTMLDivElement>) => {
    const startX = touchStartX.current;
    touchStartX.current = null;
    if (startX === null) return;

    const endX = event.changedTouches[0]?.clientX;
    if (endX === undefined) return;

    const distance = endX - startX;
    if (Math.abs(distance) < 50) return;
    goTo(safeIndex + (distance < 0 ? 1 : -1));
  };

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen) onClose();
      }}
    >
      <DialogContent className="w-[calc(100vw-0.5rem)] max-w-6xl border-0 bg-gray-950 p-0 text-white sm:w-[94vw] sm:rounded-2xl">
        <DialogTitle className="sr-only">Shared facilities photos</DialogTitle>

        <div className="flex items-center justify-between gap-3 border-b border-white/10 px-4 py-2.5 pr-12">
          <p className="text-xs font-medium text-white/70">
            Shared facility {safeIndex + 1} of {count}
          </p>
          {current.caption && (
            <p className="hidden truncate text-xs text-white/60 sm:block">{current.caption}</p>
          )}
        </div>

        <div
          className="relative flex items-center justify-center bg-black"
          onTouchStart={handleTouchStart}
          onTouchEnd={handleTouchEnd}
        >
          <img
            src={current.url}
            alt={current.caption || `Shared facility ${safeIndex + 1}`}
            className="max-h-[62vh] w-full object-contain sm:max-h-[70vh]"
            draggable={false}
            onError={(event) => {
              event.currentTarget.src = '/placeholder.svg';
            }}
          />

          {count > 1 && (
            <>
              <button
                type="button"
                onClick={() => goTo(safeIndex - 1)}
                className="absolute left-2 top-1/2 z-10 -translate-y-1/2 rounded-full bg-black/60 p-2.5 text-white transition-colors hover:bg-black/80 sm:left-4"
                aria-label="Previous shared facility"
              >
                <ChevronLeft className="h-6 w-6" />
              </button>
              <button
                type="button"
                onClick={() => goTo(safeIndex + 1)}
                className="absolute right-2 top-1/2 z-10 -translate-y-1/2 rounded-full bg-black/60 p-2.5 text-white transition-colors hover:bg-black/80 sm:right-4"
                aria-label="Next shared facility"
              >
                <ChevronRight className="h-6 w-6" />
              </button>
            </>
          )}
        </div>

        {current.caption && (
          <div className="bg-gray-900 px-4 py-3 text-center">
            <p className="mx-auto max-w-3xl text-sm font-medium leading-relaxed text-white">
              {current.caption}
            </p>
          </div>
        )}

        {count > 1 && (
          <div className="flex flex-wrap items-center justify-center gap-1.5 px-4 py-2.5">
            {usableImages.map((image, dotIndex) => (
              <button
                key={`${image.url}-${dotIndex}`}
                type="button"
                onClick={() => goTo(dotIndex)}
                className={`h-2 rounded-full transition-all ${
                  dotIndex === safeIndex
                    ? 'w-6 bg-white'
                    : 'w-2 bg-white/40 hover:bg-white/70'
                }`}
                aria-label={`Go to shared facility ${dotIndex + 1}`}
              />
            ))}
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
};

export default SharedFacilityLightbox;
