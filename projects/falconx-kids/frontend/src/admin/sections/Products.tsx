import { useCallback, useEffect, useState } from 'react';
import { Loader2, Plus, ArrowLeft, Save, Upload, Eye, EyeOff, AlertTriangle, FileCheck, FileX } from 'lucide-react';
import { api } from '../../api';
import { YEARS, THEME_META } from '../../data/content';
import { AdminHead, Card, Field, inputCls, btnCls, btnGhost } from '../ui';

const COLORS = ['pink', 'purple', 'yellow', 'green', 'blue', 'orange'];

interface EditState {
  slug: string | null; // null = create new
  title: string;
  subtitle: string;
  description: string;
  age: string;
  year: string;
  theme: string;
  color: string;
  pages: string;
  price: string;
  featured: boolean;
  published: boolean;
  demo: boolean;
}

const EMPTY: EditState = {
  slug: null,
  title: '',
  subtitle: '',
  description: '',
  age: '7-9 tahun',
  year: 'Tahun 1',
  theme: 'Akademi Matematik',
  color: 'orange',
  pages: '20',
  price: '9.90',
  featured: false,
  published: false,
  demo: true,
};

export default function Products() {
  const [products, setProducts] = useState<any[] | null>(null);
  const [editing, setEditing] = useState<EditState | null>(null);
  const [existing, setExisting] = useState<any>(null);
  const [files, setFiles] = useState<{ cover?: File; pdfColor?: File; pdfInk?: File; previews: File[] }>({ previews: [] });
  const [busy, setBusy] = useState(false);
  const [uploadNote, setUploadNote] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(() => {
    api.adminProducts().then((r: any) => setProducts(r.products)).catch(() => setProducts([]));
  }, []);
  useEffect(load, [load]);

  const openEdit = async (slug: string | null) => {
    setError(null);
    setUploadNote(null);
    setFiles({ previews: [] });
    if (slug) {
      const p = products?.find((x) => x.slug === slug);
      if (!p) return;
      setExisting(p);
      setEditing({
        slug: p.slug,
        title: p.title,
        subtitle: p.subtitle ?? '',
        description: p.description ?? '',
        age: p.age ?? '',
        year: p.year,
        theme: p.theme,
        color: p.color ?? 'purple',
        pages: String(p.pages ?? 20),
        price: (p.priceSen / 100).toFixed(2),
        featured: !!p.featured,
        published: !!p.published,
        demo: !!p.demo,
      });
    } else {
      setExisting(null);
      setEditing({ ...EMPTY });
    }
  };

  const save = async () => {
    if (!editing) return;
    setBusy(true);
    setError(null);
    setUploadNote(null);
    try {
      const payload: Record<string, unknown> = {
        title: editing.title.trim(),
        subtitle: editing.subtitle.trim(),
        description: editing.description.trim(),
        age: editing.age.trim(),
        year: editing.year,
        theme: editing.theme.trim() || 'Akademi Matematik',
        color: editing.color,
        pages: parseInt(editing.pages || '20', 10),
        priceSen: Math.round(parseFloat(editing.price || '0') * 100),
        featured: editing.featured,
        published: editing.published,
        demo: editing.demo,
      };
      let slug = editing.slug;
      if (slug) {
        await api.adminUpdateProduct(slug, payload);
      } else {
        const created = await api.adminCreateProduct(payload);
        slug = created.product.slug;
      }
      // upload pending files
      const uploads: string[] = [];
      if (files.cover) {
        await api.adminUpload(files.cover, 'cover', slug!);
        uploads.push('cover');
      }
      if (files.pdfColor) {
        await api.adminUpload(files.pdfColor, 'pdf-color', slug!);
        uploads.push('PDF Warna');
      }
      if (files.pdfInk) {
        await api.adminUpload(files.pdfInk, 'pdf-ink', slug!);
        uploads.push('PDF Jimat Dakwat');
      }
      for (const f of files.previews) {
        await api.adminUpload(f, 'preview', slug!);
      }
      if (uploads.length > 0 || files.previews.length > 0) {
        setUploadNote(`✓ Disimpan. Fail dimuat naik: ${[...uploads, `${files.previews.length} halaman pratonton`].filter((s) => !s.startsWith('0')).join(', ')}`);
      } else {
        setUploadNote('✓ Produk disimpan.');
      }
      setFiles({ previews: [] });
      load();
      setEditing(null);
    } catch (e: any) {
      setError(e.message ?? 'Gagal menyimpan');
    } finally {
      setBusy(false);
    }
  };

  const togglePublish = async (p: any) => {
    try {
      await api.adminUpdateProduct(p.slug, { published: !p.published });
      load();
    } catch (e: any) {
      setError(e.message);
    }
  };

  /* ----------------------------- EDITOR ----------------------------- */
  if (editing) {
    const pdfColorOk = existing?.hasColorPdf;
    const pdfInkOk = existing?.hasInkPdf;
    return (
      <div>
        <button onClick={() => setEditing(null)} className="inline-flex items-center gap-1.5 text-sm font-bold text-cream-100/60 hover:text-cream-100">
          <ArrowLeft className="h-4 w-4" /> Senarai produk
        </button>
        <AdminHead title={editing.slug ? 'Sunting Buku' : 'Tambah Buku Baharu'} sub={editing.slug ?? 'Produk baharu — slug dijana automatik'} />

        {error && <Card className="mb-4 border-rose-400/40 text-sm font-bold text-rose-300">{error}</Card>}
        {uploadNote && <Card className="mb-4 border-emerald-400/40 text-sm font-bold text-emerald-300">{uploadNote}</Card>}

        <div className="grid gap-5 lg:grid-cols-2">
          <Card>
            <div className="grid gap-3">
              <Field label="Tajuk *">
                <input value={editing.title} onChange={(e) => setEditing({ ...editing, title: e.target.value })} className={inputCls} />
              </Field>
              <Field label="Subtajuk">
                <input value={editing.subtitle} onChange={(e) => setEditing({ ...editing, subtitle: e.target.value })} className={inputCls} />
              </Field>
              <Field label="Penerangan (BM & EN bebas — merchant boleh tulis dwibahasa)">
                <textarea value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} className={`${inputCls} min-h-32`} />
              </Field>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Umur disyorkan">
                  <input value={editing.age} onChange={(e) => setEditing({ ...editing, age: e.target.value })} className={inputCls} />
                </Field>
                <Field label="Tahun persekolahan">
                  <select value={editing.year} onChange={(e) => setEditing({ ...editing, year: e.target.value })} className={inputCls}>
                    {YEARS.map((y) => <option key={y} value={y}>{y}</option>)}
                  </select>
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Tema / koleksi">
                  <input value={editing.theme} onChange={(e) => setEditing({ ...editing, theme: e.target.value })} className={inputCls} list="themes" />
                  <datalist id="themes">
                    {THEME_META.map((t) => <option key={t.key} value={t.key} />)}
                  </datalist>
                </Field>
                <Field label="Warna kad produk">
                  <select value={editing.color} onChange={(e) => setEditing({ ...editing, color: e.target.value })} className={inputCls}>
                    {COLORS.map((c) => <option key={c} value={c}>{c}</option>)}
                  </select>
                </Field>
              </div>
              <div className="grid grid-cols-2 gap-3">
                <Field label="Harga (RM) *">
                  <input value={editing.price} onChange={(e) => setEditing({ ...editing, price: e.target.value })} className={inputCls} inputMode="decimal" />
                </Field>
                <Field label="Jumlah muka surat">
                  <input value={editing.pages} onChange={(e) => setEditing({ ...editing, pages: e.target.value })} className={inputCls} inputMode="numeric" />
                </Field>
              </div>
              <div className="mt-1 flex flex-wrap gap-4 text-sm font-bold text-cream-100/80">
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={editing.featured} onChange={(e) => setEditing({ ...editing, featured: e.target.checked })} className="h-4 w-4 accent-mango-400" />
                  Featured di laman utama
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={editing.published} onChange={(e) => setEditing({ ...editing, published: e.target.checked })} className="h-4 w-4 accent-mango-400" />
                  Diterbitkan
                </label>
                <label className="flex items-center gap-2">
                  <input type="checkbox" checked={editing.demo} onChange={(e) => setEditing({ ...editing, demo: e.target.checked })} className="h-4 w-4 accent-mango-400" />
                  Produk demo
                </label>
              </div>
              {!pdfColorOk || !pdfInkOk ? (
                <p className="flex items-start gap-2 rounded-xl bg-mango-400/10 p-3 text-xs font-semibold text-mango-400">
                  <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
                  Kedua-dua edisi PDF diperlukan sebelum produk boleh diterbitkan sepenuhnya. Status semasa:{' '}
                  {pdfColorOk ? '✓ Warna' : '✗ Warna'} · {pdfInkOk ? '✓ Jimat Dakwat' : '✗ Jimat Dakwat'}
                </p>
              ) : null}
              <button onClick={save} disabled={busy || !editing.title.trim()} className={`${btnCls} mt-2`}>
                {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Save className="h-4 w-4" />}
                {busy ? 'Menyimpan…' : 'Simpan Produk'}
              </button>
            </div>
          </Card>

          <Card>
            <h2 className="font-display text-lg font-extrabold text-cream-100">Fail & Imej</h2>
            <p className="mt-1 text-xs font-semibold text-cream-100/50">
              Fail dimuat naik ke storan peribadi (R2). Gantikan dengan fail terbaru bila-bila masa — pesanan sedia ada kekal
              boleh akses fail yang mereka beli.
            </p>
            <div className="mt-4 grid gap-3">
              <label className="rounded-xl border border-dashed border-white/20 p-4 text-sm text-cream-100/70">
                <Upload className="mr-2 inline h-4 w-4" /> Cover buku (PNG/JPG)
                <input type="file" accept="image/*" className="mt-2 block w-full text-xs" onChange={(e) => setFiles({ ...files, cover: e.target.files?.[0] })} />
                {files.cover && <span className="text-xs font-bold text-emerald-300">✓ {files.cover.name}</span>}
              </label>
              <label className="rounded-xl border border-dashed border-white/20 p-4 text-sm text-cream-100/70">
                <Upload className="mr-2 inline h-4 w-4" /> Halaman pratonton (boleh pilih banyak)
                <input type="file" accept="image/*" multiple className="mt-2 block w-full text-xs" onChange={(e) => setFiles({ ...files, previews: Array.from(e.target.files ?? []) })} />
                {files.previews.length > 0 && <span className="text-xs font-bold text-emerald-300">✓ {files.previews.length} fail</span>}
              </label>
              <label className="rounded-xl border border-dashed border-white/20 p-4 text-sm text-cream-100/70">
                {pdfColorOk ? <FileCheck className="mr-2 inline h-4 w-4 text-emerald-300" /> : <FileX className="mr-2 inline h-4 w-4 text-rose-300" />}
                PDF Edisi Warna Penuh *
                <input type="file" accept="application/pdf" className="mt-2 block w-full text-xs" onChange={(e) => setFiles({ ...files, pdfColor: e.target.files?.[0] })} />
                {files.pdfColor && <span className="text-xs font-bold text-emerald-300">✓ {files.pdfColor.name}</span>}
              </label>
              <label className="rounded-xl border border-dashed border-white/20 p-4 text-sm text-cream-100/70">
                {pdfInkOk ? <FileCheck className="mr-2 inline h-4 w-4 text-emerald-300" /> : <FileX className="mr-2 inline h-4 w-4 text-rose-300" />}
                PDF Edisi Jimat Dakwat *
                <input type="file" accept="application/pdf" className="mt-2 block w-full text-xs" onChange={(e) => setFiles({ ...files, pdfInk: e.target.files?.[0] })} />
                {files.pdfInk && <span className="text-xs font-bold text-emerald-300">✓ {files.pdfInk.name}</span>}
              </label>
            </div>
          </Card>
        </div>
      </div>
    );
  }

  /* ----------------------------- LIST ----------------------------- */
  return (
    <div>
      <AdminHead
        title="Produk"
        sub="Urus buku, harga & fail digital."
        right={
          <button onClick={() => openEdit(null)} className={btnCls}>
            <Plus className="h-4 w-4" /> Tambah Buku
          </button>
        }
      />
      {products === null ? (
        <div className="flex justify-center py-24"><Loader2 className="h-9 w-9 animate-spin text-mango-400" /></div>
      ) : (
        <ul className="space-y-3">
          {products.map((p) => (
            <li key={p.slug} className="rounded-2xl border border-white/10 bg-white/5 p-4">
              <div className="flex flex-wrap items-center gap-3">
                <div className={`flex h-14 w-11 shrink-0 items-center justify-center rounded-lg text-xl ${p.color === 'purple' ? 'bg-plum-900' : 'bg-white/15'}`}>
                  {p.cover ? <img src={p.cover} alt="" className="h-full w-full rounded-lg object-cover" /> : '📘'}
                </div>
                <div className="min-w-40 flex-1">
                  <p className="font-display font-extrabold text-cream-100">{p.title}</p>
                  <p className="text-xs text-cream-100/55">
                    {p.year} · {p.theme} · {(p.priceSen / 100).toFixed(2)} RM · {p.pages} muka
                    {p.demo && <span className="ml-2 rounded-full bg-mango-400/20 px-2 py-0.5 text-[10px] font-bold text-mango-400">DEMO</span>}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <span className={`chip ${p.hasColorPdf && p.hasInkPdf ? 'bg-emerald-400/15 text-emerald-300' : 'bg-rose-400/15 text-rose-300'} border border-white/10 text-[10px]`}>
                    {p.hasColorPdf && p.hasInkPdf ? 'PDF ✓✓' : 'PDF belum lengkap'}
                  </span>
                  <button onClick={() => togglePublish(p)} className={btnGhost}>
                    {p.published ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                    {p.published ? 'Tanda Balik' : 'Terbitkan'}
                  </button>
                  <button onClick={() => openEdit(p.slug)} className={btnCls}>Edit</button>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
