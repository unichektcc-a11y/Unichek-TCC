/**
 * Garante data URL ou http(s) para <Image> no React Native.
 * Alinhado a `normalizarImagemQuestaoDb` na API (PNG/JPEG/GIF/WebP a partir do base64).
 */
export function uriImagemQuestao(raw) {
  if (raw == null || raw === undefined) return null;
  const s = String(raw).trim().replace(/^\uFEFF/, '');
  if (!s) return null;
  if (/^https?:\/\//i.test(s)) return s;
  if (/^data:image\//i.test(s)) {
    const lo = s.toLowerCase();
    const marker = ';base64,';
    const idx = lo.indexOf(marker);
    if (idx !== -1) {
      const head = s.slice(0, idx + marker.length);
      const body = s.slice(idx + marker.length).replace(/\s+/g, '');
      return head + body;
    }
    return s.replace(/\s+/g, '');
  }
  const b64 = s.replace(/\s+/g, '');
  if (!/^[A-Za-z0-9+/=_-]+$/.test(b64)) return null;
  let mime = 'image/png';
  if (b64.startsWith('/9j/')) mime = 'image/jpeg';
  else if (b64.startsWith('iVBOR')) mime = 'image/png';
  else if (b64.startsWith('R0lGOD')) mime = 'image/gif';
  else if (b64.startsWith('UklGR')) mime = 'image/webp';
  return `data:${mime};base64,${b64}`;
}

/** Indica se a questão tem figura (lista leve com `tem_imagem` ou payload completo). */
export function temImagemQuestao(item) {
  if (!item) return false;
  if (item.tem_imagem === true || item.tem_imagem === 1) return true;
  const img = item.imagem;
  if (img == null || img === undefined) return false;
  if (typeof img === 'object') return false;
  return String(img).trim().length > 0;
}
