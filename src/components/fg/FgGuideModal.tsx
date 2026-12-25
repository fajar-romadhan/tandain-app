import React, { useState, useEffect } from 'react';
import {
  X,
  BookOpen,
  Play,
  Pause,
  RotateCcw,
  CheckCircle2,
  ChevronRight,
  ChevronLeft,
  Sparkles,
  Plus,
  HardDrive,
  FolderOutput,
  MousePointer2,
  Heart,
  Lock,
  Unlock,
  Pencil,
  MessageCircle,
  Clock,
} from 'lucide-react';

interface FgGuideModalProps {
  isOpen: boolean;
  onClose: () => void;
  onOpenNewProject?: () => void;
  onOpenRawTool?: () => void;
}

interface LessonStep {
  label: string;
  caption: string;
  cursorX: number; // % of stage width
  cursorY: number; // % of stage height
  click?: boolean;
}

interface CourseLesson {
  id: string;
  number: string;
  title: string;
  shortTitle: string;
  duration: string;
  category: string;
  summary: string;
  takeaways: string[];
  steps: LessonStep[];
  ctaLabel?: string;
  ctaType?: 'new_project' | 'raw_tool';
}

const COURSE_LESSONS: CourseLesson[] = [
  {
    id: 'create',
    number: '01',
    title: 'Buat Project & Hubungkan Google Drive',
    shortTitle: 'Buat Project',
    duration: '0:24',
    category: 'Dasar · Mulai Cepat',
    summary:
      'Siapkan folder JPG preview di Google Drive (akses "Siapa saja yang memiliki link"), lalu tempel linknya di Tandain — daftar foto terbaca otomatis tanpa upload ulang.',
    takeaways: [
      'Export foto JPG preview ukuran 1–2 MB agar cepat dibuka klien di HP.',
      'Tempel link folder Google Drive publik → Tandain otomatis membaca foto & subfolder.',
      'Atur kuota pilihan, masa aktif (1–40 hari), dan PIN 6 digit (opsional).',
    ],
    steps: [
      { label: 'Klik + Project Baru', caption: 'Mulai dari Dashboard, klik tombol "+ Project Baru".', cursorX: 82, cursorY: 18, click: true },
      { label: 'Tempel Link Drive', caption: 'Tempel link folder Google Drive publik (JPG).', cursorX: 48, cursorY: 41, click: true },
      { label: 'Auto-Deteksi 248 Foto', caption: 'Sistem langsung membaca 248 foto & subfolder tanpa upload ulang.', cursorX: 42, cursorY: 58 },
      { label: 'Atur Kuota & Simpan', caption: 'Isi kuota 50 foto lalu klik "Buat Project" — link klien langsung siap!', cursorX: 72, cursorY: 82, click: true },
    ],
    ctaLabel: 'Coba Buat Project Baru',
    ctaType: 'new_project',
  },
  {
    id: 'crud',
    number: '02',
    title: 'Edit, Perpanjang & Kelola Project (CRUD)',
    shortTitle: 'Kelola & Edit',
    duration: '0:20',
    category: 'Manajemen Studio',
    summary:
      'Ubah nama klien, tambah kuota foto, perpanjang masa aktif galeri, ganti/hapus PIN, sinkronkan ulang foto baru di Drive, atau hapus proyek lama kapan saja.',
    takeaways: [
      'Klik ikon Edit (pensil) langsung di kartu proyek Dashboard atau halaman Detail.',
      'Gunakan "Scan Ulang" jika Anda baru menambahkan foto susulan ke folder Drive.',
      'Ganti atau hapus PIN kapan saja tanpa mengubah link galeri klien.',
    ],
    steps: [
      { label: 'Pilih Tombol Edit', caption: 'Klik ikon pensil (Edit) pada kartu proyek di Dashboard.', cursorX: 79, cursorY: 36, click: true },
      { label: 'Ubah Kuota & PIN', caption: 'Sesuaikan kuota (mis. 50 → 70 foto) atau ganti PIN baru 6 digit.', cursorX: 46, cursorY: 52, click: true },
      { label: 'Scan Ulang Drive', caption: 'Opsional: klik "Scan Ulang" bila ada foto baru ditambahkan ke Drive.', cursorX: 74, cursorY: 66, click: true },
      { label: 'Simpan Perubahan', caption: 'Klik "Simpan Perubahan" — data langsung tersinkron ke cloud.', cursorX: 75, cursorY: 84, click: true },
    ],
  },
  {
    id: 'client-mobile',
    number: '03',
    title: 'Bagikan WA & Pengalaman Pilih di HP Klien',
    shortTitle: 'Pilih di HP',
    duration: '0:24',
    category: 'Pengalaman Klien',
    summary:
      'Kirim link galeri via tombol WhatsApp santai. Klien tinggal buka di browser HP (tanpa instal aplikasi), geser foto, tap ❤️ sampai kuota pas, lalu kirim balik ke WA Anda.',
    takeaways: [
      'Tombol "Buka WA" otomatis mengisi pesan santai + link galeri + info kuota.',
      'Klien bisa pilih lewat tampilan Grid maupun Mode Swipe layar penuh di HP.',
      'Kuota dijaga otomatis sehingga klien tidak bisa mengirim pilihan melebihi jatah.',
    ],
    steps: [
      { label: 'Kirim Link ke WA', caption: 'Klik tombol WhatsApp — pesan santai & link klien langsung terisi.', cursorX: 28, cursorY: 30, click: true },
      { label: 'Klien Tap ❤️ di HP', caption: 'Klien membuka link di iPhone/Android dan menandai foto favoritnya.', cursorX: 66, cursorY: 46, click: true },
      { label: 'Kuota Terpantau Live', caption: 'Bilah bawah menampilkan progres kuota (mis. 3/50 dipilih).', cursorX: 74, cursorY: 64, click: true },
      { label: 'Kirim & Kunci Pilihan', caption: 'Klien klik "Kirim Pilihan" → notifikasi masuk ke WhatsApp & Dashboard.', cursorX: 70, cursorY: 83, click: true },
    ],
  },
  {
    id: 'revision',
    number: '04',
    title: 'Kontrol Revisi & Watermark Realtime',
    shortTitle: 'Revisi & Watermark',
    duration: '0:20',
    category: 'Kontrol Fotografer',
    summary:
      'Pilihan klien otomatis terkunci setelah dikirim agar aman saat Anda mengedit. Jika klien minta tukar foto, cukup klik "Buka Kunci" atau nyalakan/matikan Watermark secara realtime.',
    takeaways: [
      'Status berubah otomatis: Belum dibuka → Lagi milih → Udah kirim → Selesai.',
      'Klik "Buka Kunci (Beri Revisi)" bila klien ingin mengganti pilihan foto.',
      'Toggle Watermark ON/OFF langsung berlaku pada tampilan preview klien.',
    ],
    steps: [
      { label: 'Status Udah Kirim', caption: 'Proyek terkunci otomatis saat klien selesai mengirim pilihannya.', cursorX: 30, cursorY: 28 },
      { label: 'Toggle Watermark', caption: 'Klik kapsul Watermark ON/OFF untuk mengatur tanda bukti preview.', cursorX: 52, cursorY: 38, click: true },
      { label: 'Klik Buka Kunci', caption: 'Klien minta tukar 2 foto? Klik "Buka Kunci (Beri Revisi)".', cursorX: 74, cursorY: 58, click: true },
      { label: 'Galeri Terbuka Kembali', caption: 'Status kembali ke "Lagi milih" tanpa perlu membuat link baru.', cursorX: 40, cursorY: 76 },
    ],
  },
  {
    id: 'raw-project',
    number: '05',
    title: 'Salin 60–500+ RAW Otomatis dari Proyek',
    shortTitle: 'Salin RAW Proyek',
    duration: '0:24',
    category: 'Workflow Editor',
    summary:
      'Tidak perlu mencari nomor foto satu per satu di harddisk! Tandain mencocokkan nama file pilihan klien dengan folder RAW kamera dan menyalinnya langsung secara lokal (hemat RAM).',
    takeaways: [
      'Di Chrome/Edge laptop: pilih "Salin Langsung ke Folder (Hemat RAM)" untuk 60–500+ RAW.',
      'File asli tidak pernah dipindah/dihapus dan tidak pernah diunggah ke internet.',
      'Nama file kembar lintas subfolder otomatis diberi prefix folder agar tidak tertimpa.',
    ],
    steps: [
      { label: 'Klik Ambil RAW', caption: 'Di Detail Proyek, klik tombol "Ambil RAW dari Laptop".', cursorX: 28, cursorY: 26, click: true },
      { label: 'Pilih Folder SD/HDD', caption: 'Arahkan ke folder master RAW kamera (.CR3, .ARW, .NEF, .DNG).', cursorX: 50, cursorY: 48, click: true },
      { label: 'Klik Salin Langsung', caption: 'Klik "Salin Langsung ke Folder (Hemat RAM)" agar kuat untuk 100+ RAW.', cursorX: 52, cursorY: 70, click: true },
      { label: 'Folder RAW Siap Edit', caption: 'Folder baru TANDAIN_Klien tercipta di harddisk Anda — siap masuk editor!', cursorX: 62, cursorY: 84 },
    ],
  },
  {
    id: 'raw-wa',
    number: '06',
    title: 'Sortir RAW dari Teks WA (Tanpa Bikin Galeri)',
    shortTitle: 'Sortir RAW WA',
    duration: '0:24',
    category: 'Bonus · Alat Bebas',
    summary:
      'Punya klien lama yang kirim 60–100 nomor foto lewat chat WhatsApp? Pakai alat "Sortir RAW WA" langsung di browser — tempel teks chat mentah, langsung salin file RAW ke folder baru!',
    takeaways: [
      'Bisa dipakai kapan saja dari Beranda atau Dashboard tanpa harus membuat proyek galeri.',
      'Mendukung 4 digit terakhir (4821), rentang (4830-4834), dan membuang jam/tanggal WA otomatis.',
      'Mendukung Auto-Split subfolder RAW/ dan JPG/ secara lokal (0-install, biaya Rp0).',
    ],
    steps: [
      { label: 'Buka Sortir RAW WA', caption: 'Klik tombol "Sortir RAW WA" di bagian atas Dashboard atau Beranda.', cursorX: 30, cursorY: 20, click: true },
      { label: 'Tempel Chat WA Klien', caption: 'Paste langsung chat WA berisi 60–100 nomor foto (termasuk rentang 4830-4834).', cursorX: 46, cursorY: 44, click: true },
      { label: 'Parser Deteksi Otomatis', caption: '70 nomor foto bersih diekstrak otomatis — tanggal & jam WA diabaikan.', cursorX: 42, cursorY: 64 },
      { label: 'Salin ke Folder Baru', caption: 'Pilih folder master → seluruh RAW yang cocok langsung tersalin otomatis!', cursorX: 66, cursorY: 82, click: true },
    ],
    ctaLabel: 'Buka Alat Sortir RAW WA',
    ctaType: 'raw_tool',
  },
];

// ─────────────────────────────────────────────────────────────────────────────
// INTERACTIVE ANIMATED "VIDEO" STAGE (Smooth Mouse Pointer + Live UI Mockup)
// ─────────────────────────────────────────────────────────────────────────────
const LessonVideoStage: React.FC<{
  lesson: CourseLesson;
  stepIndex: number;
  isPlaying: boolean;
}> = ({ lesson, stepIndex, isPlaying }) => {
  const activeStep = lesson.steps[stepIndex] || lesson.steps[0];

  return (
    <div
      style={{
        position: 'relative',
        width: '100%',
        aspectRatio: '16 / 9',
        minHeight: '230px',
        borderRadius: '18px',
        overflow: 'hidden',
        background: 'linear-gradient(145deg, #0F172A 0%, #1E293B 100%)',
        border: '1px solid rgba(255, 255, 255, 0.12)',
        boxShadow: '0 14px 36px rgba(15, 23, 42, 0.22)',
        userSelect: 'none',
      }}
    >
      {/* Subtle macOS window chrome */}
      <div
        style={{
          height: '30px',
          padding: '0 12px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          backgroundColor: 'rgba(255, 255, 255, 0.06)',
          borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
        }}
      >
        <div style={{ display: 'flex', gap: '6px' }}>
          <span style={{ width: '9px', height: '9px', borderRadius: '50%', backgroundColor: '#FF5F56' }} />
          <span style={{ width: '9px', height: '9px', borderRadius: '50%', backgroundColor: '#FFBD2E' }} />
          <span style={{ width: '9px', height: '9px', borderRadius: '50%', backgroundColor: '#27C93F' }} />
        </div>
        <span style={{ fontSize: '10.5px', fontWeight: 600, color: 'rgba(255,255,255,0.65)', letterSpacing: '0.2px' }}>
          tandain-app · Simulasi Modul {lesson.number}
        </span>
        <span
          style={{
            fontSize: '10px',
            fontWeight: 700,
            padding: '2px 7px',
            borderRadius: '999px',
            backgroundColor: isPlaying ? 'rgba(52, 199, 89, 0.2)' : 'rgba(255, 255, 255, 0.12)',
            color: isPlaying ? '#4ADE80' : '#CBD5E1',
          }}
        >
          {isPlaying ? '● LIVE DEMO' : '❚❚ PAUSED'}
        </span>
      </div>

      {/* Stage Body per Lesson */}
      <div style={{ position: 'relative', height: 'calc(100% - 30px)', padding: '14px 16px' }}>
        {/* LESSON 01: CREATE PROJECT */}
        {lesson.id === 'create' && (
          <div style={{ height: '100%', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ color: '#F8FAFC', fontWeight: 800, fontSize: '13px' }}>📸 Dashboard Studio</span>
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: 700,
                  padding: '5px 11px',
                  borderRadius: '999px',
                  backgroundColor: stepIndex === 0 ? '#FF2D55' : 'rgba(255,45,85,0.28)',
                  color: '#FFFFFF',
                  transform: stepIndex === 0 ? 'scale(1.06)' : 'scale(1)',
                  transition: 'all 0.35s ease',
                }}
              >
                + Project Baru
              </span>
            </div>

            <div
              style={{
                flex: 1,
                borderRadius: '14px',
                backgroundColor: '#FFFFFF',
                padding: '12px 14px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                opacity: stepIndex >= 1 ? 1 : 0.35,
                transform: stepIndex >= 1 ? 'translateY(0)' : 'translateY(8px)',
                transition: 'all 0.35s ease',
              }}
            >
              <div>
                <div style={{ fontSize: '10.5px', fontWeight: 700, color: '#64748B', marginBottom: '4px' }}>
                  Link Folder Google Drive (Publik)
                </div>
                <div
                  style={{
                    height: '28px',
                    borderRadius: '8px',
                    border: stepIndex === 1 ? '2px solid #0071E3' : '1px solid #E2E8F0',
                    backgroundColor: '#F8FAFC',
                    padding: '0 10px',
                    display: 'flex',
                    alignItems: 'center',
                    fontSize: '11px',
                    color: stepIndex >= 1 ? '#0F172A' : '#94A3B8',
                    fontFamily: 'monospace',
                  }}
                >
                  {stepIndex >= 1 ? 'https://drive.google.com/drive/folders/1AbC...XyZ' : 'Tempel link folder di sini...'}
                </div>
              </div>

              <div
                style={{
                  padding: '7px 10px',
                  borderRadius: '8px',
                  backgroundColor: stepIndex >= 2 ? '#DCFCE7' : '#F1F5F9',
                  color: stepIndex >= 2 ? '#166534' : '#64748B',
                  fontSize: '11px',
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  transition: 'all 0.35s ease',
                }}
              >
                <span>{stepIndex >= 2 ? '✓ 248 Foto Terdeteksi (Subfolder: ORIGINAL)' : 'Menunggu link folder...'}</span>
                {stepIndex >= 2 && <span style={{ fontSize: '10px' }}>Kuota: 50</span>}
              </div>

              <div style={{ display: 'flex', justifyContent: 'flex-end' }}>
                <span
                  style={{
                    padding: '6px 14px',
                    borderRadius: '999px',
                    backgroundColor: stepIndex === 3 ? '#0071E3' : '#1E293B',
                    color: '#FFFFFF',
                    fontSize: '11px',
                    fontWeight: 700,
                    transform: stepIndex === 3 ? 'scale(1.06)' : 'scale(1)',
                    transition: 'all 0.3s ease',
                  }}
                >
                  {stepIndex === 3 ? '✓ Link Klien Siap!' : 'Buat Project'}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* LESSON 02: CRUD EDIT PROJECT */}
        {lesson.id === 'crud' && (
          <div style={{ height: '100%', display: 'flex', flexDirection: 'column', gap: '10px' }}>
            <div
              style={{
                borderRadius: '12px',
                backgroundColor: 'rgba(255,255,255,0.96)',
                padding: '10px 12px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
              }}
            >
              <div>
                <div style={{ fontSize: '12px', fontWeight: 800, color: '#0F172A' }}>Wedding Rina & Dimas</div>
                <div style={{ fontSize: '10.5px', color: '#64748B' }}>248 foto · Kuota {stepIndex >= 1 ? '70' : '50'} · PIN Aktif</div>
              </div>
              <div style={{ display: 'flex', gap: '6px' }}>
                <span
                  style={{
                    padding: '5px 10px',
                    borderRadius: '8px',
                    backgroundColor: stepIndex === 0 ? '#0071E3' : '#E2E8F0',
                    color: stepIndex === 0 ? '#FFFFFF' : '#1E293B',
                    fontSize: '10.5px',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                  }}
                >
                  <Pencil size={11} /> Edit
                </span>
              </div>
            </div>

            <div
              style={{
                flex: 1,
                borderRadius: '12px',
                backgroundColor: '#FFFFFF',
                padding: '10px 12px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
                opacity: stepIndex >= 1 ? 1 : 0.3,
                transition: 'all 0.35s ease',
              }}
            >
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '8px' }}>
                <div style={{ padding: '6px 8px', borderRadius: '8px', border: stepIndex === 1 ? '2px solid #0071E3' : '1px solid #E2E8F0' }}>
                  <div style={{ fontSize: '9.5px', color: '#64748B' }}>Kuota Foto</div>
                  <div style={{ fontSize: '12px', fontWeight: 800, color: '#0F172A' }}>{stepIndex >= 1 ? '70 Foto' : '50 Foto'}</div>
                </div>
                <div style={{ padding: '6px 8px', borderRadius: '8px', border: stepIndex === 1 ? '2px solid #0071E3' : '1px solid #E2E8F0' }}>
                  <div style={{ fontSize: '9.5px', color: '#64748B' }}>PIN Galeri</div>
                  <div style={{ fontSize: '12px', fontWeight: 800, color: '#166534' }}>482910 (6 digit)</div>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                <span
                  style={{
                    fontSize: '10.5px',
                    fontWeight: 700,
                    padding: '5px 10px',
                    borderRadius: '8px',
                    backgroundColor: stepIndex >= 2 ? '#DCFCE7' : '#F1F5F9',
                    color: stepIndex >= 2 ? '#166534' : '#334155',
                  }}
                >
                  {stepIndex >= 2 ? '✓ +12 Foto Baru Tersinkron' : '↻ Scan Ulang Drive'}
                </span>
                <span
                  style={{
                    fontSize: '11px',
                    fontWeight: 700,
                    padding: '6px 14px',
                    borderRadius: '999px',
                    backgroundColor: stepIndex === 3 ? '#16A34A' : '#0F172A',
                    color: '#FFFFFF',
                  }}
                >
                  {stepIndex === 3 ? '✓ Tersimpan!' : 'Simpan Perubahan'}
                </span>
              </div>
            </div>
          </div>
        )}

        {/* LESSON 03: CLIENT MOBILE EXPERIENCE */}
        {lesson.id === 'client-mobile' && (
          <div style={{ height: '100%', display: 'grid', gridTemplateColumns: '1fr 1.15fr', gap: '12px', alignItems: 'center' }}>
            <div style={{ backgroundColor: 'rgba(255,255,255,0.95)', borderRadius: '12px', padding: '10px', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <span style={{ fontSize: '11px', fontWeight: 800, color: '#0F172A' }}>Bagikan ke Klien</span>
              <span
                style={{
                  fontSize: '10.5px',
                  fontWeight: 700,
                  padding: '7px 10px',
                  borderRadius: '999px',
                  backgroundColor: '#25D366',
                  color: '#FFFFFF',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '5px',
                  transform: stepIndex === 0 ? 'scale(1.06)' : 'scale(1)',
                  transition: 'all 0.3s ease',
                }}
              >
                <MessageCircle size={13} /> Buka WhatsApp
              </span>
              <div style={{ fontSize: '10px', color: '#475569', lineHeight: 1.4, backgroundColor: '#F8FAFC', padding: '6px', borderRadius: '8px' }}>
                "Haii kak! Silahkan Tandain foto favoritnya di link ini yaa..."
              </div>
            </div>

            {/* Phone Mockup */}
            <div
              style={{
                height: '100%',
                borderRadius: '18px',
                backgroundColor: '#FFFFFF',
                border: '3px solid #334155',
                padding: '8px',
                display: 'flex',
                flexDirection: 'column',
                justifyContent: 'space-between',
              }}
            >
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '6px' }}>
                {[0, 1, 2, 3].map((idx) => {
                  const liked = (stepIndex >= 1 && idx <= 1) || (stepIndex >= 2 && idx === 2);
                  return (
                    <div
                      key={idx}
                      style={{
                        height: '46px',
                        borderRadius: '8px',
                        background: idx % 2 === 0 ? 'linear-gradient(135deg,#FDE68A,#FCA5A5)' : 'linear-gradient(135deg,#BFDBFE,#C4B5FD)',
                        position: 'relative',
                        border: liked ? '2px solid #FF2D55' : '1px solid rgba(0,0,0,0.06)',
                      }}
                    >
                      <span
                        style={{
                          position: 'absolute',
                          right: '4px',
                          bottom: '4px',
                          width: '18px',
                          height: '18px',
                          borderRadius: '50%',
                          backgroundColor: liked ? '#FF2D55' : 'rgba(255,255,255,0.85)',
                          color: liked ? '#FFFFFF' : '#475569',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                        }}
                      >
                        <Heart size={10} fill={liked ? 'currentColor' : 'none'} />
                      </span>
                    </div>
                  );
                })}
              </div>
              <div
                style={{
                  padding: '5px 8px',
                  borderRadius: '999px',
                  backgroundColor: stepIndex === 3 ? '#16A34A' : '#0F172A',
                  color: '#FFFFFF',
                  fontSize: '10px',
                  fontWeight: 700,
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                }}
              >
                <span>{stepIndex >= 2 ? '3/50 Dipilih' : stepIndex >= 1 ? '2/50 Dipilih' : '0/50 Dipilih'}</span>
                <span>{stepIndex === 3 ? '✓ Terkirim!' : 'Kirim →'}</span>
              </div>
            </div>
          </div>
        )}

        {/* LESSON 04: REVISION & WATERMARK */}
        {lesson.id === 'revision' && (
          <div style={{ height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', backgroundColor: '#FFFFFF', borderRadius: '14px', padding: '12px 14px' }}>
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: 800,
                  padding: '4px 10px',
                  borderRadius: '999px',
                  backgroundColor: stepIndex >= 3 ? '#DBEAFE' : '#FEF3C7',
                  color: stepIndex >= 3 ? '#1D4ED8' : '#B45309',
                }}
              >
                {stepIndex >= 3 ? '🔵 Lagi milih (Revisi Aktif)' : '🎉 Udah kirim (Terkunci)'}
              </span>
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: 700,
                  padding: '4px 10px',
                  borderRadius: '999px',
                  backgroundColor: stepIndex >= 1 ? 'rgba(0,113,227,0.14)' : '#F1F5F9',
                  color: stepIndex >= 1 ? '#0071E3' : '#475569',
                  border: stepIndex === 1 ? '2px solid #0071E3' : '1px solid transparent',
                }}
              >
                🛡️ Watermark: {stepIndex >= 1 ? 'ON' : 'OFF'}
              </span>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '12px', borderRadius: '12px', backgroundColor: '#F8FAFC', border: '1px solid #E2E8F0' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                {stepIndex >= 3 ? <Unlock size={18} color="#2563EB" /> : <Lock size={18} color="#D97706" />}
                <div>
                  <div style={{ fontSize: '12px', fontWeight: 800, color: '#0F172A' }}>
                    {stepIndex >= 3 ? 'Galeri Klien Terbuka Kembali' : 'Pilihan Klien Terkunci Aman'}
                  </div>
                  <div style={{ fontSize: '10.5px', color: '#64748B' }}>
                    {stepIndex >= 3 ? 'Klien bisa mengganti foto tanpa link baru.' : 'Klien tidak bisa mengubah pilihan saat Anda edit.'}
                  </div>
                </div>
              </div>
              <span
                style={{
                  fontSize: '10.5px',
                  fontWeight: 700,
                  padding: '6px 12px',
                  borderRadius: '999px',
                  backgroundColor: stepIndex === 2 ? '#D97706' : '#0F172A',
                  color: '#FFFFFF',
                }}
              >
                {stepIndex >= 3 ? 'Kunci Lagi' : 'Buka Kunci'}
              </span>
            </div>

            <div style={{ fontSize: '10.5px', color: '#475569', textAlign: 'center' }}>
              Perubahan status & watermark langsung terlihat di layar HP klien secara realtime.
            </div>
          </div>
        )}

        {/* LESSON 05: STREAMING RAW COPY FROM PROJECT */}
        {lesson.id === 'raw-project' && (
          <div style={{ height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', backgroundColor: '#FFFFFF', borderRadius: '14px', padding: '12px 14px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '12px', fontWeight: 800, color: '#0F172A', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <HardDrive size={15} color="#0071E3" /> Ambil RAW Proyek (85 Foto)
              </span>
              <span style={{ fontSize: '10px', fontWeight: 700, color: '#166534', backgroundColor: '#DCFCE7', padding: '3px 8px', borderRadius: '999px' }}>
                100% Lokal · Anti-Crash RAM
              </span>
            </div>

            <div style={{ padding: '10px 12px', borderRadius: '10px', backgroundColor: '#F8FAFC', border: '1px solid #E2E8F0', fontSize: '11px' }}>
              {stepIndex === 0 && <span style={{ color: '#475569' }}>Klik tombol "Ambil RAW dari Laptop" di halaman detail proyek...</span>}
              {stepIndex === 1 && <span style={{ color: '#0071E3', fontWeight: 700 }}>📂 Memindai /Volumes/SD_CARD/100CANON (1.420 file .CR3)...</span>}
              {stepIndex >= 2 && (
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontWeight: 700, color: '#166534', marginBottom: '6px' }}>
                    <span>✓ 85 file .CR3 cocok (3.4 GB)</span>
                    <span>{stepIndex === 3 ? '85/85 Selesai' : 'Menyalin streaming...'}</span>
                  </div>
                  <div style={{ height: '7px', borderRadius: '999px', backgroundColor: '#E2E8F0', overflow: 'hidden' }}>
                    <div style={{ width: stepIndex === 3 ? '100%' : '62%', height: '100%', backgroundColor: '#16A34A', transition: 'width 0.5s ease' }} />
                  </div>
                </div>
              )}
            </div>

            <div style={{ display: 'flex', justifyContent: 'center' }}>
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: 700,
                  padding: '7px 14px',
                  borderRadius: '10px',
                  backgroundColor: stepIndex >= 2 ? '#16A34A' : '#0071E3',
                  color: '#FFFFFF',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                }}
              >
                <FolderOutput size={14} />
                {stepIndex === 3 ? '✓ Folder TANDAIN_Klien Siap Edit!' : 'Salin Langsung ke Folder (Hemat RAM)'}
              </span>
            </div>
          </div>
        )}

        {/* LESSON 06: STANDALONE RAW FROM WA TEXT */}
        {lesson.id === 'raw-wa' && (
          <div style={{ height: '100%', display: 'flex', flexDirection: 'column', justifyContent: 'space-between', backgroundColor: '#FFFFFF', borderRadius: '14px', padding: '12px 14px' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span style={{ fontSize: '12px', fontWeight: 800, color: '#0F172A' }}>Sortir RAW dari Teks WA</span>
              <span style={{ fontSize: '10px', fontWeight: 700, color: '#0071E3', backgroundColor: '#EFF6FF', padding: '3px 8px', borderRadius: '999px' }}>
                Gratis · 0-Install · Tanpa Login
              </span>
            </div>

            <div
              style={{
                padding: '8px 10px',
                borderRadius: '10px',
                border: stepIndex === 1 ? '2px solid #0071E3' : '1px solid #E2E8F0',
                backgroundColor: '#F8FAFC',
                fontSize: '10.5px',
                fontFamily: 'monospace',
                color: '#334155',
                lineHeight: 1.45,
              }}
            >
              {stepIndex >= 1
                ? '[14.20] Rina: 1. IMG_4821.JPG, 4830-4834, 5501-5560 (buat edit ya kak)'
                : 'Tempel daftar 60–100+ nomor foto dari chat WA klien di sini...'}
            </div>

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '8px' }}>
              <span
                style={{
                  fontSize: '10.5px',
                  fontWeight: 700,
                  color: stepIndex >= 2 ? '#166534' : '#64748B',
                  backgroundColor: stepIndex >= 2 ? '#DCFCE7' : '#F1F5F9',
                  padding: '5px 10px',
                  borderRadius: '8px',
                }}
              >
                {stepIndex >= 2 ? '✓ 70 nomor terdeteksi (2 rentang diurai)' : 'Menunggu teks WA...'}
              </span>
              <span
                style={{
                  fontSize: '10.5px',
                  fontWeight: 700,
                  padding: '6px 12px',
                  borderRadius: '999px',
                  backgroundColor: stepIndex === 3 ? '#16A34A' : '#0071E3',
                  color: '#FFFFFF',
                }}
              >
                {stepIndex === 3 ? '✓ 70 RAW Tersalin!' : 'Salin ke Folder'}
              </span>
            </div>
          </div>
        )}

        {/* ANIMATED MOUSE CURSOR + CLICK RIPPLE */}
        <div
          style={{
            position: 'absolute',
            left: `${activeStep.cursorX}%`,
            top: `${activeStep.cursorY}%`,
            transform: 'translate(-4px, -4px)',
            transition: 'left 0.65s cubic-bezier(0.22, 1, 0.36, 1), top 0.65s cubic-bezier(0.22, 1, 0.36, 1)',
            pointerEvents: 'none',
            zIndex: 20,
          }}
        >
          {activeStep.click && (
            <span
              key={`${lesson.id}-${stepIndex}`}
              style={{
                position: 'absolute',
                left: '-10px',
                top: '-10px',
                width: '28px',
                height: '28px',
                borderRadius: '50%',
                border: '2.5px solid #0071E3',
                backgroundColor: 'rgba(0, 113, 227, 0.22)',
                animation: 'scaleUp 0.4s ease-out forwards',
              }}
            />
          )}
          <div
            style={{
              filter: 'drop-shadow(0 3px 6px rgba(0,0,0,0.45))',
              color: '#0F172A',
            }}
          >
            <MousePointer2 size={22} fill="#FFFFFF" stroke="#0F172A" strokeWidth={2.2} />
          </div>
        </div>
      </div>

      {/* Bottom Subtitle / Caption Overlay */}
      <div
        style={{
          position: 'absolute',
          left: '12px',
          right: '12px',
          bottom: '10px',
          padding: '7px 12px',
          borderRadius: '10px',
          backgroundColor: 'rgba(15, 23, 42, 0.86)',
          backdropFilter: 'blur(8px)',
          color: '#F8FAFC',
          fontSize: '12px',
          fontWeight: 500,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '10px',
          zIndex: 15,
        }}
      >
        <span>
          <strong style={{ color: '#38BDF8' }}>Langkah {stepIndex + 1}/{lesson.steps.length}:</strong> {activeStep.caption}
        </span>
      </div>
    </div>
  );
};

// ─────────────────────────────────────────────────────────────────────────────
// MAIN COURSE-STYLE GUIDE MODAL
// ─────────────────────────────────────────────────────────────────────────────
export const FgGuideModal: React.FC<FgGuideModalProps> = ({
  isOpen,
  onClose,
  onOpenNewProject,
  onOpenRawTool,
}) => {
  const [activeLessonIdx, setActiveLessonIdx] = useState(0);
  const [stepIndex, setStepIndex] = useState(0);
  const [isPlaying, setIsPlaying] = useState(true);
  const [completedIds, setCompletedIds] = useState<string[]>(() => {
    try {
      const raw = localStorage.getItem('tandain_course_completed_v1');
      return raw ? (JSON.parse(raw) as string[]) : [];
    } catch {
      return [];
    }
  });

  const activeLesson = COURSE_LESSONS[activeLessonIdx] || COURSE_LESSONS[0];

  // Auto-advance animation steps when playing
  useEffect(() => {
    if (!isOpen || !isPlaying) return;
    const timer = setInterval(() => {
      setStepIndex((prev) => {
        if (prev + 1 >= activeLesson.steps.length) {
          // Mark lesson as watched when reaching the last frame
          setCompletedIds((done) => {
            if (done.includes(activeLesson.id)) return done;
            const next = [...done, activeLesson.id];
            try {
              localStorage.setItem('tandain_course_completed_v1', JSON.stringify(next));
            } catch {}
            return next;
          });
          return 0;
        }
        return prev + 1;
      });
    }, 2400);
    return () => clearInterval(timer);
  }, [isOpen, isPlaying, activeLesson]);

  // Reset step when switching lesson
  const selectLesson = (idx: number) => {
    setActiveLessonIdx(idx);
    setStepIndex(0);
    setIsPlaying(true);
  };

  const toggleLessonDone = (id: string) => {
    setCompletedIds((prev) => {
      const next = prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id];
      try {
        localStorage.setItem('tandain_course_completed_v1', JSON.stringify(next));
      } catch {}
      return next;
    });
  };

  if (!isOpen) return null;

  const completionPct = Math.round((completedIds.length / COURSE_LESSONS.length) * 100);

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        backgroundColor: 'rgba(15, 23, 42, 0.58)',
        backdropFilter: 'blur(12px)',
        WebkitBackdropFilter: 'blur(12px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '14px',
        paddingTop: 'calc(14px + env(safe-area-inset-top))',
        paddingBottom: 'calc(14px + env(safe-area-inset-bottom))',
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '960px',
          maxHeight: '92vh',
          backgroundColor: 'var(--surface)',
          borderRadius: '24px',
          border: '1px solid var(--border)',
          boxShadow: '0 24px 60px rgba(0, 0, 0, 0.24)',
          display: 'flex',
          flexDirection: 'column',
          overflow: 'hidden',
          animation: 'scaleUp 0.2s cubic-bezier(0.16, 1, 0.3, 1) forwards',
        }}
      >
        {/* TOP COURSE HEADER */}
        <div
          style={{
            padding: '16px 20px',
            borderBottom: '1px solid var(--border-light)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            <div
              style={{
                width: '40px',
                height: '40px',
                borderRadius: '12px',
                background: 'linear-gradient(135deg, #0071E3, #2563EB)',
                color: '#FFFFFF',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                flexShrink: 0,
              }}
            >
              <BookOpen size={20} />
            </div>
            <div>
              <h2 style={{ fontSize: '17px', fontWeight: 800, color: 'var(--text)', margin: 0 }}>
                Tandain Academy · Panduan Interaktif Fotografer
              </h2>
              <p style={{ fontSize: '12px', color: 'var(--text-secondary)', margin: '2px 0 0' }}>
                {COURSE_LESSONS.length} modul singkat dengan simulasi video gerak kursor — kuasai dalam 3 menit
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '12px' }}>
            {/* Course progress pill */}
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 12px', borderRadius: '999px', backgroundColor: 'var(--surface-sunken)' }}>
              <span style={{ fontSize: '11.5px', fontWeight: 700, color: 'var(--text)' }}>
                {completedIds.length}/{COURSE_LESSONS.length} Selesai
              </span>
              <div style={{ width: '54px', height: '6px', borderRadius: '999px', backgroundColor: '#E2E8F0', overflow: 'hidden' }}>
                <div style={{ width: `${completionPct}%`, height: '100%', backgroundColor: '#22C55E', transition: 'width 0.3s ease' }} />
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup panduan"
              style={{
                width: '36px',
                height: '36px',
                borderRadius: '50%',
                backgroundColor: 'var(--surface-sunken)',
                color: 'var(--text-secondary)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {/* COURSE BODY: RESPONSIVE SIDEBAR + VIDEO PLAYER */}
        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(290px, 1fr))',
            gap: '0',
          }}
        >
          {/* LEFT: CURRICULUM / MODULE LIST */}
          <div
            style={{
              padding: '16px',
              borderRight: '1px solid var(--border-light)',
              borderBottom: '1px solid var(--border-light)',
              backgroundColor: 'var(--surface-subtle)',
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
            }}
          >
            <div style={{ fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.6px', color: 'var(--text-tertiary)', padding: '0 4px 4px' }}>
              Daftar Materi ({COURSE_LESSONS.length} Modul)
            </div>

            {COURSE_LESSONS.map((lesson, idx) => {
              const isActive = idx === activeLessonIdx;
              const isDone = completedIds.includes(lesson.id);
              return (
                <button
                  key={lesson.id}
                  type="button"
                  onClick={() => selectLesson(idx)}
                  style={{
                    width: '100%',
                    textAlign: 'left',
                    padding: '11px 12px',
                    borderRadius: '14px',
                    border: isActive ? '1.5px solid #0071E3' : '1px solid transparent',
                    backgroundColor: isActive ? '#FFFFFF' : 'transparent',
                    boxShadow: isActive ? '0 4px 14px rgba(0, 113, 227, 0.1)' : 'none',
                    display: 'flex',
                    alignItems: 'flex-start',
                    gap: '10px',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease',
                  }}
                >
                  <div
                    style={{
                      width: '26px',
                      height: '26px',
                      borderRadius: '50%',
                      backgroundColor: isDone ? '#DCFCE7' : isActive ? '#0071E3' : '#E2E8F0',
                      color: isDone ? '#16A34A' : isActive ? '#FFFFFF' : '#475569',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '11px',
                      fontWeight: 800,
                      flexShrink: 0,
                      marginTop: '1px',
                    }}
                  >
                    {isDone ? <CheckCircle2 size={15} /> : lesson.number}
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '13px', fontWeight: isActive ? 800 : 600, color: 'var(--text)', lineHeight: 1.35 }}>
                      {lesson.shortTitle}
                    </div>
                    <div style={{ fontSize: '11px', color: 'var(--text-tertiary)', marginTop: '2px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <span>{lesson.category}</span>
                      <span>·</span>
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                        <Clock size={10} /> {lesson.duration}
                      </span>
                    </div>
                  </div>
                </button>
              );
            })}
          </div>

          {/* RIGHT: INTERACTIVE VIDEO PLAYER + LESSON NOTES */}
          <div style={{ padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: '14px', gridColumn: 'span 1' }}>
            {/* Category & Title */}
            <div>
              <span
                style={{
                  fontSize: '11px',
                  fontWeight: 700,
                  color: '#0071E3',
                  backgroundColor: 'rgba(0, 113, 227, 0.1)',
                  padding: '3px 9px',
                  borderRadius: '999px',
                }}
              >
                Modul {activeLesson.number} · {activeLesson.category}
              </span>
              <h3 style={{ fontSize: '18px', fontWeight: 800, color: 'var(--text)', margin: '8px 0 4px' }}>
                {activeLesson.title}
              </h3>
              <p style={{ fontSize: '13px', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.55 }}>
                {activeLesson.summary}
              </p>
            </div>

            {/* Interactive Mouse-Motion Video Player */}
            <LessonVideoStage lesson={activeLesson} stepIndex={stepIndex} isPlaying={isPlaying} />

            {/* Video Player Controls & Step Timeline */}
            <div
              style={{
                padding: '10px 12px',
                borderRadius: '14px',
                backgroundColor: 'var(--surface-sunken)',
                border: '1px solid var(--border-light)',
                display: 'flex',
                flexDirection: 'column',
                gap: '10px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '8px' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <button
                    type="button"
                    onClick={() => setIsPlaying((p) => !p)}
                    className="pill-btn pill-btn-primary"
                    style={{ height: '32px', padding: '0 12px', fontSize: '12px', gap: '5px' }}
                  >
                    {isPlaying ? <Pause size={13} /> : <Play size={13} />}
                    {isPlaying ? 'Jeda' : 'Putar'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setStepIndex(0);
                      setIsPlaying(true);
                    }}
                    className="pill-btn pill-btn-secondary"
                    style={{ height: '32px', padding: '0 10px', fontSize: '12px', gap: '5px' }}
                  >
                    <RotateCcw size={13} /> Ulang
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => toggleLessonDone(activeLesson.id)}
                  className="pill-btn pill-btn-ghost"
                  style={{
                    height: '32px',
                    padding: '0 10px',
                    fontSize: '12px',
                    gap: '5px',
                    color: completedIds.includes(activeLesson.id) ? '#16A34A' : 'var(--text-secondary)',
                    fontWeight: 700,
                  }}
                >
                  <CheckCircle2 size={14} />
                  {completedIds.includes(activeLesson.id) ? 'Sudah Dipahami' : 'Tandai Selesai'}
                </button>
              </div>

              {/* Clickable Chapter Steps */}
              <div style={{ display: 'grid', gridTemplateColumns: `repeat(${activeLesson.steps.length}, 1fr)`, gap: '6px' }}>
                {activeLesson.steps.map((st, idx) => (
                  <button
                    key={st.label}
                    type="button"
                    onClick={() => {
                      setStepIndex(idx);
                      setIsPlaying(false);
                    }}
                    style={{
                      padding: '6px 6px',
                      borderRadius: '8px',
                      border: idx === stepIndex ? '1.5px solid #0071E3' : '1px solid transparent',
                      backgroundColor: idx === stepIndex ? '#FFFFFF' : 'rgba(0,0,0,0.03)',
                      fontSize: '10.5px',
                      fontWeight: idx === stepIndex ? 700 : 500,
                      color: idx === stepIndex ? '#0071E3' : 'var(--text-secondary)',
                      cursor: 'pointer',
                      textAlign: 'left',
                      overflow: 'hidden',
                      textOverflow: 'ellipsis',
                      whiteSpace: 'nowrap',
                    }}
                    title={st.label}
                  >
                    {idx + 1}. {st.label}
                  </button>
                ))}
              </div>
            </div>

            {/* Key Takeaways */}
            <div style={{ padding: '12px 14px', borderRadius: '14px', border: '1px solid var(--border-light)', backgroundColor: '#FFFFFF' }}>
              <div style={{ fontSize: '12px', fontWeight: 800, color: 'var(--text)', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Sparkles size={14} color="#0071E3" /> Poin Penting Modul Ini:
              </div>
              <ul style={{ margin: 0, paddingLeft: '18px', fontSize: '12.5px', color: 'var(--text-secondary)', lineHeight: 1.65 }}>
                {activeLesson.takeaways.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </div>

            {/* Contextual Practice CTA */}
            {activeLesson.ctaType === 'new_project' && onOpenNewProject && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenNewProject();
                }}
                className="pill-btn pill-btn-heart"
                style={{ height: '42px', fontSize: '13.5px', fontWeight: 700, justifyContent: 'center', gap: '6px' }}
              >
                <Plus size={16} /> {activeLesson.ctaLabel}
              </button>
            )}
            {activeLesson.ctaType === 'raw_tool' && onOpenRawTool && (
              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenRawTool();
                }}
                className="pill-btn pill-btn-primary"
                style={{ height: '42px', fontSize: '13.5px', fontWeight: 700, justifyContent: 'center', gap: '6px' }}
              >
                <HardDrive size={16} /> {activeLesson.ctaLabel}
              </button>
            )}
          </div>
        </div>

        {/* FOOTER NAVIGATION */}
        <div
          style={{
            padding: '12px 20px',
            borderTop: '1px solid var(--border-light)',
            backgroundColor: 'var(--surface-subtle)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            flexWrap: 'wrap',
            gap: '10px',
          }}
        >
          <button
            type="button"
            disabled={activeLessonIdx === 0}
            onClick={() => selectLesson(Math.max(0, activeLessonIdx - 1))}
            className="pill-btn pill-btn-secondary"
            style={{ height: '38px', padding: '0 14px', fontSize: '13px', gap: '5px', opacity: activeLessonIdx === 0 ? 0.45 : 1 }}
          >
            <ChevronLeft size={15} /> Modul Sebelumnya
          </button>

          <div style={{ display: 'flex', gap: '8px' }}>
            {activeLessonIdx < COURSE_LESSONS.length - 1 ? (
              <button
                type="button"
                onClick={() => selectLesson(activeLessonIdx + 1)}
                className="pill-btn pill-btn-primary"
                style={{ height: '38px', padding: '0 16px', fontSize: '13px', fontWeight: 700, gap: '5px' }}
              >
                Lanjut Modul {COURSE_LESSONS[activeLessonIdx + 1].number} <ChevronRight size={15} />
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="pill-btn pill-btn-primary"
                style={{ height: '38px', padding: '0 18px', fontSize: '13px', fontWeight: 700 }}
              >
                Selesai Belajar ✓
              </button>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
