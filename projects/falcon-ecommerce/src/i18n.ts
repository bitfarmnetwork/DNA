export type Locale = 'bm' | 'en';

export const THEME_LABELS: Record<string, { bm: string; en: string }> = {
  all: { bm: 'Semua Tema', en: 'All Themes' },
  stem: { bm: 'Sains & Logik STEM', en: 'STEM & Science Logic' },
  'school-readiness': { bm: 'Kesediaan Sekolah', en: 'School Readiness' },
  'financial-literacy': { bm: 'Literasi Wang', en: 'Money & Canteen Math' },
  'architecture-math': { bm: 'Geometri & Ruang', en: 'Geometry & Space' },
  'logic-puzzles': { bm: 'Pemanas Minda', en: 'Logic Warm-Ups' },
};

export const AGE_FILTERS: Array<{ id: string; min: number; max: number; bm: string; en: string }> = [
  { id: 'all', min: 0, max: 99, bm: 'Semua Umur', en: 'All Ages' },
  { id: '5-7', min: 5, max: 7, bm: '5–7 Tahun', en: 'Ages 5–7' },
  { id: '7-9', min: 7, max: 9, bm: '7–9 Tahun', en: 'Ages 7–9' },
  { id: '9-11', min: 9, max: 11, bm: '9–11 Tahun', en: 'Ages 9–11' },
  { id: '11-12', min: 11, max: 12, bm: '11–12 Tahun', en: 'Ages 11–12' },
];

export const ORDER_STATUS_LABELS: Record<string, { bm: string; en: string }> = {
  pending_payment: { bm: 'Menunggu Pembayaran', en: 'Awaiting Payment' },
  proof_submitted: { bm: 'Bukti Dihantar (Menunggu Semakan)', en: 'Proof Submitted (Under Review)' },
  needs_review: { bm: 'Dalam Semakan Penjual', en: 'Under Merchant Review' },
  paid: { bm: 'Telah Dibayar & Aktif', en: 'Paid & Download Ready' },
  cancelled: { bm: 'Dibatalkan', en: 'Cancelled' },
  expired: { bm: 'Tamat Tempoh Bayaran', en: 'Payment Window Expired' },
  paid_after_expiry: { bm: 'Bukti Lewat (Perlu Semakan)', en: 'Late Payment Proof (Needs Review)' },
  refunded: { bm: 'Bayaran Dikembalikan', en: 'Refunded' },
};

export const COPY = {
  bm: {
    pilotBanner:
      'MOD PERINTIS FALCONX: Produk bertanda [DEMO] ialah fail ujian sistem sementara menunggu buku komersial akhir pemilik.',
    brandSub: 'Buku Aktiviti PDF Cetak & Teroka · Malaysia',
    navCatalog: 'Koleksi Buku',
    navHowItWorks: 'Cara Beli',
    navPrintGuide: 'Panduan Cetakan',
    navFaq: 'Soalan Lazim',
    navPolicies: 'Polisi & Privasi',
    navAdmin: 'Admin Penjual',
    cartButton: 'Troli',
    stampDualEdition: '1 Belian = 2 Edisi Lengkap: Warna Penuh + Jimat Dakwat',
    heroTitle: 'Buku aktiviti cetak sendiri untuk diteroka bersama anak di meja rumah.',
    heroLead:
      'Setiap pembelian membuka dua fail PDF lengkap serentak — Edisi Warna Penuh untuk visual ceria dan Edisi Jimat Dakwat untuk cetakan harian yang mesra pencetak rumah.',
    heroExploreCta: 'Lihat Katalog Buku',
    heroPreviewCta: 'Bandingkan 2 Edisi',
    pillar1Title: 'Dua Edisi Setara',
    pillar1Desc: 'Aktiviti, skema jawapan dan panduan ibu bapa lengkap dalam kedua-dua fail.',
    pillar2Title: 'Aktiviti Tangan & Kertas',
    pillar2Desc: 'Direka untuk menulis, menggunting, menyusun dan berbincang bersama ibu bapa.',
    pillar3Title: 'Bayaran TNG & Sokongan WhatsApp',
    pillar3Desc: 'Pengesahan telus oleh penjual Malaysia dengan akses muat turun peribadi.',
    stageHeading: 'Pratonton Lembaran Contoh bersama Kapten Falko',
    tabFullColor: 'Edisi Warna Penuh',
    tabLowInk: 'Edisi Jimat Dakwat',
    stageCaptionColor:
      'Ilustrasi berwarna penuh untuk sesi bacaan bersama atau cetakan warna terpilih.',
    stageCaptionLowInk:
      'Garis hitam-putih bersih tanpa latar gelap supaya dakwat pencetak rumah kekal jimat.',
    catalogHeading: 'Katalog Buku Aktiviti',
    catalogSub: 'Hanya tajuk yang telah diterbitkan dipaparkan untuk pembelian.',
    sortFeatured: 'Susunan Pilihan',
    sortPriceAsc: 'Harga: Rendah ke Tinggi',
    sortTitleAsc: 'Tajuk: A–Z',
    addToCart: 'Tambah ke Troli',
    inCart: 'Dalam Troli',
    viewDetails: 'Lihat Butiran & Contoh',
    emptyCatalogTitle: 'Tiada buku sepadan dengan tapisan semasa.',
    emptyCatalogAction: 'Tetapkan Semula Tapisan',
    stepsHeading: 'Empat Langkah Mudah Pembelian',
    step1Title: 'Pilih Buku Aktiviti',
    step1Desc: 'Pilih satu atau beberapa tajuk mengikut umur dan minat anak anda.',
    step2Title: 'Buat Pesanan',
    step2Desc: 'Isi nama dan nombor WhatsApp Malaysia. Simpan pautan status pesanan peribadi anda.',
    step3Title: 'Bayar TNG & Hantar Bukti',
    step3Desc: 'Imbas QR Touch ’n Go Merchant dan hantar resit melalui WhatsApp.',
    step4Title: 'Muat Turun Kedua-dua Edisi',
    step4Desc: 'Sebaik bayaran disahkan penjual, muat turun Edisi Warna Penuh & Jimat Dakwat.',
    printTitle: 'Panduan Cetakan Rumah',
    printItems: [
      'Saiz kertas standard A4 (80gsm disyorkan untuk penulisan pensel dan pensel warna).',
      'Pilih tetapan skala "Fit to Printable Area" atau "100% Actual Size" pada pencetak anda.',
      'Gunakan Edisi Jimat Dakwat untuk cetakan harian hitam-putih, dan cetak halaman terpilih daripada Edisi Warna Penuh apabila diperlukan.',
      'Fail PDF yang dibeli adalah untuk kegunaan keluarga pembeli sendiri sahaja.',
    ],
    parentTitle: 'Panduan Ibu Bapa & Penjaga',
    parentItems: [
      'Setiap buku menyertakan cadangan soalan perbualan ibu bapa dan skema jawapan lengkap.',
      'Tiada tuntutan pencapaian akademik automatik dibuat — pengalaman belajar bergantung pada bimbingan dan keseronokan anak meneroka.',
      'Simpan fail PDF ke dalam folder peranti atau storan awan peribadi anda selepas memuat turun.',
    ],
    faqTitle: 'Soalan Lazim (FAQ)',
    faqs: [
      {
        q: 'Adakah buku fizikal akan dipos ke rumah?',
        a: 'Tidak. Semua produk FalconX Kids ialah buku aktiviti digital berformat PDF untuk dicetak sendiri di rumah. Setiap pembelian memberi anda dua fail PDF lengkap: Edisi Warna Penuh dan Edisi Jimat Dakwat.',
      },
      {
        q: 'Bagaimanakah bayaran Touch ’n Go disahkan?',
        a: 'Bayaran dibuat terus ke akaun TNG Merchant rasmi kami. Selepas membuat bayaran, klik butang "Hantar Bukti Pembayaran melalui WhatsApp", lampirkan tangkap layar resit secara manual, dan tekan "Saya Dah Hantar Bukti". Penjual menyemak transaksi sebenar TNG sebelum mengaktifkan muat turun.',
      },
      {
        q: 'Berapa lama pautan muat turun saya aktif?',
        a: 'Secara lalai, pautan status pesanan peribadi anda aktif selama 30 hari selepas pengesahan bayaran dengan had 10 sesi muat turun bagi setiap edisi. Jika anda kehilangan pautan, hubungi sokongan WhatsApp untuk bantuan pemulihan.',
      },
      {
        q: 'Bagaimana jika pautan TNG tidak membuka aplikasi di telefon saya?',
        a: 'Sesetengah pelayar mudah alih (terutamanya di dalam pelayar aplikasi sosial pada iOS atau Android) tidak membuka aplikasi TNG secara automatik. Gunakan butang "Simpan Gambar QR", buka aplikasi Touch ’n Go eWallet, tekan "Scan", dan pilih "Scan from Gallery".',
      },
    ],
    policiesTitle: 'Notis Privasi (PDPA) & Polisi Produk Digital',
    privacyNotice:
      'Notis Privasi (Selaras PDPA Malaysia — Draf Kelulusan Pemilik): Kami hanya mengumpul nama, nombor telefon WhatsApp, alamat e-mel pilihan, dan rekod transaksi/muat turun semata-mata untuk pemprosesan pesanan, penghantaran fail PDF, sokongan pelanggan dan rekod perakaunan perniagaan. Tiada penjejak pengiklanan pihak ketiga diaktifkan semasa fasa perintis.',
    refundPolicy:
      'Polisi Bayaran Balik & Produk Digital (Draf Kelulusan Pemilik): Oleh sebab produk ialah fail PDF digital, bayaran balik penuh hanya dipertimbangkan bagi bayaran pendua tidak sengaja atau masalah teknikal fail yang tidak dapat diselesaikan oleh penjual. Sekiranya bayaran balik penuh diproses, akses muat turun pesanan akan dibatalkan.',
  },
  en: {
    pilotBanner:
      'FALCONX PILOT MODE: Items badged [DEMO] use system test placeholder PDFs while awaiting the owner’s final commercial books.',
    brandSub: 'Printable Children’s PDF Activity Books · Malaysia',
    navCatalog: 'Books',
    navHowItWorks: 'How to Buy',
    navPrintGuide: 'Printing Guide',
    navFaq: 'FAQ',
    navPolicies: 'Privacy & Policy',
    navAdmin: 'Merchant Admin',
    cartButton: 'Cart',
    stampDualEdition: '1 Purchase = 2 Complete Editions: Full Color + Low Ink',
    heroTitle: 'Hands-on printable activity books to explore together at the kitchen table.',
    heroLead:
      'Every purchase unlocks two complete PDF editions at once — the Full Color Edition for vibrant visual sessions and the Low Ink Edition for economical everyday home printing.',
    heroExploreCta: 'Browse Activity Books',
    heroPreviewCta: 'Compare Both Editions',
    pillar1Title: 'Two Equivalent Editions',
    pillar1Desc: 'Identical activities, answer keys and parent guidance in both PDFs.',
    pillar2Title: 'Paper & Hands-On Activities',
    pillar2Desc: 'Designed for penciling, cutting, arranging and talking through ideas together.',
    pillar3Title: 'TNG Payment & WhatsApp Support',
    pillar3Desc: 'Verified directly by the Malaysian merchant with private download delivery.',
    stageHeading: 'Sample Worksheet Preview with Captain Falko',
    tabFullColor: 'Full Color Edition',
    tabLowInk: 'Low Ink Edition',
    stageCaptionColor:
      'Rich illustrated pages ideal for shared reading or selective color printing.',
    stageCaptionLowInk:
      'Clean black-and-white line art with white backgrounds to conserve home printer ink.',
    catalogHeading: 'Activity Book Catalog',
    catalogSub: 'Only published titles are visible and available for purchase.',
    sortFeatured: 'Featured Order',
    sortPriceAsc: 'Price: Low to High',
    sortTitleAsc: 'Title: A–Z',
    addToCart: 'Add to Cart',
    inCart: 'In Cart',
    viewDetails: 'View Details & Samples',
    emptyCatalogTitle: 'No books match your current filters.',
    emptyCatalogAction: 'Reset Filters',
    stepsHeading: 'How Ordering Works in Four Steps',
    step1Title: 'Pick Your Books',
    step1Desc: 'Select individual titles suited to your child’s age range and interests.',
    step2Title: 'Create Your Order',
    step2Desc: 'Enter your name and Malaysian WhatsApp number, and save your private status link.',
    step3Title: 'Pay via TNG & Share Proof',
    step3Desc: 'Scan the TNG Merchant QR and send your receipt screenshot via WhatsApp.',
    step4Title: 'Download Both Editions',
    step4Desc: 'Once the merchant verifies your TNG payment, download Full Color & Low Ink PDFs.',
    printTitle: 'Home Printing Guidance',
    printItems: [
      'Standard A4 paper (80gsm works well for pencils, crayons and scissor activities).',
      'Choose "Fit to Printable Area" or "100% Actual Size" in your printer dialog.',
      'Print the Low Ink Edition for everyday black-and-white worksheets, and print selected Full Color pages whenever desired.',
      'Purchased PDF files are licensed for your immediate household use only.',
    ],
    parentTitle: 'Parent & Caregiver Guidance',
    parentItems: [
      'Every workbook includes complete answer keys and open-ended parent prompts.',
      'No unsupported claims of guaranteed academic or screen-time outcomes are made — activities are tools for shared exploration.',
      'Save downloaded PDFs into your device’s Files/Downloads folder so they remain handy offline.',
    ],
    faqTitle: 'Frequently Asked Questions',
    faqs: [
      {
        q: 'Are physical printed books shipped?',
        a: 'No. FalconX Kids titles are digital PDF activity books for home printing. Every single purchase includes both the Full Color Edition PDF and the Low Ink Edition PDF.',
      },
      {
        q: 'How does Touch ’n Go payment verification work?',
        a: 'Payments are made manually to our official TNG Merchant QR or link. After paying, tap "Hantar Bukti Pembayaran melalui WhatsApp", attach your receipt screenshot manually, and tap "Saya Dah Hantar Bukti". The merchant verifies the actual received TNG transaction before unlocking downloads.',
      },
      {
        q: 'How long does download access remain active?',
        a: 'By default, your private order status link stays active for 30 days after payment verification with up to 10 download sessions per edition. Contact WhatsApp support if you lose your link.',
      },
      {
        q: 'What if the TNG link does not open the app automatically?',
        a: 'In-app mobile browsers on Android and iOS sometimes block deep links. Tap "Save QR Image", open your Touch ’n Go eWallet app manually, tap "Scan", and choose "Scan from Gallery".',
      },
    ],
    policiesTitle: 'PDPA Privacy Notice & Digital Product Policy',
    privacyNotice:
      'Privacy Notice (Malaysia PDPA-Aware — Draft for Owner Approval): We collect only your name, Malaysian WhatsApp phone number, optional fallback email, and order/download records strictly for order fulfilment, customer support and accounting. No third-party ad trackers are enabled during the pilot.',
    refundPolicy:
      'Refund & Digital Product Policy (Draft for Owner Approval): Because deliverables are downloadable PDFs, full refunds apply to verified duplicate payments or unresolved file defects. Recording a full refund revokes order download access.',
  },
} as const;
