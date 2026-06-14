import * as FileSystem from 'expo-file-system/legacy';

/** Remove caracteres inválidos em nomes de arquivo (Windows/Android/iOS). */
export function sanitizarNomeArquivo(nome) {
  const n = String(nome || 'documento')
    .replace(/[\\/:*?"<>|]/g, '_')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, 180);
  return n || 'documento';
}

export function nomePdfProva(titulo) {
  return `${sanitizarNomeArquivo(titulo || 'Prova')}.pdf`;
}

export function nomePdfGabaritoAluno(tituloProva, nomeAluno) {
  const prova = sanitizarNomeArquivo(tituloProva || 'Prova');
  const aluno = sanitizarNomeArquivo(nomeAluno || 'Aluno');
  return `Gabarito ${prova} - ${aluno}.pdf`;
}

/** Copia o PDF gerado pelo expo-print para um caminho com nome amigável. */
export async function prepararPdfParaCompartilhar(uriOrigem, nomeArquivo) {
  if (!uriOrigem) return uriOrigem;
  const cacheDir = FileSystem.cacheDirectory;
  if (!cacheDir) return uriOrigem;

  const nome = String(nomeArquivo || 'documento.pdf').endsWith('.pdf')
    ? sanitizarNomeArquivo(String(nomeArquivo).replace(/\.pdf$/i, '')) + '.pdf'
    : `${sanitizarNomeArquivo(nomeArquivo)}.pdf`;

  const dest = `${cacheDir}${nome}`;

  try {
    const info = await FileSystem.getInfoAsync(dest);
    if (info.exists) {
      await FileSystem.deleteAsync(dest, { idempotent: true });
    }
  } catch {
    /* ignore */
  }

  await FileSystem.copyAsync({ from: uriOrigem, to: dest });
  return dest;
}
