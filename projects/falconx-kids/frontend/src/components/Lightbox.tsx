import { useCallback, useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { X, ChevronLeft, ChevronRight } from 'lucide-react';

export default function Lightbox({
  images,
  index,
  onClose,
  onNav,
  caption,
}: {
  images: string[];
  index: number | null;
  onClose: () => void;
  onNav: (i: number) => void;
  caption?: string;
}) {
  const open = index !== null && index >= 0 && index < images.length;

  const prev = useCallback(() => {
    if (index === null) return;
    onNav((index - 1 + images.length) % images.length);
  }, [index, images.length, onNav]);
  const next = useCallback(() => {
    if (index === null) return;
    onNav((index + 1) % images.length);
  }, [index, images.length, onNav]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
      if (e.key === 'ArrowLeft') prev();
      if (e.key === 'ArrowRight') next();
    };
    window.addEventListener('keydown', onKey);
    document.body.style.overflow = 'hidden';
    return () => {
      window.removeEventListener('keydown', onKey);
      document.body.style.overflow = '';
    };
  }, [open, onClose, prev, next]);

  return (
    <AnimatePresence>
      {open && index !== null && (
        <motion.div
          className="fixed inset-0 z-[60] flex items-center justify-center bg-plum-950/85 p-4 backdrop-blur-sm"
          initial={{ opacity: 0 }}
          animate={{ opacity: 1 }}
          exit={{ opacity: 0 }}
          onClick={onClose}
        >
          <button className="absolute right-4 top-4 rounded-full bg-white/15 p-2.5 text-white hover:bg-white/25" onClick={onClose} aria-label="Tutup">
            <X className="h-6 w-6" />
          </button>
          {images.length > 1 && (
            <>
              <button
                className="absolute left-3 top-1/2 -translate-y-1/2 rounded-full bg-white/15 p-2.5 text-white hover:bg-white/25"
                onClick={(e) => { e.stopPropagation(); prev(); }}
                aria-label="Sebelum"
              >
                <ChevronLeft className="h-7 w-7" />
              </button>
              <button
                className="absolute right-3 top-1/2 -translate-y-1/2 rounded-full bg-white/15 p-2.5 text-white hover:bg-white/25"
                onClick={(e) => { e.stopPropagation(); next(); }}
                aria-label="Seterusnya"
              >
                <ChevronRight className="h-7 w-7" />
              </button>
            </>
          )}
          <motion.figure
            key={index}
            initial={{ scale: 0.92, opacity: 0 }}
            animate={{ scale: 1, opacity: 1 }}
            transition={{ type: 'spring', stiffness: 260, damping: 24 }}
            className="max-h-full max-w-3xl"
            onClick={(e) => e.stopPropagation()}
          >
            <img src={images[index]} alt={caption ?? 'Pratonton'} className="max-h-[78vh] rounded-2xl border-4 border-white/90 shadow-2xl" />
            {caption && (
              <figcaption className="mt-3 text-center font-display font-bold text-cream-100">
                {caption} <span className="text-cream-100/60">({index + 1}/{images.length})</span>
              </figcaption>
            )}
          </motion.figure>
        </motion.div>
      )}
    </AnimatePresence>
  );
}
