import { Link } from 'react-router-dom';

export default function NotFound() {
  return (
    <div className="mx-auto max-w-md px-4 py-24 text-center">
      <img src="/img/mascot-falcon.jpg" alt="" className="anim-floaty mx-auto w-40 rounded-[2.5rem] border-4 border-white bg-cream-100 shadow-xl" />
      <h1 className="mt-6 font-display text-5xl font-black text-plum-950">404</h1>
      <p className="mt-2 font-display text-xl font-bold text-plum-900">Halaman tidak dijumpai!</p>
      <p className="mt-1 text-plum-900/70">Mata falcon kami pun tak jumpa laman ini. Mari balik ke kedai.</p>
      <Link to="/" className="btn-primary mt-6">Balik ke Utama</Link>
    </div>
  );
}
