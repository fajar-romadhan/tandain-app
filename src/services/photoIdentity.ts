import type { Photo, Project } from '../types';

/**
 * Mengidentifikasi nama file yang muncul lebih dari sekali dalam satu proyek
 * (mis. IMG_0001.jpg ada di dua subfolder/kamera berbeda).
 */
export const findDuplicatePhotoNames = (photos: Photo[]): Set<string> => {
  const counts = new Map<string, number>();
  for (const p of photos) {
    const key = p.name.toLowerCase();
    counts.set(key, (counts.get(key) || 0) + 1);
  }
  const dups = new Set<string>();
  for (const [key, count] of counts.entries()) {
    if (count > 1) dups.add(key);
  }
  return dups;
};

/**
 * Menentukan daftar objek Photo yang terpilih secara akurat:
 * - Jika proyek sudah memiliki selectedPhotoIds (Drive File ID unik dari migrasi 004),
 *   gunakan pencocokan eksak berbasis photo.id agar nama file kembar tidak tertukar.
 * - Jika proyek lama belum memiliki selectedPhotoIds (masih skema 003),
 *   gunakan selectedFileNames secara kompatibel mundur.
 */
export const resolveSelectedPhotos = (project: Project): Photo[] => {
  if (project.selectedPhotoIds && project.selectedPhotoIds.length > 0) {
    const idSet = new Set(project.selectedPhotoIds);
    return project.photos.filter((p) => idSet.has(p.id));
  }
  const nameSet = new Set(project.selectedFileNames);
  return project.photos.filter((p) => nameSet.has(p.name));
};

/**
 * Mengonversi daftar Drive File ID ke daftar nama file (untuk ekspor WA/TXT/RAW).
 */
export const deriveFileNamesFromIds = (photos: Photo[], photoIds: string[]): string[] => {
  const byId = new Map(photos.map((p) => [p.id, p.name]));
  const result: string[] = [];
  for (const id of photoIds) {
    const name = byId.get(id);
    if (name) result.push(name);
  }
  return result;
};
