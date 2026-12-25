import React, { useState, useEffect } from 'react';
import { ShieldCheck, FileText, Mail } from 'lucide-react';
import { Modal } from '../Modal';

export type LegalTab = 'privacy' | 'terms';

interface LegalModalProps {
  isOpen: boolean;
  initialTab?: LegalTab;
  onClose: () => void;
}

export const LegalModal: React.FC<LegalModalProps> = ({
  isOpen,
  initialTab = 'privacy',
  onClose,
}) => {
  const [activeTab, setActiveTab] = useState<LegalTab>(initialTab);

  useEffect(() => {
    if (isOpen) setActiveTab(initialTab);
  }, [isOpen, initialTab]);

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={activeTab === 'privacy' ? 'Kebijakan Privasi Tandain' : 'Syarat & Ketentuan Layanan'}
      maxWidth="680px"
    >
      <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
        {/* Tab Switcher */}
        <div
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '6px',
            padding: '4px',
            borderRadius: '12px',
            backgroundColor: '#F2F2F7',
          }}
        >
          <button
            type="button"
            onClick={() => setActiveTab('privacy')}
            style={{
              height: '40px',
              borderRadius: '9px',
              fontSize: '13px',
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
              cursor: 'pointer',
              backgroundColor: activeTab === 'privacy' ? '#FFFFFF' : 'transparent',
              color: activeTab === 'privacy' ? '#1D1D1F' : '#6E6E73',
              boxShadow: activeTab === 'privacy' ? '0 1px 4px rgba(0,0,0,0.08)' : 'none',
            }}
          >
            <ShieldCheck size={15} /> Kebijakan Privasi
          </button>
          <button
            type="button"
            onClick={() => setActiveTab('terms')}
            style={{
              height: '40px',
              borderRadius: '9px',
              fontSize: '13px',
              fontWeight: 700,
              display: 'inline-flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: '6px',
              cursor: 'pointer',
              backgroundColor: activeTab === 'terms' ? '#FFFFFF' : 'transparent',
              color: activeTab === 'terms' ? '#1D1D1F' : '#6E6E73',
              boxShadow: activeTab === 'terms' ? '0 1px 4px rgba(0,0,0,0.08)' : 'none',
            }}
          >
            <FileText size={15} /> Syarat Layanan
          </button>
        </div>

        <div style={{ fontSize: '13px', color: '#374151', lineHeight: 1.65, display: 'flex', flexDirection: 'column', gap: '12px' }}>
          <p style={{ margin: 0, fontSize: '12px', color: '#6E6E73' }}>
            Terakhir diperbarui: <b>25 Desember 2026</b> · Disusun untuk transparansi layanan dan kesiapan operasional UU Perlindungan Data Pribadi (UU PDP) di Indonesia.
          </p>

          {activeTab === 'privacy' ? (
            <>
              <section style={{ padding: '12px 14px', borderRadius: '12px', backgroundColor: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                <h4 style={{ margin: '0 0 6px', fontSize: '14px', fontWeight: 800, color: '#0F172A' }}>
                  1. Peran Data: Pengendali &amp; Prosesor
                </h4>
                <p style={{ margin: 0 }}>
                  Untuk data akun <b>Fotografer / Studio</b> (email, nama studio, nomor WhatsApp studio), Tandain bertindak sebagai <b>Pengendali Data</b>. Untuk daftar proyek, nama klien, dan daftar foto pilihan klien yang dibuat fotografer, <b>Fotografer adalah Pengendali Data</b> dan <b>Tandain bertindak sebagai Prosesor Data</b> yang memproses data hanya sesuai instruksi fotografer di aplikasi.
                </p>
              </section>

              <section>
                <h4 style={{ margin: '0 0 4px', fontSize: '14px', fontWeight: 800, color: '#0F172A' }}>
                  2. Data yang Diproses &amp; yang TIDAK Kami Simpan
                </h4>
                <ul style={{ margin: 0, paddingLeft: '18px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                  <li><b>Disimpan di server:</b> akun login fotografer, profil studio, metadata proyek (nama klien, kuota, masa aktif, hash PIN terenkripsi), daftar tautan/ID preview foto dari Google Drive, dan daftar pilihan foto klien.</li>
                  <li><b>TIDAK disimpan di server Tandain:</b> file foto asli &amp; file master RAW Anda tetap berada di Google Drive atau harddisk/SD Card Anda.</li>
                  <li><b>Alat Sortir RAW WA:</b> berjalan <b>100% lokal di browser laptop Anda</b>. Teks daftar foto WA dan file RAW di folder lokal tidak pernah diunggah ke server Tandain.</li>
                </ul>
              </section>

              <section>
                <h4 style={{ margin: '0 0 4px', fontSize: '14px', fontWeight: 800, color: '#0F172A' }}>
                  3. Lokasi Server &amp; Transfer Data Lintas Negara
                </h4>
                <p style={{ margin: 0 }}>
                  Basis data aplikasi dikelola menggunakan layanan cloud <b>Supabase</b> di wilayah <b>Singapura (ap-southeast-1)</b> dan aplikasi web disajikan melalui jaringan <b>Cloudflare</b>. Dengan menggunakan Tandain, fotografer memahami bahwa metadata proyek diproses pada infrastruktur cloud di luar wilayah Indonesia dengan kontrol akses berbasis akun pemilik dan PIN terenkripsi.
                </p>
              </section>

              <section>
                <h4 style={{ margin: '0 0 4px', fontSize: '14px', fontWeight: 800, color: '#0F172A' }}>
                  4. Batasan Privasi Google Drive (Kejujuran Teknis)
                </h4>
                <p style={{ margin: 0 }}>
                  Tandain melindungi halaman galeri dengan tautan acak dan opsi PIN terenkripsi (bukan plaintext). Namun, selama folder foto di Google Drive disetel <i>&ldquo;Siapa saja yang memiliki link bisa melihat&rdquo;</i>, keamanan tautan langsung di Google Drive mengikuti pengaturan akses Google Drive fotografer. Kami menyarankan fotografer mencabut akses publik folder Drive setelah pekerjaan selesai.
                </p>
              </section>

              <section>
                <h4 style={{ margin: '0 0 4px', fontSize: '14px', fontWeight: 800, color: '#0F172A' }}>
                  5. Hak Penghapusan Data &amp; Notifikasi Insiden
                </h4>
                <p style={{ margin: 0 }}>
                  Fotografer dapat menghapus proyek kapan saja langsung dari dashboard. Klien maupun fotografer dapat mengajukan permintaan akses, koreksi, atau penghapusan data melalui email resmi kami. Apabila terjadi insiden kebocoran data pribadi yang terkonfirmasi pada sistem Tandain, kami berkomitmen menyampaikan pemberitahuan tertulis maksimal <b>3 × 24 jam</b> kepada pihak terdampak dan otoritas berwenang sesuai ketentuan berlaku.
                </p>
              </section>
            </>
          ) : (
            <>
              <section style={{ padding: '12px 14px', borderRadius: '12px', backgroundColor: '#F8FAFC', border: '1px solid #E2E8F0' }}>
                <h4 style={{ margin: '0 0 6px', fontSize: '14px', fontWeight: 800, color: '#0F172A' }}>
                  1. Hak Cipta Foto Sepenuhnya Milik Fotografer / Klien
                </h4>
                <p style={{ margin: 0 }}>
                  <b>Tandain tidak pernah mengklaim hak cipta atau kepemilikan apa pun atas foto</b> yang ditautkan ke dalam galeri. Kami juga <b>tidak akan pernah menggunakan foto klien untuk materi promosi atau pelatihan AI</b> tanpa izin tertulis sebelumnya.
                </p>
              </section>

              <section>
                <h4 style={{ margin: '0 0 4px', fontSize: '14px', fontWeight: 800, color: '#0F172A' }}>
                  2. Tanggung Jawab Persetujuan Klien &amp; Data Anak
                </h4>
                <p style={{ margin: 0 }}>
                  Fotografer menyatakan dan menjamin bahwa setiap folder foto yang ditautkan ke Tandain telah memiliki izin yang sah dari klien terkait. Khusus untuk foto keluarga, acara sekolah, atau dokumentasi yang memuat <b>anak di bawah umur</b>, fotografer bertanggung jawab memastikan adanya persetujuan orang tua atau wali yang sah sebelum membagikan tautan galeri.
                </p>
              </section>

              <section>
                <h4 style={{ margin: '0 0 4px', fontSize: '14px', fontWeight: 800, color: '#0F172A' }}>
                  3. Perjanjian Pemrosesan Data (Klausul Prosesor)
                </h4>
                <p style={{ margin: 0 }}>
                  Tandain memproses daftar pilihan foto dan metadata proyek semata-mata untuk menjalankan fungsi galeri seleksi atas perintah fotografer, menjaga kerahasiaan akses basis data antar-studio, serta membantu fotografer memenuhi permintaan penghapusan data dari kliennya.
                </p>
              </section>

              <section>
                <h4 style={{ margin: '0 0 4px', fontSize: '14px', fontWeight: 800, color: '#0F172A' }}>
                  4. Status Layanan &amp; Cadangan Data (Backup)
                </h4>
                <p style={{ margin: 0 }}>
                  Tandain saat ini beroperasi dalam tahap akses awal. Fotografer wajib selalu menyimpan salinan cadangan (*backup*) file master foto dan daftar pilihan penting di perangkat sendiri. Layanan tidak boleh digunakan untuk konten ilegal, melanggar hak cipta, atau melanggar privasi pihak lain.
                </p>
              </section>
            </>
          )}

          {/* Contact Box */}
          <div
            style={{
              padding: '12px 14px',
              borderRadius: '12px',
              backgroundColor: '#EFF6FF',
              border: '1px solid #BFDBFE',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              flexWrap: 'wrap',
              gap: '10px',
            }}
          >
            <span style={{ fontSize: '12.5px', color: '#1E3A8A', fontWeight: 600 }}>
              Permintaan penghapusan data, privasi, atau pengaduan:
            </span>
            <a
              href="mailto:officialtandain@gmail.com?subject=Privasi%20%2F%20Penghapusan%20Data%20Tandain"
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                padding: '6px 12px',
                borderRadius: '999px',
                backgroundColor: '#FFFFFF',
                border: '1px solid #93C5FD',
                color: '#1D4ED8',
                fontSize: '12.5px',
                fontWeight: 700,
                textDecoration: 'none',
              }}
            >
              <Mail size={13} /> officialtandain@gmail.com
            </a>
          </div>
        </div>
      </div>
    </Modal>
  );
};
