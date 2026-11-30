import { useEffect, useState } from 'react';
import { Loader2, Save, Upload } from 'lucide-react';
import { api } from '../../api';
import { AdminHead, Card, Field, inputCls, btnCls } from '../ui';

export default function Settings() {
  const [s, setS] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [qrFile, setQrFile] = useState<File | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    api.adminSettings().then((r: any) => setS(r.settings)).catch((e) => setError(e.message));
  }, []);

  const set = (patch: Record<string, unknown>) => setS({ ...s, ...patch });

  const save = async () => {
    setBusy(true);
    setMsg(null);
    setError(null);
    try {
      const payload = {
        storeName: s.storeName,
        whatsapp: s.whatsapp,
        supportEmail: s.supportEmail ?? '',
        tngName: s.tngName,
        tngLink: s.tngLink || '',
        orderExpiryHours: parseInt(s.orderExpiryHours, 10),
        downloadDays: parseInt(s.downloadDays, 10),
        downloadLimit: parseInt(s.downloadLimit, 10),
        banners: s.banners ?? [],
        maintenance: !!s.maintenance,
        policyPrivacy: s.policyPrivacy ?? '',
        policyPayment: s.policyPayment ?? '',
      };
      await api.adminUpdateSettings(payload);
      if (qrFile) {
        await api.adminUpload(qrFile, 'qr');
        setQrFile(null);
      }
      setMsg('✓ Tetapan disimpan.');
    } catch (e: any) {
      setError(e.message ?? 'Gagal menyimpan');
    } finally {
      setBusy(false);
    }
  };

  if (error && !s) return <Card className="text-rose-300">{error}</Card>;
  if (!s) return <div className="flex justify-center py-24"><Loader2 className="h-9 w-9 animate-spin text-mango-400" /></div>;

  return (
    <div>
      <AdminHead title="Tetapan Kedai" sub="Konfigurasi tanpa ubah kod." />
      {msg && <Card className="mb-4 border-emerald-400/40 text-sm font-bold text-emerald-300">{msg}</Card>}
      {error && <Card className="mb-4 border-rose-400/40 text-sm font-bold text-rose-300">{error}</Card>}

      <div className="grid gap-5 lg:grid-cols-2">
        <Card>
          <h2 className="font-display text-lg font-extrabold text-cream-100">Maklumat Kedai</h2>
          <div className="mt-3 grid gap-3">
            <Field label="Nama kedai">
              <input value={s.storeName ?? ''} onChange={(e) => set({ storeName: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Nombor WhatsApp merchant" hint="Format antarabangsa tanpa +, cth: 60123456789">
              <input value={s.whatsapp ?? ''} onChange={(e) => set({ whatsapp: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Emel sokongan (pilihan)">
              <input value={s.supportEmail ?? ''} onChange={(e) => set({ supportEmail: e.target.value })} className={inputCls} />
            </Field>
          </div>
        </Card>

        <Card>
          <h2 className="font-display text-lg font-extrabold text-cream-100">Bayaran Touch ’n Go</h2>
          <div className="mt-3 grid gap-3">
            <Field label="Nama akaun merchant TnG" hint="Dipaparkan pada halaman bayaran">
              <input value={s.tngName ?? ''} onChange={(e) => set({ tngName: e.target.value })} className={inputCls} />
            </Field>
            <Field label="Pautan pembayaran TnG (pilihan)" hint="Pautan pay/deep-link rasmi merchant — dibiarkan kosong jika tiada">
              <input value={s.tngLink ?? ''} onChange={(e) => set({ tngLink: e.target.value })} className={inputCls} placeholder="https://..." />
            </Field>
            <label className="rounded-xl border border-dashed border-white/20 p-4 text-sm text-cream-100/70">
              <Upload className="mr-2 inline h-4 w-4" /> QR merchant (PNG/JPG)
              {s.tngQr && (
                <span className="mt-2 flex items-center gap-2">
                  <img src={s.tngQr} alt="QR semasa" className="h-20 w-20 rounded-lg border border-white/20" />
                  <span className="text-xs text-emerald-300">QR aktif ✓</span>
                </span>
              )}
              <input
                type="file"
                accept="image/*"
                className="mt-2 block w-full text-xs"
                onChange={(e) => setQrFile(e.target.files?.[0] ?? null)}
              />
              {qrFile && <span className="text-xs font-bold text-emerald-300">✓ {qrFile.name} — disimpan bila anda klik Simpan</span>}
            </label>
          </div>
        </Card>

        <Card>
          <h2 className="font-display text-lg font-extrabold text-cream-100">Peraturan Pesanan</h2>
          <div className="mt-3 grid grid-cols-3 gap-3">
            <Field label="Tamat tempoh bayar (jam)">
              <input value={s.orderExpiryHours ?? 24} onChange={(e) => set({ orderExpiryHours: e.target.value })} className={inputCls} inputMode="numeric" />
            </Field>
            <Field label="Akses muat turun (hari)">
              <input value={s.downloadDays ?? 30} onChange={(e) => set({ downloadDays: e.target.value })} className={inputCls} inputMode="numeric" />
            </Field>
            <Field label="Had muat turun / fail">
              <input value={s.downloadLimit ?? 10} onChange={(e) => set({ downloadLimit: e.target.value })} className={inputCls} inputMode="numeric" />
            </Field>
          </div>
          <label className="mt-4 flex items-center gap-3 rounded-xl bg-rose-500/10 p-4 text-sm font-bold text-rose-200">
            <input
              type="checkbox"
              checked={!!s.maintenance}
              onChange={(e) => set({ maintenance: e.target.checked })}
              className="h-5 w-5 accent-rose-400"
            />
            Mod Penyelenggaraan — storefront menunjukkan notis & checkout ditutup
          </label>
        </Card>

        <Card>
          <h2 className="font-display text-lg font-extrabold text-cream-100">Promosi & Polisi</h2>
          <div className="mt-3 grid gap-3">
            <Field label="Banner promosi (satu baris satu banner)">
              <textarea
                value={(s.banners ?? []).join('\n')}
                onChange={(e) => set({ banners: e.target.value.split('\n').filter(Boolean) })}
                className={`${inputCls} min-h-20`}
              />
            </Field>
            <Field label="Polisi Privasi (kosong = polisi contoh lalai)">
              <textarea value={s.policyPrivacy ?? ''} onChange={(e) => set({ policyPrivacy: e.target.value })} className={`${inputCls} min-h-24`} />
            </Field>
            <Field label="Polisi Bayaran & Refund (kosong = polisi contoh lalai)">
              <textarea value={s.policyPayment ?? ''} onChange={(e) => set({ policyPayment: e.target.value })} className={`${inputCls} min-h-24`} />
            </Field>
          </div>
        </Card>
      </div>

      <button onClick={save} disabled={busy} className={`${btnCls} mt-6 w-full sm:w-auto`}>
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />} Simpan Tetapan
      </button>
    </div>
  );
}
