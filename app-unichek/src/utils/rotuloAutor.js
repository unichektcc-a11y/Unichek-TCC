/** Rótulo legível para professor que publicou material ou correção. */
export function rotuloProfessor(nome) {
  const n = String(nome ?? '').trim();
  if (!n) return null;
  if (/^prof\.?\s/i.test(n)) return n;
  return `Prof. ${n}`;
}

export function textoPublicadoPor(nomeProfessor, { voce = false } = {}) {
  if (voce) return 'Publicado por você';
  const prof = rotuloProfessor(nomeProfessor);
  return prof ? `Publicado por ${prof}` : 'Publicado pelo professor';
}

export function textoCorrecaoPor(nomeProfessor) {
  const prof = rotuloProfessor(nomeProfessor);
  return prof ? `Correção publicada por ${prof}` : 'Correção publicada pelo professor';
}
