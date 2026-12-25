import assert from 'node:assert/strict';
import {
  parsePhotoListFromText,
  matchLocalFilesFromList,
  indexSourceFilesFromList,
  matchFromSourceIndex,
} from '../src/services/rawMatcher.ts';
import { formatAsLightroomFilter } from '../src/services/exportList.ts';
import { findDuplicatePhotoNames, resolveSelectedPhotos } from '../src/services/photoIdentity.ts';

function fakeFile(name: string, relPath?: string, size = 25_000_000): File {
  const f = new File(['x'], name, { type: 'application/octet-stream' });
  Object.defineProperty(f, 'size', { value: size });
  Object.defineProperty(f, 'webkitRelativePath', { value: relPath || name });
  return f;
}

const tests: Array<{ name: string; run: () => void }> = [
  {
    name: '1. Tahun 2020-2035 tidak membuang nomor foto asli, tapi tahun bertanggal tetap diabaikan',
    run: () => {
      const text = `[14.20, 25/12/2026] Klien (25 Des 2026):
Foto pilihan tahun 2026 ini ya kak:
2019, 2024, 2025, 2036`;
      const res = parsePhotoListFromText(text);
      assert.deepEqual(res.tokens, ['2019', '2024', '2025', '2036']);
    },
  },
  {
    name: '2. Daftar nomor 08xx lintas baris & rentang 0812 - 0815 tidak dimakan regex nomor HP',
    run: () => {
      const text1 = `Nomor HP saya 0812-3456-7890
0812
0815
0820
0825`;
      const r1 = parsePhotoListFromText(text1);
      assert.deepEqual(r1.tokens, ['0812', '0815', '0820', '0825']);

      const r2 = parsePhotoListFromText('0812 - 0815');
      assert.deepEqual(r2.tokens, ['0812', '0813', '0814', '0815']);
    },
  },
  {
    name: '3. Prefix kamera berangka (R5_, R5A_, A7IV_, Z6_), prefix >8 huruf, & 7-8 digit',
    run: () => {
      const text = 'R5A_1102, A7IV_0123, R5_0456, Z6_0789, CAM1_0999, PREWEDDING_0123, P1010123, IMG_20260410_0123';
      const res = parsePhotoListFromText(text);
      assert.equal(res.tokens.length, 8);
      assert.ok(res.tokens.includes('R5A_1102'));
      assert.ok(res.tokens.includes('A7IV_0123'));
      assert.ok(res.tokens.includes('PREWEDDING_0123'));
      assert.ok(res.tokens.includes('P1010123'));
      assert.ok(res.tokens.includes('IMG_20260410_0123'));
    },
  },
  {
    name: '4. Nomor foto 3-digit di awal baris + titik (421. edit halus) tidak ikut terhapus',
    run: () => {
      const text = `1. IMG_4821
2. IMG_4822
421. edit halus ya kak
425. yang ini candid`;
      const res = parsePhotoListFromText(text);
      assert.deepEqual(res.tokens, ['IMG_4821', 'IMG_4822', '421', '425']);
    },
  },
  {
    name: '5. Rentang shorthand (IMG_4821-25), rentang berekstensi, & rentang prefix angka (R5_001 - R5_005)',
    run: () => {
      const r1 = parsePhotoListFromText('IMG_4821-25');
      assert.deepEqual(r1.tokens, ['IMG_4821', 'IMG_4822', 'IMG_4823', 'IMG_4824', 'IMG_4825']);

      const r2 = parsePhotoListFromText('IMG_4821.JPG - IMG_4825.JPG');
      assert.deepEqual(r2.tokens, ['IMG_4821', 'IMG_4822', 'IMG_4823', 'IMG_4824', 'IMG_4825']);

      const r3 = parsePhotoListFromText('R5_001 - R5_005');
      assert.deepEqual(r3.tokens, ['R5_001', 'R5_002', 'R5_003', 'R5_004', 'R5_005']);
    },
  },
  {
    name: '6. Nama file dengan spasi, kurung (1), dan titik ganda',
    run: () => {
      const text = 'DSC 0012.ARW\nIMG_4821 (1).JPG\n2026.05.12_IMG_4829.JPG';
      const res = parsePhotoListFromText(text);
      assert.equal(res.tokens.length, 3);
      assert.ok(res.tokens.includes('DSC 0012.ARW'));
      assert.ok(res.tokens.includes('IMG_4821 (1).JPG'));
      assert.ok(res.tokens.includes('2026.05.12_IMG_4821.JPG') || res.tokens.includes('2026.05.12_IMG_4829.JPG'));
    },
  },
  {
    name: '7. Pencocokan lintas prefix kamera (Canon _MG_ vs IMG_, Sony DSC0 vs DSC_, beda padding) & abaikan sampah macOS ._*.CR3',
    run: () => {
      const folder = [
        fakeFile('_MG_4821.CR3', 'SD1/_MG_4821.CR3'),
        fakeFile('._IMG_4821.CR3', 'SD1/._IMG_4821.CR3', 4096), // macOS AppleDouble junk!
        fakeFile('DSC04822.ARW', 'SD1/DSC04822.ARW'),
        fakeFile('IMG_0005.CR3', 'SD1/IMG_0005.CR3'),
        fakeFile('R5A_1102.CR3', 'SD1/R5A_1102.CR3'),
        fakeFile('IMG_2024.CR3', 'SD1/IMG_2024.CR3'),
      ];
      const tokens = ['IMG_4821.JPG', 'DSC_4822', 'IMG_005', 'R5A_1102', '2024'];
      const scan = matchLocalFilesFromList(folder, tokens, 'raw', { allowNumberSuffixMatch: true });
      assert.equal(scan.matched.length, 5);
      assert.equal(scan.missing.length, 0);
      assert.ok(scan.matched.every((m) => !m.name.startsWith('._')));
    },
  },
  {
    name: '8. Simulasi 25 foto lapangan campuran (tidak ada 2 foto hilang!)',
    run: () => {
      const waText = `[11.05, 25/12/2026] Pengantin: Kak ini 25 foto pilihan ya (WA saya 081299887766):
1. IMG_2020.JPG
2. IMG_2024.JPG
3. 2025
4. 2026
5. 0812
6. 0815
7. R5_0101 - R5_0105
8. A7IV_0201
9. A7IV_0202
10. PREWEDDING_0301
11. P1010401
12. IMG_4821-25
13. 421. yang ini dicerahkan
14. 422. edit kulit
15. DSC_0501
16. DSC_0502
17. IMG_0099 (1).JPG`;
      const parsed = parsePhotoListFromText(waText);
      assert.equal(parsed.tokens.length, 25, `Expected 25 tokens, got ${parsed.tokens.length}: ${JSON.stringify(parsed.tokens)}`);

      const mockFolder = [
        '_MG_2020.CR3', '_MG_2024.CR3', 'IMG_2025.CR3', 'IMG_2026.CR3',
        'DSC00812.ARW', 'DSC00815.ARW',
        'R5_0101.CR3', 'R5_0102.CR3', 'R5_0103.CR3', 'R5_0104.CR3', 'R5_0105.CR3',
        'A7IV_0201.ARW', 'A7IV_0202.ARW',
        'PREWEDDING_0301.NEF', 'P1010401.RW2',
        'IMG_4821.CR3', 'IMG_4822.CR3', 'IMG_4823.CR3', 'IMG_4824.CR3', 'IMG_4825.CR3',
        'IMG_0421.CR3', 'IMG_0422.CR3',
        'DSC00501.ARW', 'DSC00502.ARW',
        'IMG_0099.CR3',
        '._IMG_2024.CR3', // junk file should be ignored
      ].map((n) => fakeFile(n));

      const scan = matchLocalFilesFromList(mockFolder, parsed.tokens, 'raw', { allowNumberSuffixMatch: true });
      assert.equal(scan.matched.length, 25, `Expected 25 matched, got ${scan.matched.length}, missing=${JSON.stringify(scan.missing)}`);
      assert.equal(scan.missing.length, 0);
    },
  },
  {
    name: '9. Format Filter Lightroom 1-Baris menghapus ekstensi & duplikat',
    run: () => {
      const lr = formatAsLightroomFilter(['IMG_4821.CR3', 'IMG_4821.JPG', 'DSC04822.ARW', 'R5A_1102.CR3']);
      assert.equal(lr, 'IMG_4821, DSC04822, R5A_1102');
    },
  },
  {
    name: '10. Identitas foto Drive ID memisahkan 2 foto bernama kembar tanpa tertukar',
    run: () => {
      const photos = [
        { id: 'drive_id_camA', name: 'IMG_0001.jpg', url: 'u1' },
        { id: 'drive_id_camB', name: 'IMG_0001.jpg', url: 'u2' },
        { id: 'drive_id_other', name: 'IMG_0002.jpg', url: 'u3' },
      ];
      const dups = findDuplicatePhotoNames(photos);
      assert.equal(dups.size, 1);
      assert.ok(dups.has('img_0001.jpg'));

      const selectedById = resolveSelectedPhotos({
        photos,
        selectedFileNames: ['IMG_0001.jpg'],
        selectedPhotoIds: ['drive_id_camB'],
      } as any);
      assert.equal(selectedById.length, 1);
      assert.equal(selectedById[0].id, 'drive_id_camB');
    },
  },
  {
    name: '11. Format daftar berurut Ryan Eko (19. 6387) & auto-detect multi-kamera (ARW + CR3 + JPG) via SourceFolderIndex',
    run: () => {
      const list = `19.  6387
20.  6396
21.  6397
22.  IMG_6419`;
      const parsed = parsePhotoListFromText(list);
      assert.equal(parsed.tokens.length, 4);
      assert.deepEqual([...parsed.tokens].sort(), ['6387', '6396', '6397', 'IMG_6419']);

      const folder = [
        fakeFile('RYN06387.ARW', 'RAW/Sony/RYN06387.ARW'),
        fakeFile('RYN06396.ARW', 'RAW/Sony/RYN06396.ARW'),
        fakeFile('RYN16397.ARW', 'RAW/Sony/RYN16397.ARW'),
        fakeFile('_MG_6419.CR3', 'RAW/Canon/_MG_6419.CR3'),
        fakeFile('RYN06387.JPG', 'RAW/Preview/RYN06387.JPG'),
      ];
      const idx = indexSourceFilesFromList(folder);
      assert.equal(idx.folderName, 'RAW');
      assert.equal(idx.rawCount, 4);
      assert.equal(idx.jpgCount, 1);
      assert.equal(idx.extensionCounts[0].ext, 'ARW');
      assert.equal(idx.extensionCounts[0].count, 3);

      const scan = matchFromSourceIndex(idx, parsed.tokens, 'raw', { allowNumberSuffixMatch: true });
      assert.equal(scan.matched.length, 4);
      assert.equal(scan.missing.length, 0);
    },
  },
  {
    name: '12. Multi-kamera penuh: Canon 5D4/1DX/CR3/CR2, Sony _DSC AdobeRGB, Nikon _DSC NEF, Fuji _DSF RAF, Lumix RW2/RAW, OM ORF/ORI, Leica RWL/DNG, Hasselblad 3FR, & suffix export Lightroom',
    run: () => {
      const wa = `1. 5D4_4821_preview.JPG
2. 1DX_0045.JPG
3. DSC04822-2.JPG
4. DSC_4823-Enhanced-NR.JPG
5. DSCF4824_web.JPG
6. P1010123.JPG
7. PA150124.JPG
8. L1000125.JPG
9. HBL_0999.JPG
10. 0A2B4829.HIF`;
      const parsed = parsePhotoListFromText(wa);
      assert.equal(parsed.tokens.length, 10, `Expected 10 tokens, got ${parsed.tokens.length}: ${JSON.stringify(parsed.tokens)}`);

      const folder = [
        fakeFile('5D4_4821.CR2', 'CamA_Canon/5D4_4821.CR2'),
        fakeFile('1DX_0045.CR3', 'CamA_Canon/1DX_0045.CR3'),
        fakeFile('_DSC4822.ARW', 'CamB_Sony_AdobeRGB/_DSC4822.ARW'),
        fakeFile('_DSC4823.NEF', 'CamC_Nikon_AdobeRGB/_DSC4823.NEF'),
        fakeFile('_DSF4824.RAF', 'CamD_Fuji_AdobeRGB/_DSF4824.RAF'),
        fakeFile('_1010123.RW2', 'CamE_Lumix/_1010123.RW2'),
        fakeFile('PA150124.ORI', 'CamF_OMSystem/PA150124.ORI'),
        fakeFile('_1000125.RWL', 'CamG_Leica/_1000125.RWL'),
        fakeFile('HBL_0999.3FR', 'CamH_Hasselblad/HBL_0999.3FR'),
        fakeFile('0A2B4829.CR3', 'CamA_Canon/0A2B4829.CR3'),
      ];
      const idx = indexSourceFilesFromList(folder);
      assert.equal(idx.rawCount, 10);

      // Even with suffix matching OFF, canonical prefix + export suffix normalization must match all 10!
      const scanExact = matchFromSourceIndex(idx, parsed.tokens, 'raw', { allowNumberSuffixMatch: false });
      assert.equal(
        scanExact.matched.length,
        10,
        `Expected 10 matched across all camera brands, got ${scanExact.matched.length}, missing=${JSON.stringify(scanExact.missing)}`,
      );
      assert.equal(scanExact.missing.length, 0);
    },
  },
];

let passed = 0;
for (const t of tests) {
  try {
    t.run();
    console.log(`PASS  ${t.name}`);
    passed++;
  } catch (err) {
    console.error(`FAIL  ${t.name}`);
    console.error(err);
    process.exitCode = 1;
  }
}

console.log(`\nSummary: ${passed}/${tests.length} edge-case tests passed.`);
