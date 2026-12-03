import React, { useState } from 'react';

/**
 * Original custom vector mascot: Kapten Falko (Malaysian Explorer Kite).
 * Zero third-party characters or watermarked assets.
 */
export function CaptainFalkoBadge({ size = 40 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      aria-hidden="true"
      style={{ flexShrink: 0 }}
    >
      <rect width="64" height="64" rx="14" fill="#0f5c43" />
      <circle cx="32" cy="32" r="22" fill="#f2f6f3" stroke="#b44318" strokeWidth="2.5" />
      {/* Explorer Falcon Head & Goggles */}
      <path d="M18 35c2-11 9-17 14-17s12 6 14 17c-4 5-9 8-14 8s-10-3-14-8z" fill="#b44318" />
      <circle cx="26" cy="29" r="5.5" fill="#ffffff" stroke="#132620" strokeWidth="2" />
      <circle cx="38" cy="29" r="5.5" fill="#ffffff" stroke="#132620" strokeWidth="2" />
      <circle cx="26.5" cy="29" r="2.2" fill="#132620" />
      <circle cx="37.5" cy="29" r="2.2" fill="#132620" />
      <path d="M29 35l3 5 3-5h-6z" fill="#f59e0b" stroke="#132620" strokeWidth="1.5" />
      <path d="M22 20l10-5 10 5" stroke="#0f5c43" strokeWidth="2.5" strokeLinecap="round" />
    </svg>
  );
}

export function BookCoverArtwork({
  coverKey,
  title,
  theme,
  ageMin,
  ageMax,
}: {
  coverKey: string;
  title: string;
  theme: string;
  ageMin: number;
  ageMax: number;
}) {
  const [imgBroken, setImgBroken] = useState(false);

  if (coverKey && !coverKey.startsWith('builtin:') && !imgBroken) {
    const src = coverKey.startsWith('http') || coverKey.startsWith('/')
      ? coverKey
      : `/r2-public/${coverKey}`;
    return (
      <img
        src={src}
        alt={title}
        loading="lazy"
        onError={() => setImgBroken(true)}
        style={{
          width: '100%',
          aspectRatio: '4 / 3',
          objectFit: 'cover',
          borderRadius: '8px',
          border: '1px solid #8fa899',
        }}
      />
    );
  }

  // Tactile custom vector workbook jacket tailored per book theme
  const palette =
    theme === 'financial-literacy'
      ? { bg: '#fef3c7', spine: '#92400e', accent: '#0f5c43' }
      : theme === 'school-readiness'
        ? { bg: '#e0f2fe', spine: '#075985', accent: '#b44318' }
        : { bg: '#fff8eb', spine: '#0f5c43', accent: '#b44318' };

  return (
    <svg
      viewBox="0 0 360 250"
      role="img"
      aria-label={title}
      style={{ width: '100%', height: 'auto', borderRadius: '8px' }}
    >
      <rect x="2" y="2" width="356" height="246" rx="10" fill={palette.bg} stroke="#132620" strokeWidth="2" />
      {/* Tactile bound workbook spine */}
      <rect x="2" y="2" width="26" height="246" rx="8" fill={palette.spine} />
      <circle cx="15" cy="48" r="4" fill="#ffffff" />
      <circle cx="15" cy="125" r="4" fill="#ffffff" />
      <circle cx="15" cy="202" r="4" fill="#ffffff" />

      {/* Top age & dual-edition stamp */}
      <rect x="44" y="20" width="110" height="24" rx="5" fill="#ffffff" stroke="#132620" strokeWidth="1.5" />
      <text x="99" y="36" textAnchor="middle" fontFamily="Figtree, sans-serif" fontSize="11" fontWeight="700" fill="#132620">
        UMUR {ageMin}–{ageMax} THN
      </text>

      <rect x="228" y="20" width="112" height="24" rx="5" fill={palette.accent} />
      <text x="284" y="36" textAnchor="middle" fontFamily="Figtree, sans-serif" fontSize="10.5" fontWeight="700" fill="#ffffff">
        2 EDISI PDF
      </text>

      {/* Explorer Rover / Planet Illustration */}
      <circle cx="278" cy="138" r="46" fill="#fed7aa" stroke="#132620" strokeWidth="2" />
      <path d="M238 145c22-12 56-12 80 0" stroke="#b44318" strokeWidth="2.5" fill="none" />
      <rect x="252" y="132" width="44" height="24" rx="6" fill="#0f5c43" stroke="#132620" strokeWidth="2" />
      <circle cx="262" cy="160" r="7" fill="#132620" />
      <circle cx="286" cy="160" r="7" fill="#132620" />
      <line x1="274" y1="132" x2="274" y2="116" stroke="#132620" strokeWidth="2" />
      <circle cx="274" cy="113" r="4" fill="#b44318" />

      {/* Worksheet Grid Lines */}
      <rect x="44" y="64" width="166" height="122" rx="6" fill="#ffffff" stroke="#8fa899" strokeWidth="1.5" />
      <text x="56" y="88" fontFamily="Bricolage Grotesque, sans-serif" fontSize="15" fontWeight="800" fill="#132620">
        KAPTEN FALKO
      </text>
      <text x="56" y="108" fontFamily="Figtree, sans-serif" fontSize="12" fontWeight="600" fill="#415850">
        Kembara Sains &amp; Logik
      </text>
      <line x1="56" y1="124" x2="194" y2="124" stroke="#c8d8ce" strokeWidth="2" />
      <line x1="56" y1="142" x2="180" y2="142" stroke="#c8d8ce" strokeWidth="2" />
      <line x1="56" y1="160" x2="164" y2="160" stroke="#c8d8ce" strokeWidth="2" />

      <text x="44" y="218" fontFamily="IBM Plex Mono, monospace" fontSize="11" fontWeight="600" fill="#132620">
        WARNA PENUH + JIMAT DAKWAT
      </text>
    </svg>
  );
}

/**
 * Interactive Sample Worksheet Preview comparing Full Color vs Low Ink Home-Printing Editions.
 * Public sample artwork only — completely separate from private R2 PDF deliverables.
 */
export function SampleEditionWorksheetPreview({
  edition,
  locale,
}: {
  edition: 'full_color' | 'low_ink';
  locale: 'bm' | 'en';
}) {
  const isColor = edition === 'full_color';
  return (
    <svg
      viewBox="0 0 420 270"
      role="img"
      aria-label={
        isColor
          ? 'Contoh halaman Edisi Warna Penuh'
          : 'Contoh halaman Edisi Jimat Dakwat hitam putih'
      }
      style={{
        width: '100%',
        height: 'auto',
        display: 'block',
      }}
    >
      {/* Page Background */}
      <rect
        x="2"
        y="2"
        width="416"
        height="266"
        rx="10"
        fill={isColor ? '#fffbeb' : '#ffffff'}
        stroke="#8fa899"
        strokeWidth="2"
      />
      {/* Header Banner */}
      <rect
        x="18"
        y="16"
        width="384"
        height="40"
        rx="6"
        fill={isColor ? '#0f5c43' : '#ffffff'}
        stroke="#132620"
        strokeWidth="1.8"
      />
      <text
        x="32"
        y="41"
        fontFamily="Bricolage Grotesque, sans-serif"
        fontSize="14"
        fontWeight="700"
        fill={isColor ? '#ffffff' : '#132620'}
      >
        {locale === 'bm'
          ? 'Misi 03: Laluan Bekalan Rover Marikh (Contoh Pratonton)'
          : 'Activity 03: Mars Rover Supply Route (Sample Preview)'}
      </text>

      {/* Puzzle Grid */}
      <g transform="translate(22, 72)">
        {[0, 1, 2, 3].map((col) =>
          [0, 1, 2].map((row) => {
            const activeCell = (col === 0 && row === 0) || (col === 1 && row === 1) || (col === 3 && row === 2);
            return (
              <rect
                key={`${col}-${row}`}
                x={col * 54}
                y={row * 52}
                width="46"
                height="44"
                rx="6"
                fill={
                  isColor
                    ? activeCell
                      ? '#fed7aa'
                      : '#ffffff'
                    : '#ffffff'
                }
                stroke="#132620"
                strokeWidth={activeCell ? '2.2' : '1.3'}
                strokeDasharray={!isColor && activeCell ? '4 2' : undefined}
              />
            );
          })
        )}
        <text x="23" y="28" textAnchor="middle" fontFamily="IBM Plex Mono, monospace" fontSize="13" fontWeight="700" fill="#132620">
          MULA
        </text>
        <text x="77" y="80" textAnchor="middle" fontFamily="IBM Plex Mono, monospace" fontSize="13" fontWeight="700" fill="#132620">
          +3L
        </text>
        <text x="185" y="132" textAnchor="middle" fontFamily="IBM Plex Mono, monospace" fontSize="12" fontWeight="700" fill="#132620">
          KEM
        </text>
      </g>

      {/* Right Side Activity Prompt Box */}
      <rect
        x="248"
        y="72"
        width="154"
        height="148"
        rx="8"
        fill={isColor ? '#e4eee8' : '#ffffff'}
        stroke="#132620"
        strokeWidth="1.6"
      />
      <text x="260" y="96" fontFamily="Figtree, sans-serif" fontSize="12" fontWeight="700" fill="#132620">
        {locale === 'bm' ? 'Kira Jumlah Tangki O2:' : 'Count Total O2 Tanks:'}
      </text>
      <text x="260" y="118" fontFamily="Figtree, sans-serif" fontSize="11" fill="#415850">
        1. Laluan A = 4 + 3 = ____
      </text>
      <text x="260" y="140" fontFamily="Figtree, sans-serif" fontSize="11" fill="#415850">
        2. Laluan B = 2 + 6 = ____
      </text>
      <rect
        x="260"
        y="162"
        width="130"
        height="42"
        rx="5"
        fill={isColor ? '#fef3c7' : '#ffffff'}
        stroke="#132620"
        strokeWidth="1.3"
      />
      <text x="270" y="180" fontFamily="Figtree, sans-serif" fontSize="10.5" fontWeight="700" fill="#132620">
        {isColor
          ? locale === 'bm'
            ? 'MOD WARNA PENUH'
            : 'FULL COLOR EDITION'
          : locale === 'bm'
            ? 'MOD JIMAT DAKWAT (B&W)'
            : 'LOW INK EDITION (B&W)'}
      </text>
      <text x="270" y="196" fontFamily="Figtree, sans-serif" fontSize="10" fill="#415850">
        {isColor ? 'Visual berwarna penuh' : 'Latar putih 100% mesra dakwat'}
      </text>

      <text x="22" y="250" fontFamily="IBM Plex Mono, monospace" fontSize="10.5" fill="#415850">
        {locale === 'bm'
          ? 'CONTOH PRATONTON AWAM — FAIL PDF PENUH DIHANTAR SECARA PERIBADI SELEPAS BAYARAN'
          : 'PUBLIC SAMPLE PREVIEW — FULL PDF DELIVERED PRIVATELY AFTER VERIFIED PAYMENT'}
      </text>
    </svg>
  );
}
