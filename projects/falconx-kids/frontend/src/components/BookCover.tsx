import { Product } from '../types';

interface ThemeStyle {
  bg: string;
  blob: string;
  text: string;
  chip: string;
}

const THEMES: Record<string, ThemeStyle> = {
  pink: { bg: 'bg-[#ffe3ec]', blob: 'bg-blush-400/50', text: 'text-[#b3406b]', chip: 'bg-blush-400 text-white' },
  purple: { bg: 'bg-[#31276b]', blob: 'bg-mango-400/30', text: 'text-mango-400', chip: 'bg-mango-400 text-plum-950' },
  yellow: { bg: 'bg-[#fff1c2]', blob: 'bg-mango-400/60', text: 'text-[#9a6b06]', chip: 'bg-mango-400 text-plum-950' },
  green: { bg: 'bg-[#e3f6ec]', blob: 'bg-teal-500/40', text: 'text-teal-600', chip: 'bg-teal-500 text-white' },
  blue: { bg: 'bg-[#e3f0ff]', blob: 'bg-sky-400/40', text: 'text-sky-600', chip: 'bg-sky-500 text-white' },
  orange: { bg: 'bg-[#ffedd9]', blob: 'bg-flame-500/40', text: 'text-flame-600', chip: 'bg-flame-500 text-white' },
};

export function themeStyle(color: string): ThemeStyle {
  return THEMES[color] ?? THEMES.purple;
}

/** CSS-drawn children book cover: no external image needed, always beautiful. */
export default function BookCover({ book, className = '' }: { book: Product; className?: string }) {
  const t = themeStyle(book.color);
  const dark = book.color === 'purple';
  return (
    <div className={`relative overflow-hidden rounded-2xl ${t.bg} ${className}`}>
      {/* spine */}
      <div className={`absolute inset-y-0 left-0 w-3 ${dark ? 'bg-white/15' : 'bg-plum-900/10'}`} />
      {/* soft blobs */}
      <div className={`absolute -right-8 -top-10 h-36 w-36 rounded-full ${t.blob} blur-xl`} />
      <div className={`absolute -bottom-10 -left-6 h-32 w-32 rounded-full ${t.blob} blur-xl`} />
      {/* floating math glyphs */}
      <span className={`absolute left-6 top-4 font-display text-3xl font-black ${dark ? 'text-white/25' : 'text-plum-900/15'}`}>+</span>
      <span className={`absolute right-8 top-10 font-display text-2xl font-black ${dark ? 'text-white/25' : 'text-plum-900/15'}`}>=</span>
      <span className={`absolute left-10 bottom-24 font-display text-xl font-black ${dark ? 'text-white/25' : 'text-plum-900/15'}`}>÷</span>
      <span className={`absolute right-10 bottom-28 font-display text-2xl font-black ${dark ? 'text-white/25' : 'text-plum-900/15'}`}>×</span>
      {/* year ribbon */}
      <div className={`absolute right-3 top-3 chip font-display shadow-sm ${t.chip}`}>{book.year}</div>
      {/* mascot */}
      {book.cover && (
        <img
          src={book.cover}
          alt=""
          loading="lazy"
          className="anim-bob absolute bottom-0 right-0 h-[62%] w-auto max-w-[75%] rounded-tl-3xl object-cover object-top drop-shadow-[0_10px_14px_rgba(36,26,61,0.35)]"
        />
      )}
      {/* title block */}
      <div className="absolute inset-x-0 top-0 p-4 pl-6">
        {book.badge && (
          <span className="chip mb-2 bg-flame-500 font-display text-white shadow">{book.badge}</span>
        )}
        <p className={`font-display text-[13px] font-bold uppercase tracking-wide ${t.text}`}>{book.theme}</p>
        <h4 className={`mt-0.5 font-display text-xl font-extrabold leading-tight ${dark ? 'text-white' : 'text-plum-950'}`}>
          {book.title}
        </h4>
        <p className={`mt-1 text-xs font-semibold ${dark ? 'text-white/70' : 'text-plum-900/60'}`}>
          {book.pages} muka · {book.age}
        </p>
      </div>
      {/* gloss */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-br from-white/25 via-transparent to-transparent" />
    </div>
  );
}
