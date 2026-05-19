/**
 * Leitura assistida por visão (Google Gemini) para cartão-resposta OMR UniCheck.
 * Por padrão roda em toda análise/registro (com chave configurada); use OMR_IA_SOMENTE_FALLBACK=1 para modo antigo.
 */
const sharp = require('sharp');

const LETRAS = ['A', 'B', 'C', 'D', 'E'];

function omrAiHabilitado() {
    const key = String(process.env.GEMINI_API_KEY || '').trim();
    if (!key) return false;
    const off = String(process.env.OMR_IA_DESATIVADO || '').trim();
    return off !== '1' && off.toLowerCase() !== 'true';
}

function modeloGemini() {
    return String(process.env.OMR_IA_MODELO || 'gemini-2.0-flash').trim() || 'gemini-2.0-flash';
}

/** true = só chama IA quando o scanner OMR tiver baixa confiança (comportamento legado). */
function omrIaSomenteFallback() {
    return String(process.env.OMR_IA_SOMENTE_FALLBACK || '').trim() === '1';
}

/** Limiar: abaixo disso dispara IA no modo somente-fallback. */
function limiarConfiancaFallback() {
    const v = Number(process.env.OMR_IA_LIMIAR_CONFIANCA);
    return Number.isFinite(v) && v > 0 && v <= 1 ? v : 0.85;
}

function deveUsarIaPorConfiancaOmr(questoes, totalQuestoes) {
    const n = totalQuestoes || questoes?.length || 0;
    if (!n) return false;
    const confiaveis = questoes.filter(
        (q) => q.certeza && q.leitura && q.leitura !== '?' && !q.alerta_multi_marca,
    ).length;
    const ratio = confiaveis / n;
    if (ratio < limiarConfiancaFallback()) return true;
    return questoes.some((q) => !q.certeza || q.leitura === '?' || q.alerta_multi_marca);
}

/**
 * @param {Array<{ certeza?: boolean, leitura?: string, alerta_multi_marca?: boolean }>} questoes
 * @param {number} totalQuestoes
 * @param {{ forcar?: boolean }} [opts]
 */
function deveUsarFallbackIa(questoes, totalQuestoes, opts = {}) {
    if (!omrAiHabilitado()) return false;
    if (opts.forcar) return true;
    if (omrIaSomenteFallback()) {
        return deveUsarIaPorConfiancaOmr(questoes, totalQuestoes);
    }
    return true;
}

function parseJsonLeiturasDoTexto(texto) {
    const raw = String(texto || '').trim();
    if (!raw) return null;
    const fence = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
    const candidato = fence ? fence[1].trim() : raw;
    const start = candidato.indexOf('[');
    const end = candidato.lastIndexOf(']');
    if (start === -1 || end <= start) return null;
    try {
        const arr = JSON.parse(candidato.slice(start, end + 1));
        return Array.isArray(arr) ? arr : null;
    } catch {
        return null;
    }
}

function normalizarLeituraIa(v) {
    const ch = String(v ?? '?')
        .trim()
        .toUpperCase()
        .charAt(0);
    if (ch === '?' || ch === '') return '?';
    return LETRAS.includes(ch) ? ch : '?';
}

/**
 * Reduz imagem para envio à API (menor latência/custo).
 * @returns {Promise<{ mimeType: string, base64: string }>}
 */
async function prepararImagemParaGemini(imageBuffer, previewDataUrl) {
    const url = String(previewDataUrl || '').trim();
    if (url && /^data:image\//i.test(url)) {
        const m = url.match(/^data:(image\/[a-z0-9+.-]+);base64,(.+)$/i);
        if (m && m[2].length > 100) {
            const buf = Buffer.from(m[2].replace(/\s/g, ''), 'base64');
            const out = await sharp(buf)
                .jpeg({ quality: 82, mozjpeg: true })
                .resize({ width: 1280, height: 1280, fit: 'inside', withoutEnlargement: true })
                .toBuffer();
            return { mimeType: 'image/jpeg', base64: out.toString('base64') };
        }
    }
    const out = await sharp(imageBuffer)
        .rotate()
        .jpeg({ quality: 82, mozjpeg: true })
        .resize({ width: 1280, height: 1280, fit: 'inside', withoutEnlargement: true })
        .toBuffer();
    return { mimeType: 'image/jpeg', base64: out.toString('base64') };
}

/**
 * @param {Buffer} imageBuffer
 * @param {number} numQuestoes
 * @param {string|null} previewDataUrl
 * @returns {Promise<{ ok: true, leituras: Array<{ ordem: number, leitura: string }>, modelo: string } | { ok: false, erro: string }>}
 */
async function lerMarcacoesGabaritoComGemini(imageBuffer, numQuestoes, previewDataUrl) {
    const key = String(process.env.GEMINI_API_KEY || '').trim();
    if (!key) {
        return { ok: false, erro: 'GEMINI_API_KEY não configurada no servidor.' };
    }
    const n = Math.max(1, Math.min(Number(numQuestoes) || 10, 120));
    let img;
    try {
        img = await prepararImagemParaGemini(imageBuffer, previewDataUrl);
    } catch (e) {
        return { ok: false, erro: e.message || 'Falha ao preparar imagem.' };
    }

    const prompt = `Você analisa fotos de cartão-resposta (gabarito) de prova objetiva no padrão brasileiro.
A folha tem uma tabela com ${n} questões numeradas (1 a ${n}). Cada linha tem 5 bolhas: A, B, C, D, E.
Identifique qual alternativa está marcada em cada questão (bolha preenchida com caneta).
Se não houver marca clara, use "?" para essa questão.

Responda APENAS com um array JSON válido, sem texto antes ou depois, no formato:
[{"ordem":1,"leitura":"A"},{"ordem":2,"leitura":"C"}, ...]
Use exatamente ${n} objetos, ordem de 1 a ${n}. leitura deve ser uma letra A, B, C, D, E ou "?".`;

    const modelo = modeloGemini();
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(modelo)}:generateContent?key=${encodeURIComponent(key)}`;

    const body = {
        contents: [
            {
                parts: [
                    { text: prompt },
                    {
                        inline_data: {
                            mime_type: img.mimeType,
                            data: img.base64,
                        },
                    },
                ],
            },
        ],
        generationConfig: {
            temperature: 0.1,
            maxOutputTokens: 4096,
            responseMimeType: 'application/json',
        },
    };

    let res;
    try {
        res = await fetch(url, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(body),
        });
    } catch (e) {
        return { ok: false, erro: e.message || 'Falha de rede ao chamar Gemini.' };
    }

    const rawText = await res.text();
    let data;
    try {
        data = rawText ? JSON.parse(rawText) : {};
    } catch {
        return { ok: false, erro: `Resposta inválida da IA (HTTP ${res.status}).` };
    }

    if (!res.ok) {
        const msg = data?.error?.message || rawText.slice(0, 200) || `HTTP ${res.status}`;
        return { ok: false, erro: msg };
    }

    const parts = data?.candidates?.[0]?.content?.parts || [];
    const texto = parts.map((p) => p.text || '').join('').trim();
    let arr = parseJsonLeiturasDoTexto(texto);
    if (!arr && texto.startsWith('{')) {
        try {
            const obj = JSON.parse(texto);
            if (Array.isArray(obj.leituras)) arr = obj.leituras;
            else if (Array.isArray(obj.questoes)) arr = obj.questoes;
        } catch {
            /* ignore */
        }
    }
    if (!arr?.length) {
        return { ok: false, erro: 'A IA não devolveu leituras em JSON válido.' };
    }

    const mapa = new Map();
    arr.forEach((row) => {
        const ord = parseInt(row?.ordem ?? row?.numero ?? row?.q, 10);
        if (!Number.isFinite(ord) || ord < 1 || ord > n) return;
        mapa.set(ord, normalizarLeituraIa(row.leitura ?? row.resposta ?? row.marcada));
    });

    const leituras = [];
    for (let i = 1; i <= n; i++) {
        leituras.push({ ordem: i, leitura: mapa.get(i) ?? '?' });
    }

    return { ok: true, leituras, modelo };
}

/**
 * Funde leituras da IA nas questões OMR (só onde OMR era incerto, salvo forcarTodas).
 * @param {object[]} questoes
 * @param {Array<{ ordem: number, leitura: string }>} leiturasIa
 * @param {boolean} [forcarTodas]
 */
function fundirLeituraIaNasQuestoes(questoes, leiturasIa, forcarTodas = false) {
    const mapa = new Map(leiturasIa.map((r) => [Number(r.ordem), normalizarLeituraIa(r.leitura)]));
    let alteradas = 0;
    const out = questoes.map((q) => {
        const ord = Number(q.ordem);
        const ia = mapa.get(ord);
        if (ia === undefined) return q;
        const omrIncerto =
            !q.certeza || q.leitura === '?' || q.alerta_multi_marca || forcarTodas;
        if (!omrIncerto && !forcarTodas) return q;
        const gab = String(q.gabarito || '').toUpperCase().charAt(0);
        const leituraValida = ia !== '?' && LETRAS.includes(ia);
        const acertou = leituraValida && ia === gab;
        alteradas += 1;
        return {
            ...q,
            leitura: ia,
            leitura_omr_original: q.leitura,
            certeza: true,
            acertou,
            alerta_multi_marca: false,
            leitura_ia: true,
        };
    });
    return { questoes: out, questoes_ajustadas_ia: alteradas };
}

function recalcularMetricasOmr(questoes, avisoUso) {
    const n = questoes.length;
    const acertos = questoes.filter((q) => q.acertou).length;
    const confiaveis = questoes.filter((q) => q.certeza && q.leitura && q.leitura !== '?');
    const totalConfiaveis = confiaveis.length;
    const acertosConfiaveis = confiaveis.filter((q) => q.acertou).length;
    const notaZeroDez = n > 0 ? Math.round((acertos / n) * 1000) / 100 : 0;
    const notaConfiavelZeroDez =
        totalConfiaveis > 0 ? Math.round((acertosConfiaveis / totalConfiaveis) * 1000) / 100 : null;
    const semLeitura = questoes.filter((q) => q.leitura === '?' && !q.alerta_multi_marca).length;
    const questoesMultiMarca = questoes.filter((q) => q.alerta_multi_marca).length;
    const mensagem =
        totalConfiaveis === 0
            ? `${avisoUso} Nenhuma questão com leitura confiável nesta foto — tente outro enquadramento ou mais luz.`
            : totalConfiaveis < n
              ? `${avisoUso} Nota confiável só sobre ${totalConfiaveis}/${n} questão(ões) com leitura segura (${acertosConfiaveis} acerto(s) nesse subconjunto).`
              : `${avisoUso} Todas as ${n} questões com leitura confiável: ${acertosConfiaveis} acerto(s). Nota (0–10) sobre leituras confiáveis: ${notaConfiavelZeroDez}.`;
    return {
        acertos,
        nota_zero_dez: notaZeroDez,
        total_leituras_confiaveis: totalConfiaveis,
        acertos_leituras_confiaveis: acertosConfiaveis,
        nota_confiavel_zero_dez: notaConfiavelZeroDez,
        questoes_sem_marca_detectada: semLeitura,
        questoes_multi_marca: questoesMultiMarca,
        mensagem,
    };
}

/**
 * @param {object} body — payload OMR já montado
 * @param {Buffer} imageBuffer
 * @param {{ forcar?: boolean, previewDataUrl?: string|null }} opts
 */
async function aplicarFallbackIaNoPayloadOmr(body, imageBuffer, opts = {}) {
    if (!body?.questoes?.length) return body;
    const n = body.total_questoes || body.questoes.length;
    const usar =
        opts.usar_ia !== false && deveUsarFallbackIa(body.questoes, n, { forcar: opts.forcar });
    if (!usar) {
        return { ...body, leitura_ia_disponivel: omrAiHabilitado(), leitura_ia_aplicada: false };
    }

    const preview =
        opts.previewDataUrl ||
        body.omr_preview?.retificado?.imagem ||
        body.omr_preview?.entrada?.imagem ||
        null;

    const ia = await lerMarcacoesGabaritoComGemini(imageBuffer, n, preview);
    if (!ia.ok) {
        return {
            ...body,
            leitura_ia_disponivel: true,
            leitura_ia_aplicada: false,
            leitura_ia_erro: ia.erro,
        };
    }

    const modoFallback = omrIaSomenteFallback();
    const forcarTodas =
        !modoFallback ||
        opts.forcar === true ||
        totalConfiaveisRatio(body.questoes) < 0.01;
    const { questoes, questoes_ajustadas_ia } = fundirLeituraIaNasQuestoes(
        body.questoes,
        ia.leituras,
        forcarTodas,
    );

    const avisoUso = body.aviso_uso || '';
    const avisoIa = modoFallback
        ? ' Leitura assistida por IA (Gemini) nas questões com baixa confiança do scanner — confira antes de publicar.'
        : ' Leitura por IA (Gemini) em todas as questões — confira antes de publicar.';
    const metricas = recalcularMetricasOmr(questoes, avisoUso + avisoIa);

    return {
        ...body,
        ...metricas,
        questoes,
        aviso_uso: avisoUso + avisoIa,
        leitura_ia_disponivel: true,
        leitura_ia_aplicada: questoes_ajustadas_ia > 0,
        leitura_ia_modo: modoFallback ? 'fallback' : 'sempre',
        leitura_ia_modelo: ia.modelo,
        leitura_ia_questoes_ajustadas: questoes_ajustadas_ia,
        mensagem:
            questoes_ajustadas_ia > 0
                ? modoFallback
                    ? `${metricas.mensagem} IA revisou ${questoes_ajustadas_ia} questão(ões) incertas.`
                    : `${metricas.mensagem} Leitura final pela IA (${questoes_ajustadas_ia} questão(ões)).`
                : metricas.mensagem,
    };
}

function totalConfiaveisRatio(questoes) {
    const n = questoes?.length || 0;
    if (!n) return 0;
    const c = questoes.filter((q) => q.certeza && q.leitura && q.leitura !== '?').length;
    return c / n;
}

function extrairOpcoesIaDoRequest(req) {
    const b = req.body && typeof req.body === 'object' ? req.body : {};
    const q = req.query || {};
    const raw = b.usar_ia ?? b.usarIa ?? q.usar_ia ?? q.usarIa;
    if (raw === false || raw === 'false' || raw === '0') return { usar_ia: false };
    const forcar = b.forcar_ia === true || b.forcar_ia === 'true' || b.forcar_ia === '1';
    if (raw === true || raw === 'true' || raw === '1') return { usar_ia: true, forcar };
    return { usar_ia: true, forcar };
}

module.exports = {
    omrAiHabilitado,
    deveUsarFallbackIa,
    lerMarcacoesGabaritoComGemini,
    fundirLeituraIaNasQuestoes,
    recalcularMetricasOmr,
    aplicarFallbackIaNoPayloadOmr,
    extrairOpcoesIaDoRequest,
};
