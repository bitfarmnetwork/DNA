import { useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { motion } from 'framer-motion';
import { Star, ShoppingCart, Check } from 'lucide-react';
import { Product } from '../types';
import BookCover from './BookCover';
import { useCart } from '../store/cart';

export default function BookCard({ book }: { book: Product }) {
  const add = useCart((s) => s.add);
  const [added, setAdded] = useState(false);
  const navigate = useNavigate();

  const onAdd = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    add(book.slug);
    setAdded(true);
    setTimeout(() => setAdded(false), 1600);
  };

  const stars = Math.round(book.rating);

  return (
    <motion.div whileHover={{ y: -6 }} transition={{ type: 'spring', stiffness: 300, damping: 20 }} className="card group relative flex flex-col overflow-hidden">
      {book.featured && (
        <span className="absolute left-3 top-3 z-10 chip rotate-[-4deg] bg-mango-400 font-display text-plum-950 shadow">★ Pilihan Kami</span>
      )}
      <Link to={`/produk/${book.slug}`} className="block p-3 pb-0" aria-label={`${book.title} — lihat butiran`}>
        <BookCover book={book} className="aspect-[3/4] w-full transition-transform duration-300 group-hover:scale-[1.02]" />
      </Link>
      <div className="flex flex-1 flex-col p-4">
        <div className="flex items-center gap-1">
          {[...Array(5)].map((_, i) => (
            <Star key={i} className={`h-4 w-4 ${i < stars ? 'fill-mango-400 text-mango-500' : 'text-plum-900/20'}`} />
          ))}
          <span className="ml-1 text-xs font-bold text-plum-900/50">({book.reviews})</span>
        </div>
        <h3 className="mt-1.5 font-display text-lg font-extrabold leading-snug text-plum-950">
          <Link to={`/produk/${book.slug}`} className="hover:text-flame-600">{book.title}</Link>
        </h3>
        <p className="mt-1 line-clamp-2 text-sm text-plum-900/60">{book.subtitle}</p>
        <div className="mt-auto pt-3">
          <div className="flex items-end justify-between">
            <div>
              {book.original_price && (
                <span className="mr-1.5 text-sm font-semibold text-plum-900/40 line-through">RM{book.original_price.toFixed(2)}</span>
              )}
              <span className="font-display text-xl font-extrabold text-flame-600">RM{book.price.toFixed(2)}</span>
            </div>
            <button
              onClick={onAdd}
              className={`inline-flex items-center gap-1.5 rounded-full px-4 py-2 font-display text-sm font-bold text-white transition-colors ${
                added ? 'bg-teal-500' : 'bg-plum-900 hover:bg-flame-500'
              }`}
            >
              {added ? <Check className="h-4 w-4" /> : <ShoppingCart className="h-4 w-4" />}
              {added ? 'Ditambah' : 'Tambah'}
            </button>
          </div>
          <div className="mt-3 flex flex-wrap gap-1.5">
            <span className="chip bg-cream-100 text-plum-900/70">{book.year}</span>
            {book.demo && <span className="chip bg-blush-400/20 text-blush-500">Contoh demo</span>}
          </div>
        </div>
      </div>
    </motion.div>
  );
}
