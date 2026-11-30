import { useEffect, useState } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ShieldCheck, MessageCircle, Lock, Send, AlertCircle, Loader2 } from 'lucide-react';
import { api } from '../api';
import { Product } from '../types';
import { useCart } from '../store/cart';
import { validateMalaysianPhone } from '../lib/format';
import Turnstile from '../components/Turnstile';

export default function Checkout() {
  const items = useCart((s) => s.items);
  const [products, setProducts] = useState<Product[]>([]);
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [tsToken, setTsToken] = useState<string | null>(null);
  const [agree, setAgree] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const navigate = useNavigate();

  useEffect(() => {
    api.products().then((r: any) => setProducts(r.products)).catch(() => {});
    document.title = 'Checkout — FalconX Kids Malaysia';
  }, []);

  const lines = items
    .map((i) => ({ item: i, product: products.find((p) => p.slug === i.slug) }))
    .filter((l): l is { item: typeof l.item; product: Product } => !!l.product);
  const total = lines.reduce((sum, l) => sum + l.product.price * l.item.qty, 0);

  const phoneOk = validateMalaysianPhone(phone);
  const canSubmit = name.trim().length >= 2 && phoneOk && tsToken !== null && agree && !busy && lines.length > 0;

  const submit = async () => {
    if (!canSubmit) return;
    setBusy(true);
    setError(null);
    try {
      const res = await api.checkout({
        items: items.map((i) => ({ slug: i.slug, qty: i.qty })),
        name: name.trim(),
        phone,
        email: email.trim() || undefined,
        turnstileToken: tsToken ?? undefined,
      });
      navigate(`/bayar/${res.orderId}`, { state: { accessToken: res.accessToken } });
    } catch (e: any) {
      setError(e.message ?? 'Checkout gagal. Sila cuba lagi.');
      setBusy(false);
    }
  };

  if (items.length === 0 && !busy) {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center">
        <h1 className="font-display text-3xl font-extrabold text-plum-950">Troli kosong</h1>
        <p className="mt-2 text-plum-900/70">Tambah buku ke troli sebelum checkout.</p>
        <Link to="/katalog" className="btn-primary mt-6">Layari Katalog</Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl px-4 py-10 sm:px-6">
      <h1 className="font-display text-3xl font-extrabold text-plum-950 sm:text-4xl">Checkout</h1>
      <p className="mt-1 text-plum-900/70">Tiada pendaftaran akaun diperlukan — hanya nama & nombor WhatsApp.</p>

      <div className="mt-8 grid gap-8 lg:grid-cols-[1fr_380px]">
        {/* form */}
        <div className="card p-6">
          <h2 className="font-display text-xl font-extrabold text-plum-950">Maklumat Anda</h2>
          <div className="mt-5 grid gap-4">
            <div>
              <label htmlFor="name" className="label">Nama Penuh *</label>
              <input id="name" className="input" value={name} onChange={(e) => setName(e.target.value)} placeholder="cth: Nurul Aisyah binti Ahmad" autoComplete="name" />
            </div>
            <div>
              <label htmlFor="phone" className="label">Nombor WhatsApp *</label>
              <input id="phone" className="input" value={phone} onChange={(e) => setPhone(e.target.value)} placeholder="cth: 0123456789" inputMode="tel" autoComplete="tel" />
              {phone && !phoneOk && (
                <p className="mt-1.5 flex items-center gap-1 text-xs font-bold text-rose-500">
                  <AlertCircle className="h-4 w-4" /> Format nombor Malaysia tidak sah (cth: 0123456789)
                </p>
              )}
            </div>
            <div>
              <label htmlFor="email" className="label">Emel (pilihan)</label>
              <input id="email" className="input" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="untuk salinan resif digital" autoComplete="email" />
            </div>
          </div>

          <div className="mt-6">
            <p className="label">Pengesahan keselamatan *</p>
            <Turnstile onToken={setTsToken} />
            {!tsToken && <p className="text-xs font-semibold text-plum-900/50">Sila lengkapkan semakan keselamatan di atas.</p>}
          </div>

          <label className="mt-6 flex cursor-pointer items-start gap-3 rounded-2xl bg-cream-100 p-4">
            <input type="checkbox" checked={agree} onChange={(e) => setAgree(e.target.checked)} className="mt-1 h-5 w-5 accent-flame-500" />
            <span className="text-sm font-semibold leading-relaxed text-plum-900/80">
              Saya faham semua buku adalah <strong>fail digital PDF</strong> (tiada penghantaran fizikal), bayaran dibuat secara
              manual melalui Touch ’n Go eWallet & diluluskan oleh merchant selepas semakan. Saya bersetuju dengan{' '}
              <Link to="/polisi-bayaran" className="text-flame-600 underline">Polisi Bayaran & Refund</Link> dan{' '}
              <Link to="/polisi-privasi" className="text-flame-600 underline">Polisi Privasi</Link>.
            </span>
          </label>

          {error && (
            <p className="mt-4 flex items-start gap-2 rounded-2xl border-2 border-rose-200 bg-rose-50 p-4 text-sm font-bold text-rose-600">
              <AlertCircle className="mt-0.5 h-5 w-5 shrink-0" /> {error}
            </p>
          )}

          <button onClick={submit} disabled={!canSubmit} className="btn-primary mt-6 w-full">
            {busy ? <Loader2 className="h-5 w-5 animate-spin" /> : <Send className="h-5 w-5" />}
            {busy ? 'Menghantar…' : 'Hantar Pesanan'}
          </button>
          <p className="mt-3 flex items-center justify-center gap-1.5 text-xs font-semibold text-plum-900/60">
            <Lock className="h-3.5 w-3.5" /> Pesanan dijamin & harga disahkan oleh pelayan
          </p>
        </div>

        {/* summary */}
        <div>
          <div className="card sticky top-24 p-6">
            <h2 className="font-display text-xl font-extrabold text-plum-950">Ringkasan Pesanan</h2>
            <ul className="mt-4 space-y-3">
              {lines.map(({ item, product }) => (
                <li key={product.slug} className="flex items-start justify-between gap-3 text-sm">
                  <div>
                    <p className="font-display font-bold text-plum-950">{product.title}</p>
                    <p className="text-xs font-semibold text-plum-900/60">
                      {item.qty} × RM{product.price.toFixed(2)} · 2 fail PDF
                    </p>
                  </div>
                  <span className="font-display font-extrabold text-plum-950">RM{(product.price * item.qty).toFixed(2)}</span>
                </li>
              ))}
            </ul>
            <div className="mt-4 flex items-end justify-between border-t-2 border-dashed border-cream-200 pt-4">
              <span className="font-display text-lg font-bold text-plum-950">Jumlah Bayaran</span>
              <span className="font-display text-3xl font-black text-flame-600">RM{total.toFixed(2)}</span>
            </div>
            <ul className="mt-5 space-y-2.5 text-sm font-semibold text-plum-900/75">
              <li className="flex items-center gap-2"><MessageCircle className="h-4 w-4 text-emerald-500" /> Bayar dengan Touch ’n Go eWallet</li>
              <li className="flex items-center gap-2"><ShieldCheck className="h-4 w-4 text-emerald-500" /> Merchant sahkan bayaran sebelum muat turun</li>
              <li className="flex items-center gap-2"><Lock className="h-4 w-4 text-emerald-500" /> Akses muat turun 30 hari · 10 muat turun / fail</li>
            </ul>
          </div>
        </div>
      </div>
    </div>
  );
}
