import { useState } from 'react';
import { Link, NavLink, useLocation } from 'react-router-dom';
import { ShoppingBag, Menu, X, Globe } from 'lucide-react';
import { useCart, cartCount } from '../store/cart';

const LINKS = [
  { to: '/katalog', ms: 'Katalog', en: 'Catalogue' },
  { to: '/tema', ms: 'Tema', en: 'Themes' },
  { to: '/cara-beli', ms: 'Cara Beli', en: 'How It Works' },
  { to: '/faq', ms: 'FAQ', en: 'FAQ' },
];

export default function Nav() {
  const [open, setOpen] = useState(false);
  const [lang, setLang] = useState<'ms' | 'en'>('ms');
  const items = useCart((s) => s.items);
  const count = cartCount(items);
  const { pathname } = useLocation();
  const onAdmin = pathname.startsWith('/admin');
  if (onAdmin) return null;

  return (
    <header className="sticky top-0 z-40 border-b-2 border-plum-900/10 bg-cream-50/95 backdrop-blur-md">
      <div className="mx-auto flex h-16 max-w-7xl items-center gap-3 px-4 sm:px-6">
        <Link to="/" className="flex items-center gap-2.5" onClick={() => setOpen(false)}>
          <img src="/img/mascot-falcon.jpg" alt="" className="h-11 w-11 rounded-full border-2 border-mango-400 bg-cream-100 object-cover" />
          <span className="leading-none">
            <span className="font-display text-xl font-extrabold text-plum-900">
              FalconX<span className="text-flame-500"> Kids</span>
            </span>
            <span className="block text-[10px] font-bold uppercase tracking-[0.18em] text-plum-900/60">Malaysia</span>
          </span>
        </Link>

        <nav className="ml-6 hidden items-center gap-1 lg:flex">
          {LINKS.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              className={({ isActive }) =>
                `rounded-full px-4 py-2 font-display font-bold transition-colors ${
                  isActive ? 'bg-plum-900 text-cream-50' : 'text-plum-900/80 hover:bg-plum-900/10'
                }`
              }
            >
              {lang === 'ms' ? l.ms : l.en}
            </NavLink>
          ))}
        </nav>

        <div className="ml-auto flex items-center gap-2">
          <button
            onClick={() => setLang(lang === 'ms' ? 'en' : 'ms')}
            className="hidden items-center gap-1.5 rounded-full border-2 border-plum-900/20 px-3 py-1.5 text-sm font-bold text-plum-900 hover:bg-plum-900/5 sm:inline-flex"
            aria-label="Tukar bahasa / Switch language"
          >
            <Globe className="h-4 w-4" /> {lang.toUpperCase()}
          </button>
          <Link
            to="/cart"
            className="relative inline-flex items-center gap-2 rounded-full bg-plum-900 px-4 py-2 font-display font-bold text-cream-50 transition-transform hover:scale-[1.03]"
          >
            <ShoppingBag className="h-5 w-5" />
            <span className="hidden sm:inline">Troli</span>
            {count > 0 && (
              <span className="anim-pop absolute -right-1.5 -top-1.5 flex h-6 min-w-6 items-center justify-center rounded-full border-2 border-cream-50 bg-flame-500 px-1 text-xs font-extrabold text-white">
                {count}
              </span>
            )}
          </Link>
          <button
            className="rounded-full p-2 text-plum-900 hover:bg-plum-900/10 lg:hidden"
            onClick={() => setOpen(!open)}
            aria-label="Menu"
            aria-expanded={open}
          >
            {open ? <X className="h-6 w-6" /> : <Menu className="h-6 w-6" />}
          </button>
        </div>
      </div>

      {open && (
        <nav className="border-t-2 border-plum-900/10 bg-cream-50 px-4 pb-4 pt-2 lg:hidden">
          {LINKS.map((l) => (
            <NavLink
              key={l.to}
              to={l.to}
              onClick={() => setOpen(false)}
              className={({ isActive }) =>
                `block rounded-2xl px-4 py-3 font-display text-lg font-bold ${isActive ? 'bg-plum-900 text-cream-50' : 'text-plum-900 hover:bg-plum-900/10'}`
              }
            >
              {lang === 'ms' ? l.ms : l.en}
            </NavLink>
          ))}
          <button
            onClick={() => setLang(lang === 'ms' ? 'en' : 'ms')}
            className="mt-2 flex w-full items-center gap-2 rounded-2xl px-4 py-3 font-display text-lg font-bold text-plum-900 hover:bg-plum-900/10"
          >
            <Globe className="h-5 w-5" /> Bahasa: {lang === 'ms' ? 'Melayu' : 'English'}
          </button>
        </nav>
      )}
    </header>
  );
}
