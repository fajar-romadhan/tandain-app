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
  MousePointer2,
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
  image: string;
  imageAlt: string;
  cursorX: number; // % of real 16:9 screen width
  cursorY: number; // % of real 16:9 screen height
  click?: boolean;
  zoom?: number;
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
    title: 'Buat Galeri Baru & Hubungkan Google Drive',
    shortTitle: 'Buat Galeri Baru',
    duration: '0:24',
    category: 'Dasar · Mulai Cepat',
    summary:
      'Cukup siapkan folder foto JPG di Google Drive (akses "Siapa saja yang memiliki link"), lalu tempel linknya di Tandain — semua foto langsung terbaca otomatis tanpa perlu unggah ulang.',
    takeaways: [
      'Gunakan foto JPG ukuran ringan (~1–2 MB) agar klien cepat membuka galeri dari HP.',
      'Tempel link folder Google Drive publik → seluruh foto & folder di dalamnya langsung terbaca.',
      'Atur jatah pilihan foto klien, watermark nama studio, dan PIN 6 digit (jika perlu).',
    ],
    steps: [
      {
        label: 'Klik + Project Baru',
        caption: 'Dari halaman utama, klik tombol merah "+ Project Baru" di pojok kanan atas.',
        image: '/guide/dashboard.webp',
        imageAlt: 'Tampilan Dashboard Tandain dengan tombol Project Baru',
        cursorX: 87.5,
        cursorY: 5.5,
        click: true,
        zoom: 1.08,
      },
      {
        label: 'Tempel Link Drive',
        caption: 'Tempel link folder Google Drive yang berisi foto JPG preview klien.',
        image: '/guide/create.webp',
        imageAlt: 'Formulir Buat Project Foto Baru kolom link Google Drive',
        cursorX: 66,
        cursorY: 25.5,
        click: true,
        zoom: 1.07,
      },
      {
        label: 'Isi Nama & Watermark',
        caption: 'Tulis nama klien atau acara, lalu centang Watermark bila ingin menandai foto preview.',
        image: '/guide/create.webp',
        imageAlt: 'Pengaturan nama klien dan watermark di formulir Buat Project',
        cursorX: 38,
        cursorY: 60.5,
        click: true,
        zoom: 1.06,
      },
      {
        label: 'Cek Nomor WhatsApp',
        caption: 'Pastikan nomor WhatsApp studio benar, isi kuota foto, lalu simpan — link galeri langsung siap kirim!',
        image: '/guide/create.webp',
        imageAlt: 'Kolom nomor WhatsApp studio tujuan konfirmasi klien',
        cursorX: 46,
        cursorY: 78.5,
        click: true,
        zoom: 1.06,
      },
    ],
    ctaLabel: 'Coba Buat Galeri Baru',
    ctaType: 'new_project',
  },
  {
    id: 'manage',
    number: '02',
    title: 'Ubah, Perpanjang & Hapus Galeri',
    shortTitle: 'Ubah & Kelola Galeri',
    duration: '0:20',
    category: 'Pengelolaan Galeri',
    summary:
      'Kapan saja Anda bisa mengganti nama klien, menambah jatah pilihan foto, memperpanjang masa aktif galeri, mengganti PIN, menambah foto baru dari Drive, atau menghapus galeri lama.',
    takeaways: [
      'Klik ikon pensil (Edit) di kartu galeri untuk mengubah pengaturan kapan saja.',
      'Klik "Cek Foto Baru" di bagian bawah jendela Edit jika Anda baru menambah foto ke folder Drive.',
      'Link galeri yang sudah dikirim ke klien tetap sama walau kuota, masa aktif, atau PIN diubah.',
    ],
    steps: [
      {
        label: 'Klik Ikon Edit',
        caption: 'Di daftar galeri, klik ikon pensil (Edit) pada proyek yang ingin diubah — atau ikon tong sampah untuk menghapus.',
        image: '/guide/dashboard.webp',
        imageAlt: 'Daftar galeri Tandain dengan tombol Edit dan Hapus',
        cursorX: 81.8,
        cursorY: 56,
        click: true,
        zoom: 1.1,
      },
      {
        label: 'Ubah Kuota & Status',
        caption: 'Tambah jatah pilihan foto klien (misalnya dari 6 menjadi 20) atau ubah status galeri langsung dari sini.',
        image: '/guide/edit.webp',
        imageAlt: 'Jendela Edit Project mengatur kuota pilihan foto',
        cursorX: 40,
        cursorY: 49,
        click: true,
        zoom: 1.08,
      },
      {
        label: 'Perpanjang Masa Aktif',
        caption: 'Centang "Atur Ulang Masa Aktif Galeri" bila klien butuh tambahan waktu memilih (hingga 40 hari).',
        image: '/guide/edit.webp',
        imageAlt: 'Opsi perpanjang masa aktif galeri dan watermark',
        cursorX: 44,
        cursorY: 79.5,
        click: true,
        zoom: 1.08,
      },
      {
        label: 'Atur atau Ganti PIN',
        caption: 'Pilih "Ganti PIN Baru" atau "Hapus PIN", lalu klik "Simpan Perubahan" — data otomatis tersimpan.',
        image: '/guide/edit.webp',
        imageAlt: 'Pengaturan PIN galeri tetap, ganti, atau hapus',
        cursorX: 50,
        cursorY: 93,
        click: true,
        zoom: 1.08,
      },
    ],
  },
  {
    id: 'client-mobile',
    number: '03',
    title: 'Kirim ke WhatsApp & Klien Pilih di HP',
    shortTitle: 'Klien Pilih di HP',
    duration: '0:24',
    category: 'Pengalaman Klien',
    summary:
      'Kirim link galeri langsung ke WhatsApp klien dengan satu klik. Klien cukup buka di HP (tanpa install aplikasi apa pun), tekan ikon ❤️ pada foto favorit, lalu kirim hasilnya kembali ke Anda.',
    takeaways: [
      'Tombol hijau WhatsApp otomatis menyiapkan pesan sopan lengkap dengan link dan info kuota.',
      'Klien bebas memilih lewat tampilan galeri biasa atau Mode Swipe layar penuh di HP.',
      'Hitungan kuota dijaga otomatis sehingga klien tidak akan memilih melebihi jatah paket.',
    ],
    steps: [
      {
        label: 'Kirim via WhatsApp',
        caption: 'Klik tombol hijau WhatsApp pada kartu galeri — pesan ramah berisi link langsung terbuka di WA.',
        image: '/guide/dashboard.webp',
        imageAlt: 'Tombol bagikan WhatsApp di daftar galeri Tandain',
        cursorX: 74.8,
        cursorY: 42,
        click: true,
        zoom: 1.1,
      },
      {
        label: 'Klien Tekan Ikon ❤️',
        caption: 'Klien membuka link di HP lalu cukup tekan tombol hati ❤️ di pojok foto yang disukai.',
        image: '/guide/client.webp',
        imageAlt: 'Tampilan galeri klien memilih foto favorit dengan tombol hati',
        cursorX: 46.8,
        cursorY: 44,
        click: true,
        zoom: 1.06,
      },
      {
        label: 'Tersedia Mode Swipe',
        caption: 'Klien juga bisa klik "Mode Swipe" untuk melihat dan memilih foto satu per satu dalam layar penuh.',
        image: '/guide/client.webp',
        imageAlt: 'Tombol Mode Swipe pada galeri pilihan klien',
        cursorX: 91.5,
        cursorY: 6.5,
        click: true,
        zoom: 1.08,
      },
      {
        label: 'Kirim Pilihan ke WA',
        caption: 'Setelah selesai, klien klik "Cek & Kirim →" di bawah layar — hasil langsung masuk ke WhatsApp & daftar Anda.',
        image: '/guide/client.webp',
        imageAlt: 'Tombol Cek dan Kirim pilihan foto klien',
        cursorX: 64.5,
        cursorY: 91,
        click: true,
        zoom: 1.08,
      },
    ],
  },
  {
    id: 'revision',
    number: '04',
    title: 'Buka Revisi & Atur Watermark Seketika',
    shortTitle: 'Revisi & Watermark',
    duration: '0:20',
    category: 'Kontrol Fotografer',
    summary:
      'Begitu klien mengirim pilihan, galeri otomatis terkunci agar daftar foto tidak berubah saat Anda mulai mengedit. Jika klien ingin menukar foto, cukup buka kunci kapan saja.',
    takeaways: [
      'Status galeri berjalan otomatis: Belum dibuka → Lagi milih → Udah kirim → Selesai.',
      'Klik "Buka Kunci (Beri Revisi)" bila klien minta ganti pilihan — tidak perlu buat link baru.',
      'Tombol Watermark ON/OFF langsung mengubah tampilan foto di HP klien saat itu juga.',
    ],
    steps: [
      {
        label: 'Cek Status & Pilihan',
        caption: 'Di halaman Detail Galeri, status "Udah kirim 🎉" menandakan pilihan klien sudah lengkap & terkunci aman.',
        image: '/guide/detail.webp',
        imageAlt: 'Halaman detail proyek menampilkan status Udah kirim',
        cursorX: 19,
        cursorY: 17,
        zoom: 1.08,
      },
      {
        label: 'Nyalakan/Matikan Watermark',
        caption: 'Klik tombol biru "Watermark: Aktif" bila ingin menyalakan atau mematikan tanda nama studio pada foto preview.',
        image: '/guide/detail.webp',
        imageAlt: 'Tombol pengaturan Watermark di halaman detail proyek',
        cursorX: 78.5,
        cursorY: 44,
        click: true,
        zoom: 1.08,
      },
      {
        label: 'Buka Kunci untuk Revisi',
        caption: 'Klien ingin menukar beberapa foto? Klik "Buka Kunci (Beri Revisi)" agar klien bisa memilih ulang di link yang sama.',
        image: '/guide/detail.webp',
        imageAlt: 'Tombol Buka Kunci Beri Revisi di halaman detail proyek',
        cursorX: 63.5,
        cursorY: 44,
        click: true,
        zoom: 1.08,
      },
      {
        label: 'Ubah Detail Kapan Saja',
        caption: 'Butuh menambah kuota atau ganti PIN? Cukup klik tombol "Edit Project" di bagian atas halaman ini.',
        image: '/guide/detail.webp',
        imageAlt: 'Tombol Edit Project di bagian atas detail galeri',
        cursorX: 55,
        cursorY: 6.5,
        click: true,
        zoom: 1.08,
      },
    ],
  },
  {
    id: 'raw-project',
    number: '05',
    title: 'Salin File RAW Pilihan Secara Otomatis',
    shortTitle: 'Salin File RAW',
    duration: '0:24',
    category: 'Mempercepat Edit',
    summary:
      'Tidak perlu lagi mencari puluhan atau ratusan nomor foto satu per satu di harddisk. Tandain mencocokkan pilihan klien dengan folder RAW di laptop Anda lalu menyalinnya ke folder baru secara otomatis.',
    takeaways: [
      'Di Google Chrome / Edge laptop: gunakan "Salin Langsung ke Folder" agar lancar walau 60–500+ file RAW.',
      'File asli di SD Card / harddisk tetap aman (hanya disalin, tidak dihapus dan tidak diunggah ke internet).',
      'Jika ada nama file sama di folder berbeda, semuanya tetap disalin tanpa saling menimpa.',
    ],
    steps: [
      {
        label: 'Klik Ambil RAW',
        caption: 'Di halaman Detail Galeri, klik tombol biru "Ambil RAW dari Laptop".',
        image: '/guide/detail.webp',
        imageAlt: 'Tombol Ambil RAW dari Laptop di detail galeri',
        cursorX: 22,
        cursorY: 44,
        click: true,
        zoom: 1.09,
      },
      {
        label: 'Pahami 2 Langkah Mudah',
        caption: 'Cukup pilih folder RAW di harddisk/SD Card Anda — semua proses berjalan langsung di laptop tanpa internet.',
        image: '/guide/raw.webp',
        imageAlt: 'Panduan 2 langkah jendela Ambil File RAW',
        cursorX: 50,
        cursorY: 34,
        zoom: 1.05,
      },
      {
        label: 'Pilih Folder RAW',
        caption: 'Klik tombol biru "Pilih Folder RAW" lalu arahkan ke folder kamera (.CR3, .ARW, .NEF, .DNG).',
        image: '/guide/raw.webp',
        imageAlt: 'Tombol Pilih Folder RAW',
        cursorX: 50,
        cursorY: 69,
        click: true,
        zoom: 1.07,
      },
      {
        label: 'Alternatif Safari / Mac',
        caption: 'Pengguna Safari bisa memakai tombol alternatif di bawahnya, atau salin daftar nama file ke Lightroom/Finder.',
        image: '/guide/raw.webp',
        imageAlt: 'Tombol alternatif pilih folder untuk Safari dan Mac',
        cursorX: 50,
        cursorY: 78,
        click: true,
        zoom: 1.06,
      },
    ],
  },
  {
    id: 'raw-wa',
    number: '06',
    title: 'Sortir RAW dari Chat WA (Tanpa Buat Galeri)',
    shortTitle: 'Sortir RAW WA',
    duration: '0:24',
    category: 'Bonus · Alat Bebas',
    summary:
      'Klien sudah terlanjur mengirim daftar 60–100 nomor foto lewat chat WhatsApp? Pakai alat "Sortir RAW WA" — tempel langsung isi chat WA-nya, lalu salin semua file RAW yang cocok secara otomatis!',
    takeaways: [
      'Bisa dipakai kapan saja secara gratis, tanpa harus membuat galeri Tandain dulu.',
      'Cukup tempel chat WA mentah: 4 digit terakhir (4821) maupun rentang (4830-4835) terbaca otomatis, tanggal/jam WA diabaikan.',
      'Mendukung pemisahan folder RAW dan JPG otomatis langsung di laptop Anda.',
    ],
    steps: [
      {
        label: 'Buka Sortir RAW WA',
        caption: 'Klik tombol hijau "Sortir RAW WA" di menu atas (tersedia juga di halaman depan tanpa login).',
        image: '/guide/dashboard.webp',
        imageAlt: 'Tombol Sortir RAW WA di bagian atas Dashboard',
        cursorX: 43,
        cursorY: 5.5,
        click: true,
        zoom: 1.1,
      },
      {
        label: 'Tempel Chat WA Klien',
        caption: 'Klik "Tempel" atau paste langsung pesan chat WhatsApp klien berisi daftar nomor foto.',
        image: '/guide/raw-wa.webp',
        imageAlt: 'Kolom tempel daftar nomor foto dari chat WhatsApp',
        cursorX: 46,
        cursorY: 48,
        click: true,
        zoom: 1.06,
      },
      {
        label: 'Pilih Format Foto',
        caption: 'Pilih apakah ingin mengambil file RAW Saja, JPG Saja, atau keduanya (RAW + JPG).',
        image: '/guide/raw-wa.webp',
        imageAlt: 'Pilihan format file RAW Saja, JPG Saja, atau RAW + JPG',
        cursorX: 30.5,
        cursorY: 77,
        click: true,
        zoom: 1.08,
      },
      {
        label: 'Pilih Folder & Izinkan',
        caption: 'Klik "Pilih Folder Foto di Laptop", arahkan ke SD Card/Harddisk, klik "Izinkan" bila browser bertanya — semua RAW langsung tersalin rapi!',
        image: '/guide/raw-wa.webp',
        imageAlt: 'Tombol Pilih Folder Foto di Laptop',
        cursorX: 50,
        cursorY: 92,
        click: true,
        zoom: 1.07,
      },
    ],
    ctaLabel: 'Buka Alat Sortir RAW WA',
    ctaType: 'raw_tool',
  },
];

// ─────────────────────────────────────────────────────────────────────────────
// INTERACTIVE REAL-SCREENSHOT VIDEO PLAYER (Smooth Zoom + Animated Cursor)
// ─────────────────────────────────────────────────────────────────────────────
const LessonVideoStage: React.FC<{
  lesson: CourseLesson;
  stepIndex: number;
  isPlaying: boolean;
}> = ({ lesson, stepIndex, isPlaying }) => {
  const activeStep = lesson.steps[stepIndex] || lesson.steps[0];

  // Clamp zoom origin slightly toward center so edges stay clean when zooming in
  const originX = Math.max(15, Math.min(85, activeStep.cursorX));
  const originY = Math.max(15, Math.min(85, activeStep.cursorY));
  const scale = activeStep.zoom ?? 1.05;

  return (
    <div
      style={{
        borderRadius: '18px',
        overflow: 'hidden',
        border: '1px solid #CBD5E1',
        backgroundColor: '#0F172A',
        boxShadow: '0 14px 36px rgba(15, 23, 42, 0.16)',
        userSelect: 'none',
      }}
    >
      {/* Window Top Bar */}
      <div
        style={{
          height: '32px',
          padding: '0 12px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          backgroundColor: '#1E293B',
          borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
        }}
      >
        <div style={{ display: 'flex', gap: '6px' }}>
          <span style={{ width: '9px', height: '9px', borderRadius: '50%', backgroundColor: '#FF5F56' }} />
          <span style={{ width: '9px', height: '9px', borderRadius: '50%', backgroundColor: '#FFBD2E' }} />
          <span style={{ width: '9px', height: '9px', borderRadius: '50%', backgroundColor: '#27C93F' }} />
        </div>
        <span style={{ fontSize: '11px', fontWeight: 600, color: 'rgba(255,255,255,0.75)' }}>
          Panduan Tandain · Materi {lesson.number}
        </span>
        <span
          style={{
            fontSize: '10px',
            fontWeight: 700,
            padding: '2px 8px',
            borderRadius: '999px',
            backgroundColor: isPlaying ? 'rgba(52, 199, 89, 0.2)' : 'rgba(255, 255, 255, 0.12)',
            color: isPlaying ? '#4ADE80' : '#CBD5E1',
          }}
        >
          {isPlaying ? '● DIPUTAR' : '❚❚ JEDA'}
        </span>
      </div>

      {/* Real 16:9 Website Screenshot Viewport (NEVER covered by caption) */}
      <div
        style={{
          position: 'relative',
          width: '100%',
          aspectRatio: '16 / 9',
          overflow: 'hidden',
          backgroundColor: '#F5F5F7',
        }}
      >
        {/* Zooming wrapper holding both the REAL website screenshot & exact mouse pointer */}
        <div
          style={{
            position: 'relative',
            width: '100%',
            height: '100%',
            transform: `scale(${scale})`,
            transformOrigin: `${originX}% ${originY}%`,
            transition: 'transform 0.75s cubic-bezier(0.22, 1, 0.36, 1), transform-origin 0.75s cubic-bezier(0.22, 1, 0.36, 1)',
          }}
        >
          <img
            src={activeStep.image}
            alt={activeStep.imageAlt}
            loading="eager"
            decoding="async"
            style={{
              width: '100%',
              height: '100%',
              objectFit: 'cover',
              display: 'block',
            }}
          />

          {/* Subtle target highlight halo on real UI button */}
          <div
            style={{
              position: 'absolute',
              left: `${activeStep.cursorX}%`,
              top: `${activeStep.cursorY}%`,
              width: '54px',
              height: '54px',
              transform: 'translate(-50%, -50%)',
              borderRadius: '50%',
              background: 'radial-gradient(circle, rgba(0,113,227,0.28) 0%, rgba(0,113,227,0) 70%)',
              transition: 'left 0.65s cubic-bezier(0.22, 1, 0.36, 1), top 0.65s cubic-bezier(0.22, 1, 0.36, 1)',
              pointerEvents: 'none',
            }}
          />

          {/* Animated Mouse Cursor + Click Ripple */}
          <div
            style={{
              position: 'absolute',
              left: `${activeStep.cursorX}%`,
              top: `${activeStep.cursorY}%`,
              transform: 'translate(-3px, -3px)',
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
                  left: '-14px',
                  top: '-14px',
                  width: '32px',
                  height: '32px',
                  borderRadius: '50%',
                  border: '2.5px solid #0071E3',
                  backgroundColor: 'rgba(0, 113, 227, 0.24)',
                  animation: 'scaleUp 0.45s ease-out forwards',
                }}
              />
            )}
            <div style={{ filter: 'drop-shadow(0 3px 6px rgba(0,0,0,0.5))' }}>
              <MousePointer2 size={24} fill="#FFFFFF" stroke="#0F172A" strokeWidth={2.2} />
            </div>
          </div>
        </div>
      </div>

      {/* Dedicated Non-Overlapping Caption Bar BELOW the Screenshot */}
      <div
        style={{
          padding: '10px 14px',
          backgroundColor: '#0F172A',
          borderTop: '1px solid rgba(255, 255, 255, 0.08)',
          color: '#F8FAFC',
          fontSize: '12.5px',
          lineHeight: 1.5,
          display: 'flex',
          alignItems: 'flex-start',
          gap: '8px',
        }}
      >
        <span
          style={{
            flexShrink: 0,
            fontSize: '11px',
            fontWeight: 800,
            padding: '2px 8px',
            borderRadius: '999px',
            backgroundColor: 'rgba(56, 189, 248, 0.16)',
            color: '#38BDF8',
            marginTop: '1px',
          }}
        >
          Langkah {stepIndex + 1}/{lesson.steps.length}
        </span>
        <span>{activeStep.caption}</span>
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

  // Auto-advance video steps when playing
  useEffect(() => {
    if (!isOpen || !isPlaying) return;
    const timer = setInterval(() => {
      setStepIndex((prev) => {
        if (prev + 1 >= activeLesson.steps.length) {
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
    }, 2800);
    return () => clearInterval(timer);
  }, [isOpen, isPlaying, activeLesson]);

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
        padding: '12px',
        paddingTop: 'calc(12px + env(safe-area-inset-top))',
        paddingBottom: 'calc(12px + env(safe-area-inset-bottom))',
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '1040px',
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
            padding: '14px 18px',
            borderBottom: '1px solid var(--border-light)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '12px',
            flexWrap: 'wrap',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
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
            <div style={{ minWidth: 0 }}>
              <h2 style={{ fontSize: '16.5px', fontWeight: 800, color: 'var(--text)', margin: 0, lineHeight: 1.25 }}>
                Panduan Lengkap Tandain
              </h2>
              <p style={{ fontSize: '12px', color: 'var(--text-secondary)', margin: '2px 0 0' }}>
                {COURSE_LESSONS.length} langkah visual pakai tampilan asli Tandain — mudah dipahami dalam 3 menit
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '10px', flexShrink: 0 }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '6px 12px', borderRadius: '999px', backgroundColor: 'var(--surface-sunken)' }}>
              <span style={{ fontSize: '11.5px', fontWeight: 700, color: 'var(--text)' }}>
                {completedIds.length}/{COURSE_LESSONS.length} Selesai
              </span>
              <div style={{ width: '50px', height: '6px', borderRadius: '999px', backgroundColor: '#E2E8F0', overflow: 'hidden' }}>
                <div style={{ width: `${completionPct}%`, height: '100%', backgroundColor: '#22C55E', transition: 'width 0.3s ease' }} />
              </div>
            </div>

            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup panduan"
              style={{
                width: '40px',
                height: '40px',
                minWidth: '40px',
                flexShrink: 0,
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

        {/* COURSE BODY: RESPONSIVE SIDEBAR + LARGE REAL-SCREENSHOT PLAYER */}
        <div
          style={{
            flex: 1,
            overflowY: 'auto',
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'stretch',
          }}
        >
          {/* LEFT: CURRICULUM / MODULE LIST */}
          <div
            style={{
              flex: '1 1 250px',
              maxWidth: '100%',
              padding: '14px',
              borderRight: '1px solid var(--border-light)',
              borderBottom: '1px solid var(--border-light)',
              backgroundColor: 'var(--surface-subtle)',
              display: 'flex',
              flexDirection: 'column',
              gap: '6px',
            }}
          >
            <div style={{ fontSize: '11px', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.6px', color: 'var(--text-tertiary)', padding: '2px 4px 6px' }}>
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
                    padding: '10px 11px',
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
                    <div style={{ fontSize: '11px', color: 'var(--text-tertiary)', marginTop: '2px', display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap' }}>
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

          {/* RIGHT: LARGE INTERACTIVE REAL-ASSET VIDEO PLAYER + LESSON NOTES */}
          <div style={{ flex: '999 1 540px', minWidth: 0, padding: '18px 20px', display: 'flex', flexDirection: 'column', gap: '14px' }}>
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
                Materi {activeLesson.number} · {activeLesson.category}
              </span>
              <h3 style={{ fontSize: '18px', fontWeight: 800, color: 'var(--text)', margin: '8px 0 4px' }}>
                {activeLesson.title}
              </h3>
              <p style={{ fontSize: '13px', color: 'var(--text-secondary)', margin: 0, lineHeight: 1.55 }}>
                {activeLesson.summary}
              </p>
            </div>

            {/* Interactive Real-Asset Mouse-Motion Video Player */}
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
                    style={{ height: '36px', padding: '0 14px', fontSize: '12.5px', gap: '5px' }}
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
                    style={{ height: '36px', padding: '0 12px', fontSize: '12.5px', gap: '5px' }}
                  >
                    <RotateCcw size={13} /> Ulang
                  </button>
                </div>

                <button
                  type="button"
                  onClick={() => toggleLessonDone(activeLesson.id)}
                  className="pill-btn pill-btn-ghost"
                  style={{
                    height: '36px',
                    padding: '0 12px',
                    fontSize: '12.5px',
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
              <div style={{ display: 'grid', gridTemplateColumns: `repeat(auto-fit, minmax(120px, 1fr))`, gap: '6px' }}>
                {activeLesson.steps.map((st, idx) => (
                  <button
                    key={st.label}
                    type="button"
                    onClick={() => {
                      setStepIndex(idx);
                      setIsPlaying(false);
                    }}
                    style={{
                      padding: '8px 8px',
                      borderRadius: '10px',
                      border: idx === stepIndex ? '1.5px solid #0071E3' : '1px solid transparent',
                      backgroundColor: idx === stepIndex ? '#FFFFFF' : 'rgba(0,0,0,0.03)',
                      fontSize: '11.5px',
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
              <div style={{ fontSize: '12.5px', fontWeight: 800, color: 'var(--text)', marginBottom: '8px', display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Sparkles size={14} color="#0071E3" /> Poin Penting Materi Ini:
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
                style={{ height: '44px', fontSize: '13.5px', fontWeight: 700, justifyContent: 'center', gap: '6px' }}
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
                style={{ height: '44px', fontSize: '13.5px', fontWeight: 700, justifyContent: 'center', gap: '6px' }}
              >
                <HardDrive size={16} /> {activeLesson.ctaLabel}
              </button>
            )}
          </div>
        </div>

        {/* FOOTER NAVIGATION */}
        <div
          style={{
            padding: '12px 18px',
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
            style={{ height: '40px', padding: '0 14px', fontSize: '13px', gap: '5px', opacity: activeLessonIdx === 0 ? 0.45 : 1 }}
          >
            <ChevronLeft size={15} /> Materi Sebelumnya
          </button>

          <div style={{ display: 'flex', gap: '8px' }}>
            {activeLessonIdx < COURSE_LESSONS.length - 1 ? (
              <button
                type="button"
                onClick={() => selectLesson(activeLessonIdx + 1)}
                className="pill-btn pill-btn-primary"
                style={{ height: '40px', padding: '0 16px', fontSize: '13px', fontWeight: 700, gap: '5px' }}
              >
                Lanjut Materi {COURSE_LESSONS[activeLessonIdx + 1].number} <ChevronRight size={15} />
              </button>
            ) : (
              <button
                type="button"
                onClick={onClose}
                className="pill-btn pill-btn-primary"
                style={{ height: '40px', padding: '0 18px', fontSize: '13px', fontWeight: 700 }}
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
