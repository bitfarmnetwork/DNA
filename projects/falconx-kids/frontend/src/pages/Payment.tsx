import { useCallback, useEffect, useState } from 'react';
import { Link, useLocation, useParams } from 'react-router-dom';
import {
  Copy, Check, Download, Smartphone, MessageCircle, Clock, AlertCircle, Loader2, ExternalLink, PartyPopper,
} from 'lucide-react';
import { api } from '../api';
import { OrderView, STATUS_META } from '../types';
import { rm, timeLeft } from '../lib/format';
import { saveOrderToken, getOrderToken } from '../lib/orderToken';

export default function Payment() {
  const { orderId } = useParams();
  const location = useLocation();
  const stateToken = (location.state as { accessToken?: string } | null)?.accessToken;
  const [token, setToken] = useState<string | null>(stateToken ?? (orderId ? getOrderToken(orderId) : null));
  const [order, setOrder] = useState<OrderView | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [confirming, setConfirming] = useState(false);
  const [confirmDone, setConfirmDone] = useState(false);
  const [copied, setCopied] = useState<string | null>(null);
  const [, setTick] = useState(0);

  useEffect(() => {
    if (stateToken && orderId) {
      saveOrderToken(orderId, stateToken);
      setToken(stateToken);
    }
    document.title = 'Bayaran — FalconX Kids Malaysia';
  }, [stateToken, orderId]);

  const load = useCallback(() => {
    if (!orderId || !token) return;
    api.order(orderId, token)
      .then((o) => setOrder(o))
      .catch((e) => setError(e.message));
  }, [orderId, token]);

  useEffect(load, [load]);

  useEffect(() => {
    const t = setInterval(() => setTick((x) => x + 1), 30000); // refresh countdown
    return () => clearInterval(t);
  }, []);

  if (!token) {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center">
        <img src="/img/mascot-falcon.jpg" alt="" className="mx-auto w-28 rounded-3xl bg-cream-100" />
        <h1 className="mt-6 font-display text-3xl font-extrabold text-plum-950">Pautan peribadi diperlukan</h1>
        <p className="mt-2 text-plum-900/70">
          Halaman bayaran hanya boleh diakses melalui pautan peribadi selepas checkout. Sila gunakan pautan yang
          dipaparkan selepas anda menghantar pesanan.
        </p>
        <Link to="/katalog" className="btn-primary mt-6">Kembali ke Katalog</Link>
      </div>
    );
  }

  if (error) {
    return (
      <div className="mx-auto max-w-md px-4 py-24 text-center">
        <AlertCircle className="mx-auto h-14 w-14 text-rose-400" />
        <h1 className="mt-4 font-display text-2xl font-extrabold text-plum-950">Pesanan tidak dijumpai</h1>
        <p className="mt-2 text-plum-900/70">{error}</p>
        <Link to="/katalog" className="btn-primary mt-6">Kembali ke Katalog</Link>
      </div>
    );
  }

  if (!order) {
    return (
      <div className="flex justify-center py-32">
        <Loader2 className="h-10 w-10 animate-spin text-mango-500" />
      </div>
    );
  }

  const { order: o, settings } = order;
  const meta = STATUS_META[o.status];
  const pending = o.status === 'pending_payment';
  const waHref = `https://wa.me/${settings.whatsapp}?text=${encodeURIComponent(order.waMessage)}`;
  const deepLinkHref = settings.tngLink || undefined;

  const copy = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
    } catch {
      const ta = document.createElement('textarea');
      ta.value = text;
      document.body.appendChild(ta);
      ta.select();
      document.execCommand('copy');
      ta.remove();
    }
    setCopied(label);
    setTimeout(() => setCopied(null), 1600);
  };

  const confirm = async () => {
    setConfirming(true);
    try {
      await api.confirmPayment(orderId!, token!);
      setConfirmDone(true);
      load();
    } catch (e: any) {
      setError(e.message);
    } finally {
      setConfirming(false);
    }
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
      {/* header */}
      <div className="card overflow-hidden">
        <div className="bg-gradient-to-r from-plum-900 to-plum-950 p-6 text-white">
          <p className="text-sm font-bold text-cream-100/70">Pesanan</p>
          <div className="mt-1 flex flex-wrap items-center gap-3">
            <h1 className="font-display text-3xl font-black tracking-wide">{o.id}</h1>
            <button
              onClick={() => copy(o.id, 'id')}
              className="rounded-full bg-white/15 p-2 hover:bg-white/25"
              aria-label="Salin ID pesanan"
              title="Salin ID pesanan"
            >
              {copied === 'id' ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
            </button>
          </div>
          <p className="mt-2 text-sm text-cream-100/80">
            Untuk: <strong>{o.customerName}</strong> · Dibuat: {new Date(o.createdAt).toLocaleString('ms-MY', { dateStyle: 'medium', timeStyle: 'short' })}
          </p>
          <span className={`chip mt-3 border-2 ${meta.classes} font-display text-sm !text-inherit`}>
            {meta.emoji} {meta.label}
          </span>
        </div>

        <div className="p-6">
          {confirmDone && (
            <div className="mb-6 rounded-2xl border-2 border-teal-500/40 bg-[#e3f6ec] p-4 text-sm font-bold text-teal-600">
              ✅ Terima kasih! Status “Bayaran Dihantar” telah direkodkan & merchant menerima notifikasi Telegram.
              Semakan biasanya selesai dalam 1–2 jam waktu bekerja.
            </div>
          )}

          {pending ? (
            <>
              {/* amount + expiry */}
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="rounded-2xl bg-[#ffedd9] p-5 text-center">
                  <p className="text-xs font-bold uppercase tracking-wide text-flame-600">Jumlah Bayaran Tepat</p>
                  <div className="mt-1 flex items-center justify-center gap-2">
                    <p className="font-display text-4xl font-black text-plum-950">{rm(o.totalSen)}</p>
                    <button
                      onClick={() => copy((o.totalSen / 100).toFixed(2), 'amount')}
                      className="rounded-full bg-white p-2 shadow hover:bg-cream-100"
                      aria-label="Salin jumlah bayaran"
                      title="Salin jumlah bayaran"
                    >
                      {copied === 'amount' ? <Check className="h-4 w-4 text-teal-600" /> : <Copy className="h-4 w-4" />}
                    </button>
                  </div>
                </div>
                <div className="rounded-2xl bg-cream-100 p-5 text-center">
                  <p className="flex items-center justify-center gap-1.5 text-xs font-bold uppercase tracking-wide text-plum-900/60">
                    <Clock className="h-4 w-4" /> Bayar Sebelum
                  </p>
                  <p className="mt-1 font-display text-2xl font-black text-plum-950">{timeLeft(o.payBy)}</p>
                  <p className="text-xs font-semibold text-plum-900/60">{o.payBy ? new Date(o.payBy).toLocaleString('ms-MY', { dateStyle: 'medium', timeStyle: 'short' }) : ''}</p>
                </div>
              </div>

              {/* QR + merchant */}
              <div className="mt-5 grid gap-5 rounded-3xl border-2 border-cream-200 p-5 sm:grid-cols-[auto_1fr] sm:items-center">
                <div className="mx-auto w-44">
                  {settings.tngQr ? (
                    <a href={settings.tngQr} download={`falconx-tng-${o.id}.png`} title="Simpan QR" className="block">
                      <img src={settings.tngQr} alt="QR Touch ’n Go merchant" className="w-full rounded-2xl border-2 border-cream-200" />
                    </a>
                  ) : (
                    <div className="flex aspect-square w-full flex-col items-center justify-center rounded-2xl border-2 border-dashed border-plum-900/25 bg-cream-50 p-3 text-center">
                      <span className="text-3xl">📱</span>
                      <p className="mt-1 text-xs font-bold text-plum-900/60">QR merchant akan dipaparkan di sini (konfigurasi admin)</p>
                    </div>
                  )}
                  <p className="mt-2 text-center text-[11px] font-semibold text-plum-900/60">
                    {settings.tngQr ? 'Klik / tekan lama untuk simpan QR' : 'Tips: tekan lama imej untuk simpan'}
                  </p>
                </div>
                <div>
                  <p className="text-xs font-bold uppercase tracking-wide text-plum-900/60">Akaun Merchant Touch ’n Go</p>
                  <p className="mt-1 font-display text-2xl font-extrabold text-plum-950">{settings.tngName}</p>
                  <p className="mt-2 text-sm font-semibold leading-relaxed text-plum-900/75">
                    1. Imbas QR / bayar <strong>jumlah tepat {rm(o.totalSen)}</strong> ke akaun di atas.<br />
                    2. Screenshot resit bayaran anda.<br />
                    3. Hantar resit ke WhatsApp kami menggunakan butang di bawah.
                  </p>
                  <div className="mt-4 flex flex-wrap gap-2">
                    {deepLinkHref && (
                      <a href={deepLinkHref} target="_blank" rel="noreferrer" className="btn-secondary !px-5 !py-2.5 !text-base">
                        <Smartphone className="h-5 w-5" /> Buka Touch ’n Go <ExternalLink className="h-4 w-4 opacity-70" />
                      </a>
                    )}
                    <a href={waHref} target="_blank" rel="noreferrer" className="inline-flex items-center gap-2 rounded-full bg-emerald-500 px-5 py-2.5 font-display text-base font-bold text-white shadow-[0_5px_0_0_#047857] transition-all active:translate-y-[3px] active:shadow-[0_2px_0_0_#047857]">
                      <MessageCircle className="h-5 w-5" /> Hantar Resit via WhatsApp
                    </a>
                  </div>
                </div>
              </div>

              {/* pre-filled message preview */}
              <details className="mt-4 rounded-2xl bg-cream-100 p-4">
                <summary className="cursor-pointer font-display font-bold text-plum-950">Lihat mesej WhatsApp terpraisamat</summary>
                <pre className="mt-3 whitespace-pre-wrap text-xs leading-relaxed text-plum-900/75">{order.waMessage}</pre>
              </details>

              {/* confirm button */}
              <button
                onClick={confirm}
                disabled={confirming || confirmDone}
                className="btn-primary mt-6 w-full !py-4 !text-lg"
              >
                {confirming ? <Loader2 className="h-5 w-5 animate-spin" /> : <Check className="h-5 w-5" />}
                {confirmDone ? 'Bayaran Telah Dihantar ✓' : 'Saya Sudah Membuat Bayaran'}
              </button>
              <p className="mt-2 text-center text-xs font-semibold text-plum-900/60">
                Tekan butang ini <strong>selepas</strong> anda bayar & hantar resit. Merchant akan semak di aplikasi TnG dan
                meluluskan pesanan anda.
              </p>
            </>
          ) : (
            /* non-pending: summary + link to status page */
            <div className="text-center">
              <span className="text-5xl">{meta.emoji}</span>
              <h2 className="mt-3 font-display text-2xl font-extrabold text-plum-950">{meta.label}</h2>
              <p className="mx-auto mt-2 max-w-sm text-sm font-semibold text-plum-900/70">{meta.description}</p>
              <p className="mt-4 text-sm font-bold text-plum-900/60">Jumlah: {rm(o.totalSen)}</p>
              <Link to={`/pesanan/${orderId}`} className="btn-primary mt-5">Lihat Halaman Status Pesanan</Link>
            </div>
          )}
        </div>
      </div>

      {/* items list */}
      <div className="card mt-6 p-6">
        <h2 className="font-display text-lg font-extrabold text-plum-950">Produk dalam Pesanan</h2>
        <ul className="mt-3 space-y-2 text-sm font-semibold text-plum-900/80">
          {order.items.map((it) => (
            <li key={it.slug} className="flex justify-between gap-3 border-b border-dashed border-cream-200 pb-2 last:border-none">
              <span>{it.title} × {it.qty}</span>
              <span>{rm(it.lineTotalSen)}</span>
            </li>
          ))}
        </ul>
      </div>

      <p className="mt-6 text-center text-sm text-plum-900/60">
        Simpan halaman ini — pautan peribadi anda:{' '}
        <Link to={`/pesanan/${orderId}`} className="font-bold text-flame-600 hover:underline">status pesanan</Link>
      </p>
    </div>
  );
}
