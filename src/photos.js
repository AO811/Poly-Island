// Wildlife photos, kept in the browser apart from the main save (pictures are big):
// { kind: [{ image (JPEG data URL), when (ms) }] }, newest first, a few per kind.

const KEY = 'poly-isles-photos';
export const PHOTOS_PER_KIND = 3;

export function loadPhotos() {
  try {
    const data = JSON.parse(localStorage.getItem(KEY) ?? '{}');
    return data && typeof data === 'object' ? data : {};
  } catch {
    return {};
  }
}

// Returns { first, saved }: first photo of this kind; saved false if storage is full.
export function addPhoto(kind, image, when = Date.now()) {
  const all = loadPhotos();
  const list = Array.isArray(all[kind]) ? all[kind] : [];
  all[kind] = [{ image, when }, ...list].slice(0, PHOTOS_PER_KIND);
  try {
    localStorage.setItem(KEY, JSON.stringify(all));
    return { first: list.length === 0, saved: true };
  } catch {
    return { first: list.length === 0, saved: false };
  }
}
