/**
 * Lê o corpo HTTP como texto e faz parse de JSON com tolerância a BOM e corpo vazio.
 * Evita "JSON Parse error: Unexpected character" quando a API devolve HTML ou ruído.
 */
export async function lerJsonResposta(res) {
  const text = await res.text();
  const limpo = String(text || '')
    .replace(/^\uFEFF/, '')
    .trim();
  if (!limpo) {
    return { okJson: true, status: res.status, data: {}, rawSnippet: '' };
  }
  try {
    return { okJson: true, status: res.status, data: JSON.parse(limpo), rawSnippet: '' };
  } catch {
    return {
      okJson: false,
      status: res.status,
      data: {},
      rawSnippet: limpo.slice(0, 240),
    };
  }
}
