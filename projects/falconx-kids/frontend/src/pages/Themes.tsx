import { Link } from 'react-router-dom';
import { ArrowRight } from 'lucide-react';
import { THEME_META } from '../data/content';

export default function Themes() {
  document.title = 'Koleksi Tema — FalconX Kids Malaysia';
  return (
    <div className="mx-auto max-w-7xl px-4 py-10 sm:px-6">
      <div className="text-center">
        <span className="chip bg-mango-400/25 font-display text-mango-600">Koleksi Tema</span>
        <h1 className="mt-2 font-display text-4xl font-extrabold text-plum-950">Setiap Tema, Satu Pengembaraan</h1>
        <p className="mx-auto mt-3 max-w-2xl text-plum-900/70">
          Maskot, cerita & objektif pembelajaran berbeza bagi setiap koleksi — pilih dunia yang paling anak ananda suka.
        </p>
      </div>

      <div className="mt-10 grid gap-6 md:grid-cols-2 lg:grid-cols-3">
        {THEME_META.map((t) => (
          <Link
            key={t.key}
            to={`/katalog?theme=${encodeURIComponent(t.key)}`}
            className={`group overflow-hidden rounded-[2rem] border-2 border-white shadow-lg transition-transform hover:-translate-y-1.5 ${t.bg}`}
          >
            <div className="relative">
              <img src={t.image} alt={t.key} className="h-48 w-full object-cover" />
              <span className="absolute left-4 top-4 chip bg-white/90 font-display text-plum-950 shadow">{t.emoji} Koleksi</span>
            </div>
            <div className="p-6">
              <h2 className="font-display text-xl font-extrabold text-plum-950">{t.key}</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-plum-900/70">{t.blurb}</p>
              <span className="mt-4 inline-flex items-center gap-1.5 font-display font-bold text-flame-600 group-hover:underline">
                Layari koleksi <ArrowRight className="h-4 w-4" />
              </span>
            </div>
          </Link>
        ))}
      </div>
    </div>
  );
}
