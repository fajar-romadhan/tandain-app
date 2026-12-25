/**
 * WhatsApp Invite Template engine + Poka-Yoke (User Error Prevention) validator.
 * Dipakai serentak di Pengaturan Studio, Modal Project Baru, Dashboard, dan Detail Project
 * agar template buatan fotografer benar-benar dipakai dan aman dari salah ketik/hapus variabel.
 */

export const DEFAULT_WA_INVITE_TEMPLATE = `Haii kak {client_name}! 🎉
Foto-foto kamu udah siap buat dipilih nih~

Yuk langsung *Tandain* foto favoritnya di sini:
{gallery_link}

Tinggal buka linknya, geser & tap ❤️ di foto yang kamu suka, terus kirim pilihan ke kita. Gampang banget langsung dari HP tanpa perlu install app ✨

Kuota pilihan kamu: *{quota} foto* ya kak
Batas waktu pilih: {expires_date}

Kalau ada yang mau ditanyain, langsung chat sini aja! 😊`;

export interface WaTemplateVariable {
  token: string;
  label: string;
  example: string;
  required?: boolean;
}

export const WA_TEMPLATE_VARIABLES: WaTemplateVariable[] = [
  { token: '{client_name}', label: 'Nama Klien', example: 'Rani & Aditya' },
  { token: '{gallery_link}', label: 'Link Galeri', example: 'https://tandain-id.pages.dev/?p=contoh-galeri', required: true },
  { token: '{quota}', label: 'Kuota Foto', example: '50' },
  { token: '{expires_date}', label: 'Batas Waktu', example: '24 Januari 2027' },
  { token: '{studio_name}', label: 'Nama Studio', example: 'Tandain Studio' },
];

const KNOWN_TOKENS = new Set(WA_TEMPLATE_VARIABLES.map((v) => v.token));

export interface WaTemplateValidation {
  isEmpty: boolean;
  missingGalleryLink: boolean;
  hasUnclosedBrace: boolean;
  unknownTokens: string[];
  hasIssues: boolean;
}

export function validateWaTemplate(template: string): WaTemplateValidation {
  const trimmed = (template || '').trim();
  if (!trimmed) {
    return {
      isEmpty: true,
      missingGalleryLink: true,
      hasUnclosedBrace: false,
      unknownTokens: [],
      hasIssues: true,
    };
  }

  const missingGalleryLink = !trimmed.includes('{gallery_link}');

  // Cek kurung kurawal yang tidak seimbang / salah hapus separuh
  const openCount = (trimmed.match(/\{/g) || []).length;
  const closeCount = (trimmed.match(/\}/g) || []).length;
  const hasUnclosedBrace = openCount !== closeCount;

  // Cek variabel {...} yang typo / tidak dikenali
  const matches = trimmed.match(/\{[^}\n]+\}/g) || [];
  const unknownTokens = Array.from(new Set(matches.filter((m) => !KNOWN_TOKENS.has(m))));

  return {
    isEmpty: false,
    missingGalleryLink,
    hasUnclosedBrace,
    unknownTokens,
    hasIssues: missingGalleryLink || hasUnclosedBrace || unknownTokens.length > 0,
  };
}

/** Normalisasi input nomor WhatsApp user (0812-3456-7890 / +62 812... -> 6281234567890) */
export function normalizeWhatsappNumber(raw: string): string {
  const digits = (raw || '').replace(/[^0-9]/g, '');
  if (!digits) return '';
  if (digits.startsWith('0')) return `62${digits.slice(1)}`;
  if (digits.startsWith('8')) return `62${digits}`;
  return digits;
}

export function validateWhatsappNumber(raw: string): {
  normalized: string;
  valid: boolean;
  warning?: string;
} {
  const normalized = normalizeWhatsappNumber(raw);
  if (!normalized) {
    return { normalized: '', valid: false, warning: 'Nomor WhatsApp wajib diisi.' };
  }
  if (normalized.length < 10 || normalized.length > 15) {
    return {
      normalized,
      valid: false,
      warning: `Nomor WA terlihat belum lengkap (${normalized.length} digit, normalnya 11–14 digit).`,
    };
  }
  if (!normalized.startsWith('62')) {
    return {
      normalized,
      valid: true,
      warning: 'Nomor bukan kode Indonesia (62). Pastikan kode negara sudah benar.',
    };
  }
  return { normalized, valid: true };
}

export interface RenderWaInviteParams {
  template?: string;
  clientName: string;
  galleryLink: string;
  quota: number;
  expiresAt?: string;
  studioName?: string;
  pin?: string;
}

function formatIndonesianDate(iso?: string): string {
  if (!iso) return '30 hari ke depan';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '30 hari ke depan';
  return d.toLocaleDateString('id-ID', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

/**
 * Merender pesan WA undangan klien dengan jaring pengaman Poka-Yoke:
 * - Jika template kosong -> pakai default
 * - Jika user tidak sengaja menghapus {gallery_link} -> link otomatis disisipkan di akhir pesan
 * - Jika ada PIN baru -> otomatis disisipkan rapi tepat setelah link
 */
export function renderWaInviteMessage(params: RenderWaInviteParams): string {
  const baseTemplate =
    params.template && params.template.trim().length > 0
      ? params.template
      : DEFAULT_WA_INVITE_TEMPLATE;

  const expiresDate = formatIndonesianDate(params.expiresAt);
  const linkBlock = params.pin
    ? `${params.galleryLink}\nKode PIN galeri: *${params.pin}*`
    : params.galleryLink;

  const hasLinkToken = baseTemplate.includes('{gallery_link}');

  let rendered = baseTemplate
    .replace(/\{client_name\}/g, params.clientName || 'Kakak')
    .replace(/\{gallery_link\}/g, linkBlock)
    .replace(/\{quota\}/g, String(params.quota))
    .replace(/\{expires_date\}/g, expiresDate)
    .replace(/\{studio_name\}/g, params.studioName || 'Studio Foto');

  // Jaring pengaman Poka-Yoke: jangan pernah biarkan pesan undangan terkirim tanpa link galeri!
  if (!hasLinkToken && params.galleryLink) {
    rendered = `${rendered.trim()}\n\nLink Galeri:\n${linkBlock}`;
  }

  return rendered;
}
