export const YEARS = ['Prasekolah', 'Tahun 1', 'Tahun 2', 'Tahun 3', 'Tahun 4', 'Tahun 5', 'Tahun 6'] as const;

export const YEAR_CARDS = [
  { year: 'Prasekolah', emoji: '🧸', blurb: 'Asas nombor & bentuk', grad: 'from-blush-400 to-blush-500' },
  { year: 'Tahun 1', emoji: '🎈', blurb: 'Nombor 1–100', grad: 'from-flame-500 to-mango-500' },
  { year: 'Tahun 2', emoji: '🚀', blurb: 'Tambang & darab', grad: 'from-plum-800 to-plum-900' },
  { year: 'Tahun 3', emoji: '🐝', blurb: 'Pecahan & masa', grad: 'from-mango-400 to-mango-500' },
  { year: 'Tahun 4', emoji: '🌿', blurb: 'Perpuluhan & graf', grad: 'from-teal-500 to-teal-600' },
  { year: 'Tahun 5', emoji: '⛰️', blurb: 'Bahagi & volum', grad: 'from-sky-500 to-indigo-500' },
  { year: 'Tahun 6', emoji: '🎓', blurb: 'Persediaan UPSR', grad: 'from-plum-900 to-flame-600' },
] as const;

export const THEME_META = [
  {
    key: 'Kawaii Adventure',
    blurb: 'Buat kawan dengan Kiko si Kucing & pulun kira nombor dalam dunia pastel yang comel.',
    image: '/img/mascot-kawaii.jpg',
    bg: 'bg-[#ffe3ec]',
    color: 'pink',
    emoji: '🌸',
  },
  {
    key: 'Little Genius: Mission to Mars',
    blurb: 'Misi angkasa bersama Rex si Rubah Astronaut — darab, bahagi & logik angka.',
    image: '/img/mascot-mars.jpg',
    bg: 'bg-[#31276b]',
    color: 'purple',
    emoji: '🚀',
  },
  {
    key: 'Honeybee Explorer Academy',
    blurb: 'Belajar pecahan & geometri bersama Beep si Lebah dalam sarang madu yang ceria.',
    image: '/img/mascot-honeybee.jpg',
    bg: 'bg-[#fff1c2]',
    color: 'yellow',
    emoji: '🍯',
  },
  {
    key: 'Kembara Rimba',
    blurb: 'Terokai hutan tropika Malaysia sambil mengira, mengukur & menyelesaikan teka-teki.',
    image: '/img/mascot-falcon.jpg',
    bg: 'bg-[#e3f6ec]',
    color: 'green',
    emoji: '🌿',
  },
  {
    key: 'Ekspedisi Sungai',
    blurb: 'Pecahan, isipadu & ukuran di sepanjang sungai — lengkap dengan aktiviti hands-on.',
    image: '/img/mascot-falcon.jpg',
    bg: 'bg-[#e3f0ff]',
    color: 'blue',
    emoji: '🛶',
  },
  {
    key: 'Akademi Matematik',
    blurb: 'Modul teras mengikut skill KSSM Semakan — latihan berstruktur untuk semua tahun.',
    image: '/img/mascot-falcon.jpg',
    bg: 'bg-[#ffedd9]',
    color: 'orange',
    emoji: '🏅',
  },
] as const;

export const STEPS = [
  {
    n: 1,
    title: 'Pilih Buku',
    text: 'Layari katalog, buka pratonton halaman & tambah buku ke troli. Tiada perlu daftar akaun.',
    emoji: '🛒',
  },
  {
    n: 2,
    title: 'Isi Nama & WhatsApp',
    text: 'Semak ringkasan pesanan, isi nama penuh & nombor WhatsApp anda, kemudian hantar pesanan.',
    emoji: '📝',
  },
  {
    n: 3,
    title: 'Bayar dengan TnG eWallet',
    text: 'Imbas QR merchant, bayar jumlah tepat & hantar resit melalui WhatsApp. Tekan "Saya Sudah Membuat Bayaran".',
    emoji: '📲',
  },
  {
    n: 4,
    title: 'Muat Turun PDF',
    text: 'Selepas merchant sahkan bayaran, muat turun terus Edisi Warna Penuh & Edisi Jimat Dakwat.',
    emoji: '🎉',
  },
] as const;

export const FAQS = [
  {
    q: 'Bagaimana saya menerima buku selepas bayaran?',
    a: 'Semua buku adalah PDF digital. Selepas anda bayar dan merchant sahkan pembayaran anda (biasanya dalam 1–2 jam waktu bekerja), halaman status pesanan anda akan menunjukkan butang muat turun untuk kedua-dua edisi. Anda akan menerima pautan status pesanan yang selamat serta-merta selepas checkout — simpan pautan itu!',
  },
  {
    q: 'Apakah beza Edisi Warna Penuh dan Edisi Jimat Dakwat?',
    a: 'Kandungannya sama. Edisi Warna Penuh sesuai untuk paparan skrin atau cetakan berwarna. Edisi Jimat Dakwat direka khas untuk cetak rumah — garisan dan teks lebih tebal, kurang blok warna, jimat hingga 60% dakwat. Kedua-duanya disertakan dalam SATU harga.',
  },
  {
    q: 'Berapa lama pautan muat turun saya sah?',
    a: 'Lalai: 30 hari akses dan sehingga 10 muat turun bagi setiap fail. Jika anda terlepas tempoh, WhatsApp kami — merchant boleh lanjutkan akses anda selepas semakan.',
  },
  {
    q: 'Boleh cetak untuk murid kelas saya?',
    a: 'Ya — lisensi termasuk hak cetak untuk kegunaan isi rumah atau kelas anda sendiri. Namun fail tidak boleh dikongsi secara awam, dijual semula atau dimuat naik ke mana-mana platform.',
  },
  {
    q: 'Bayaran melalui kaedah lain?',
    a: 'Untuk permulaan kami guna Touch \u2019n Go eWallet sahaja supaya harga kekal rendah. Jika anda perlu aturan khas (contohnya pembelian pukal sekolah), WhatsApp kami dan kami akan uruskan secara manual.',
  },
  {
    q: 'Buku-buku ini sesuai untuk umur berapa?',
    a: 'Setiap produk menyatakan tahun persekolahan (Prasekolah hingga Tahun 6) dan julat umur. Modul kami selaras skill KSSM Semakan Matematik, jadi ia sesuai sebagai latihan rumah, kelas tambahan atau cuti sekolah.',
  },
  {
    q: 'Adakah produk di kedai ini betul-betul untuk dijual?',
    a: 'Kedai ini baru dilancarkan — koleksi awal adalah PRODUK DEMONSTRASI yang ditanda dengan jelas. Kupon boleh digunakan untuk ujian checkout dari hujung ke hujung, tetapi fail sebenar akan digantikan dengan buku yang diluluskan merchant sebelum jualan komersial bermula.',
  },
  {
    q: 'Saya sudah bayar tetapi status masih "Menunggu". Apa perlu buat?',
    a: 'Pastikan anda sudah (1) bayar jumlah TEPAT seperti dipaparkan, (2) hantar resit ke WhatsApp kami, dan (3) tekan butang "Saya Sudah Membuat Bayaran" di halaman status pesanan. Merchant akan menerima notifikasi Telegram serta-merta dan menyemak bayaran anda.',
  },
] as const;

export const EDITIONS = [
  {
    key: 'color',
    name: 'Edisi Warna Penuh',
    desc: 'Ilustrasi penuh warna — sesuai untuk paparan tablet, skrin atau pencetak warna.',
    emoji: '🌈',
    classes: 'border-flame-500 bg-[#ffedd9]',
    badge: 'bg-flame-500',
    points: ['Ilustrasi & watak penuh warna', 'Terbaik untuk tablet / skrin', 'Cetakan warna premium', 'Fail PDF berkualiti tinggi'],
  },
  {
    key: 'ink',
    name: 'Edisi Jimat Dakwat',
    desc: 'Versi garisan hitam-putih khas untuk cetak rumah — jimat dakwat hingga 60%.',
    emoji: '🖨️',
    classes: 'border-teal-500 bg-[#e3f6ec]',
    badge: 'bg-teal-500',
    points: ['Garis & teks tebal hitam-putih', 'Jimat dakwat hingga 60%', 'Sesuai pencetak rumah', 'Kandungan sama 100%'],
  },
] as const;
