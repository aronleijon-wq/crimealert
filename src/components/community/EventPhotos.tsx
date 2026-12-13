import { useCallback, useEffect, useState } from 'react';
import { createPortal } from 'react-dom';
import { Link } from 'react-router-dom';
import { Camera, ChevronLeft, ChevronRight, Plus, X } from 'lucide-react';
import type { Incident } from '@/data/mockIncidents';
import { formatTimeAgo } from '@/lib/timeAgo';

interface Props {
  /** Reports from the spot that carry a photo, oldest first (hooks/useEventReports) */
  photos: Incident[];
  /** "Lägg till foto": the report form with the event filled in, while someone can still be there */
  addTo?: string | null;
}

/**
 * Photos from people on the spot of a police event, at the top of its page: the newest large,
 * the rest as a strip, and every one full screen when tapped.
 */
const EventPhotos = ({ photos, addTo }: Props) => {
  const [open, setOpen] = useState<number | null>(null);
  if (photos.length === 0) return null;
  const newestFirst = [...photos].reverse();
  const lead = newestFirst[0];

  return (
    <section aria-labelledby="foton-fran-platsen" className="mb-6">
      <div className="mb-2 flex items-center justify-between gap-3">
        <h2 id="foton-fran-platsen" className="flex items-center gap-2 text-sm font-semibold text-foreground">
          <Camera className="h-4 w-4 text-primary" aria-hidden />
          {photos.length === 1 ? 'Foto från platsen' : `${photos.length} foton från platsen`}
        </h2>
        {addTo && (
          <Link to={addTo} className="inline-flex items-center gap-1 text-xs font-semibold text-primary hover:underline">
            <Plus className="h-3.5 w-3.5" aria-hidden />Lägg till foto
          </Link>
        )}
      </div>

      <button
        type="button"
        onClick={() => setOpen(0)}
        className="group relative block w-full overflow-hidden rounded-2xl border border-[hsl(var(--ca-line-strong))] bg-[hsl(var(--ca-base-3))]"
        aria-label="Visa fotot i helskärm"
      >
        <img src={lead.image_url ?? ''} alt="Foto från platsen" loading="lazy" decoding="async" className="aspect-[16/10] w-full object-cover transition duration-300 group-hover:scale-[1.01]" />
        <span className="absolute bottom-2 left-3 rounded bg-black/60 px-2 py-0.5 text-[11px] text-white/90 backdrop-blur">
          Från en användare på plats · {formatTimeAgo(lead.time)}
        </span>
      </button>

      {newestFirst.length > 1 && (
        <ul className="mt-2 flex snap-x gap-2 overflow-x-auto pb-1" aria-label="Fler foton">
          {newestFirst.slice(1).map((p, i) => (
            <li key={p.id} className="shrink-0 snap-start">
              <button
                type="button"
                onClick={() => setOpen(i + 1)}
                className="block h-[72px] w-[96px] overflow-hidden rounded-xl border border-[hsl(var(--ca-line-strong))] bg-[hsl(var(--ca-base-3))] transition hover:border-primary"
                aria-label={`Visa foto ${i + 2} av ${newestFirst.length}`}
              >
                <img src={p.image_url ?? ''} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
              </button>
            </li>
          ))}
        </ul>
      )}

      {open !== null && <Viewer photos={newestFirst} start={open} onClose={() => setOpen(null)} />}
    </section>
  );
};

/** Full screen, one photo at a time: arrows, the keyboard and Escape */
const Viewer = ({ photos, start, onClose }: { photos: Incident[]; start: number; onClose: () => void }) => {
  const [index, setIndex] = useState(start);
  const step = useCallback((by: number) => setIndex((i) => (i + by + photos.length) % photos.length), [photos.length]);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      else if (e.key === 'ArrowRight') step(1);
      else if (e.key === 'ArrowLeft') step(-1);
    };
    window.addEventListener('keydown', onKey);
    const overflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => { window.removeEventListener('keydown', onKey); document.body.style.overflow = overflow; };
  }, [onClose, step]);

  const photo = photos[index];
  const many = photos.length > 1;
  return createPortal(
    <div role="dialog" aria-modal="true" aria-label="Foton från platsen" className="fixed inset-0 z-[3000] flex flex-col bg-black text-white" onClick={onClose}>
      <div className="flex items-center justify-between px-4 pb-2" style={{ paddingTop: 'calc(env(safe-area-inset-top, 0px) + 12px)' }}>
        <span className="text-sm text-white/70">{many ? `${index + 1} av ${photos.length}` : 'Foto från platsen'}</span>
        <button type="button" onClick={onClose} className="flex h-10 w-10 items-center justify-center rounded-full bg-white/10 active:bg-white/20" aria-label="Stäng">
          <X className="h-5 w-5" aria-hidden />
        </button>
      </div>
      <div className="relative flex min-h-0 flex-1 items-center justify-center px-2" onClick={(e) => e.stopPropagation()}>
        <img src={photo.image_url ?? ''} alt="Foto från platsen" className="max-h-full max-w-full rounded-lg object-contain" />
        {many && (
          <>
            <button type="button" onClick={() => step(-1)} className="absolute left-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 active:bg-black/70" aria-label="Föregående foto">
              <ChevronLeft className="h-6 w-6" aria-hidden />
            </button>
            <button type="button" onClick={() => step(1)} className="absolute right-2 top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 active:bg-black/70" aria-label="Nästa foto">
              <ChevronRight className="h-6 w-6" aria-hidden />
            </button>
          </>
        )}
      </div>
      <p className="px-4 pt-3 text-center text-sm text-white/80" style={{ paddingBottom: 'calc(env(safe-area-inset-bottom, 0px) + 16px)' }} onClick={(e) => e.stopPropagation()}>
        {photo.description || photo.title} · {formatTimeAgo(photo.time)}
      </p>
    </div>,
    document.body,
  );
};

export default EventPhotos;
