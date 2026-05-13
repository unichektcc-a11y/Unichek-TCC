/**
 * OMR experimental UniCheck — fluxo análogo a leitores de cartão-resposta (unwrap → grade → ROI → decisão):
 * homografia por fiduciais; coluna “Q.” calibrada; tinta no miolo; Otsu por linha; fusão de pistas.
 * Exceção estilo software comercial: duas alternativas muito escuras → "?" + alerta_multi_marca (evita chute).
 */
const sharp = require('sharp');

const LETRAS = ['A', 'B', 'C', 'D', 'E'];

/**
 * Borda preta da bolha vazia baixa o "mínimo" e o percentil em todas as colunas → falso positivo.
 * Estratégia: amostra só o miolo da bolha + tinta = mistura média / percentil escuro + decisão relativa à mediana da linha.
 */
const PESO_MEDIA_INK = 0.55;
const PESO_PERC_INK = 0.45;
/** Fração inferior do histograma (mais escuros) para estimar “tinta” sem um único pixel. */
const FRAC_PERC_ESCURO = 0.12;

/** Pico de tinta acima da mediana da linha para aceitar que existe marca. */
const PEAK_RELATIVO_MIN = 3.0;
/** Diferença entre 1ª e 2ª coluna (acima da mediana). */
const GAP_RELATIVO_MIN = 2.0;
/** Espalhamento absoluto entre colunas (evita “chute” quando todas iguais). */
const SPREAD_INK_MIN = 4.0;
/** Tinta absoluta na coluna escolhida (255 − média aprox.). */
const INK_ABS_MIN = 6;

/** Regra “coluna mais intensa”: diferença de tinta entre 1ª e 2ª coluna (escala ~ mesma de `ink`). */
const MAX_INT_COL_GAP_MIN = 1.65;
/** Tinta mínima na coluna vencedora (argmax). */
const MAX_INT_COL_INK_MIN = 5.2;
/** max(ink) − min(ink) na linha — todas parecidas → sem marca clara. */
const MAX_INT_COL_SPREAD_MIN = 2.6;

/** Duas bolhas com tinta alta e parecida → tratar como múltipla marcação (exceção para revisão humana). */
const MULTI_INK_TOP_MIN = 6.2;
const MULTI_INK_SEGUNDO_MIN = 5.4;
const MULTI_INK_RATIO12 = 0.9;
const MULTI_FRAC_TOP_MIN = 0.055;
const MULTI_FRAC_SEG_MIN = 0.034;
const MULTI_FRAC_RATIO12 = 0.8;

/**
 * Limite do maior lado ao carregar a imagem (largura ou altura).
 * Valores baixos aceleram mas somem traço fino / ponto no miolo da bolha — subir melhora leitura em fotos boas.
 */
const MAX_LADO_OMR_CAPA = 2048;
const MAX_LADO_OMR_LINHA_DEMO = 1280;

/** Vista retificada para leitura — poucos pixels por bolha borram o warp; manter proporção ~1,88:1. */
const OUT_W = 1920;
const OUT_H = 1020;

/** Frações na imagem retificada (tabelas ocupam quase toda a largura). */
const RECT_LEFT_X0 = 0.03;
const RECT_LEFT_X1 = 0.47;
const RECT_RIGHT_X0 = 0.53;
const RECT_RIGHT_X1 = 0.97;
const RECT_Y0 = 0.07;
const RECT_Y1 = 0.94;

/** Miolo da bolha (evita contorno circular impresso). Frações dentro da célula A–E. */
const CORE_X0 = 0.38;
const CORE_X1 = 0.62;
const CORE_Y0 = 0.3;
const CORE_Y1 = 0.7;

/**
 * Fração da largura do painel (uma tabela) reservada à coluna "Q." antes de A–E.
 * Na capa HTML `td.qnum` é ~42px fixos — em % da tabela costuma ser ~10–14%; 0.165 deslocava as bolhas.
 */
const QNUM_FRAC_PANEL_DEFAULT = 0.095;
/** Candidatos na auto-calibração — incluir frações menores evita “puxar” A–E para a direita (leitura fantasma em B). */
const QNUM_FRAC_SWEEP = [0.055, 0.068, 0.08, 0.092, 0.105, 0.118, 0.132, 0.148, 0.165];
/** Recorte vertical dentro de cada faixa de linha (menos = mais miolo da célula, menos borda). */
const ROW_PAD_DEFAULT = 0.074;

// --- Pré-processamento -------------------------------------------------------

async function carregarGreyNormalizado(imageBuffer, maxLado) {
    const { data, info } = await sharp(imageBuffer)
        .rotate()
        .resize({
            width: maxLado,
            height: maxLado,
            fit: 'inside',
            withoutEnlargement: false,
            kernel: sharp.kernel.lanczos3,
        })
        .greyscale()
        .normalize()
        .raw()
        .toBuffer({ resolveWithObject: true });
    return { data, w: info.width, h: info.height };
}

/** Cinza linear (sem normalize) — fotos com boa luz preservam contraste marca vs papel; normalize pode “aplainar” demais. */
async function carregarGreyLinear(imageBuffer, maxLado) {
    const { data, info } = await sharp(imageBuffer)
        .rotate()
        .resize({
            width: maxLado,
            height: maxLado,
            fit: 'inside',
            withoutEnlargement: false,
            kernel: sharp.kernel.lanczos3,
        })
        .greyscale()
        .raw()
        .toBuffer({ resolveWithObject: true });
    return { data, w: info.width, h: info.height };
}

/** Preview entrada (JSON menor). */
const OMR_PREVIEW_JPEG_MAX_LADO = 820;
const OMR_PREVIEW_JPEG_QUALITY = 80;
/** Preview da vista retificada: mais pixels para bater com o que o olho vê na leitura. */
const OMR_PREVIEW_RETIFICADO_MAX_LADO = 1180;
const OMR_PREVIEW_RETIFICADO_QUALITY = 90;

/**
 * @param {Buffer} greyBuffer raw 1 canal, w×h
 * @param {string} titulo
 * @param {{ maxPreviewLado?: number, quality?: number }} [opts]
 * @returns {Promise<{ titulo: string, imagem: string, pixels_processados: { largura: number, altura: number }, pixels_preview: { largura: number, altura: number } }>}
 */
async function cinzaRawParaPreviewJpeg(greyBuffer, w, h, titulo, opts = {}) {
    const maxSide = opts.maxPreviewLado ?? OMR_PREVIEW_JPEG_MAX_LADO;
    const quality = opts.quality ?? OMR_PREVIEW_JPEG_QUALITY;
    const jpeg = await sharp(Buffer.from(greyBuffer), { raw: { width: w, height: h, channels: 1 } })
        .resize({
            width: maxSide,
            height: maxSide,
            fit: 'inside',
            withoutEnlargement: true,
            kernel: sharp.kernel.lanczos3,
        })
        .jpeg({ quality, mozjpeg: true })
        .toBuffer();
    const meta = await sharp(jpeg).metadata();
    return {
        titulo,
        imagem: `data:image/jpeg;base64,${jpeg.toString('base64')}`,
        pixels_processados: { largura: w, altura: h },
        pixels_preview: { largura: meta.width || 0, altura: meta.height || 0 },
    };
}

function otsuThreshold(data, w, h) {
    const hist = new Array(256).fill(0);
    const n = w * h;
    for (let i = 0; i < n; i++) hist[data[i]]++;
    let sum = 0;
    for (let i = 0; i < 256; i++) sum += i * hist[i];
    let sumB = 0;
    let wB = 0;
    let maxVar = 0;
    let threshold = 127;
    for (let t = 0; t < 256; t++) {
        wB += hist[t];
        if (wB === 0) continue;
        const wF = n - wB;
        if (wF === 0) break;
        sumB += t * hist[t];
        const mB = sumB / wB;
        const mF = (sum - sumB) / wF;
        const between = wB * wF * (mB - mF) * (mB - mF);
        if (between > maxVar) {
            maxVar = between;
            threshold = t;
        }
    }
    return threshold;
}

function histogramRoiGray(data, w, x0, y0, x1, y1) {
    const hImg = Math.floor(data.length / w) || 0;
    const hist = new Uint32Array(256);
    const ix0 = Math.max(0, Math.floor(x0));
    const iy0 = Math.max(0, Math.floor(y0));
    const ix1 = Math.min(w, Math.ceil(x1));
    const iy1 = Math.min(hImg, Math.ceil(y1));
    let n = 0;
    for (let y = iy0; y < iy1; y++) {
        const row = y * w;
        for (let x = ix0; x < ix1; x++) {
            hist[data[row + x]]++;
            n++;
        }
    }
    return { hist, n };
}

function otsuFromHistogram(hist, n) {
    if (n <= 0) return 127;
    let sum = 0;
    for (let i = 0; i < 256; i++) sum += i * hist[i];
    let sumB = 0;
    let wB = 0;
    let maxVar = 0;
    let threshold = 127;
    for (let t = 0; t < 256; t++) {
        wB += hist[t];
        if (wB === 0) continue;
        const wF = n - wB;
        if (wF === 0) break;
        sumB += t * hist[t];
        const mB = sumB / wB;
        const mF = (sum - sumB) / wF;
        const between = wB * wF * (mB - mF) * (mB - mF);
        if (between > maxVar) {
            maxVar = between;
            threshold = t;
        }
    }
    return threshold;
}

function fractionBelowThr(data, w, x0, y0, x1, y1, thr) {
    const hImg = Math.floor(data.length / w) || 0;
    const ix0 = Math.max(0, Math.floor(x0));
    const iy0 = Math.max(0, Math.floor(y0));
    const ix1 = Math.min(w, Math.ceil(x1));
    const iy1 = Math.min(hImg, Math.ceil(y1));
    let dark = 0;
    let tot = 0;
    for (let y = iy0; y < iy1; y++) {
        const row = y * w;
        for (let x = ix0; x < ix1; x++) {
            tot++;
            if (data[row + x] < thr) dark++;
        }
    }
    return tot > 0 ? dark / tot : 0;
}

function bilinearSample(data, w, h, x, y) {
    if (x < 0 || y < 0 || x >= w - 1 || y >= h - 1) return 255;
    const x0 = Math.floor(x);
    const y0 = Math.floor(y);
    const x1 = x0 + 1;
    const y1 = y0 + 1;
    const fx = x - x0;
    const fy = y - y0;
    const i00 = data[y0 * w + x0];
    const i10 = data[y0 * w + x1];
    const i01 = data[y1 * w + x0];
    const i11 = data[y1 * w + x1];
    const a = i00 * (1 - fx) + i10 * fx;
    const b = i01 * (1 - fx) + i11 * fx;
    return a * (1 - fy) + b * fy;
}

/** Média de 4 amostras levemente deslocadas — reduz serrilhado do warp perspectivo. */
function bilinearSampleSuavizado(data, w, h, xs, ys) {
    const d = 0.28;
    return (
        bilinearSample(data, w, h, xs - d, ys - d) +
        bilinearSample(data, w, h, xs + d, ys - d) +
        bilinearSample(data, w, h, xs - d, ys + d) +
        bilinearSample(data, w, h, xs + d, ys + d)
    ) / 4;
}

// --- Álgebra: homografia 3×3 --------------------------------------------------

function solveLinear8(A, b) {
    const n = 8;
    const M = A.map((row, i) => [...row, b[i]]);
    for (let col = 0; col < n; col++) {
        let piv = col;
        let best = Math.abs(M[col][col]);
        for (let r = col + 1; r < n; r++) {
            const v = Math.abs(M[r][col]);
            if (v > best) {
                best = v;
                piv = r;
            }
        }
        if (best < 1e-10) return null;
        if (piv !== col) {
            const tmp = M[col];
            M[col] = M[piv];
            M[piv] = tmp;
        }
        const div = M[col][col];
        for (let c = col; c <= n; c++) M[col][c] /= div;
        for (let r = 0; r < n; r++) {
            if (r === col) continue;
            const f = M[r][col];
            if (Math.abs(f) < 1e-12) continue;
            for (let c = col; c <= n; c++) M[r][c] -= f * M[col][c];
        }
    }
    return M.map((row) => row[n]);
}

/**
 * H mapeia (sx,sy) homogêneo → (dx,dy) em coordenadas cartesianas (λ cancelado).
 * dst_i ≈ project(H * src_i_hom)
 */
function homographyFromFourPairs(src4, dst4) {
    const A = [];
    const b = [];
    for (let i = 0; i < 4; i++) {
        const { x, y } = src4[i];
        const { x: xp, y: yp } = dst4[i];
        A.push([x, y, 1, 0, 0, 0, -xp * x, -xp * y]);
        b.push(xp);
        A.push([0, 0, 0, x, y, 1, -yp * x, -yp * y]);
        b.push(yp);
    }
    const h8 = solveLinear8(A, b);
    if (!h8) return null;
    return [
        [h8[0], h8[1], h8[2]],
        [h8[3], h8[4], h8[5]],
        [h8[6], h8[7], 1],
    ];
}

function invert3x3(H) {
    const a = H[0][0];
    const b = H[0][1];
    const c = H[0][2];
    const d = H[1][0];
    const e = H[1][1];
    const f = H[1][2];
    const g = H[2][0];
    const h = H[2][1];
    const i = H[2][2];
    const A = e * i - f * h;
    const B = -(d * i - f * g);
    const C = d * h - e * g;
    const D = -(b * i - c * h);
    const E = a * i - c * g;
    const F = -(a * h - b * g);
    const G = b * f - c * e;
    const Hh = -(a * f - c * d);
    const I = a * e - b * d;
    const det = a * A + b * B + c * C;
    if (Math.abs(det) < 1e-12) return null;
    const invDet = 1 / det;
    return [
        [A * invDet, D * invDet, G * invDet],
        [B * invDet, E * invDet, Hh * invDet],
        [C * invDet, F * invDet, I * invDet],
    ];
}

function multiplyMatVec(H, x, y, z) {
    const r0 = H[0][0] * x + H[0][1] * y + H[0][2] * z;
    const r1 = H[1][0] * x + H[1][1] * y + H[1][2] * z;
    const r2 = H[2][0] * x + H[2][1] * y + H[2][2] * z;
    return [r0, r1, r2];
}

function warpPerspectiveGrey(src, sw, sh, H_inv, dw, dh) {
    const out = Buffer.alloc(dw * dh);
    for (let yo = 0; yo < dh; yo++) {
        for (let xo = 0; xo < dw; xo++) {
            const p = multiplyMatVec(H_inv, xo, yo, 1);
            const wz = p[2];
            if (Math.abs(wz) < 1e-8) {
                out[yo * dw + xo] = 255;
                continue;
            }
            const xs = p[0] / wz;
            const ys = p[1] / wz;
            let v = bilinearSampleSuavizado(src, sw, sh, xs, ys);
            if (v < 0) v = 0;
            if (v > 255) v = 255;
            out[yo * dw + xo] = Math.round(v);
        }
    }
    return out;
}

// --- Componentes conectados (binário) ----------------------------------------

function labelDarkComponents(binary, w, h) {
    const n = w * h;
    const labels = new Int32Array(n).fill(-1);
    const comps = [];
    let nextId = 0;
    const qx = new Int32Array(n);
    const qy = new Int32Array(n);

    for (let y = 0; y < h; y++) {
        const row = y * w;
        for (let x = 0; x < w; x++) {
            const idx = row + x;
            if (!binary[idx] || labels[idx] !== -1) continue;

            let qh = 0;
            let qt = 0;
            qx[qt] = x;
            qy[qt] = y;
            qt++;
            labels[idx] = nextId;
            let minX = x;
            let maxX = x;
            let minY = y;
            let maxY = y;
            let count = 0;

            while (qh < qt) {
                const cx = qx[qh];
                const cy = qy[qh];
                qh++;
                count++;
                if (cx < minX) minX = cx;
                if (cx > maxX) maxX = cx;
                if (cy < minY) minY = cy;
                if (cy > maxY) maxY = cy;

                for (let dy = -1; dy <= 1; dy++) {
                    for (let dx = -1; dx <= 1; dx++) {
                        if (dx === 0 && dy === 0) continue;
                        const nx = cx + dx;
                        const ny = cy + dy;
                        if (nx < 0 || nx >= w || ny < 0 || ny >= h) continue;
                        const ni = ny * w + nx;
                        if (!binary[ni] || labels[ni] !== -1) continue;
                        labels[ni] = nextId;
                        qx[qt] = nx;
                        qy[qt] = ny;
                        qt++;
                    }
                }
            }

            const bw = maxX - minX + 1;
            const bh = maxY - minY + 1;
            const area = bw * bh;
            const density = area > 0 ? count / area : 0;
            const cxm = (minX + maxX) / 2;
            const cym = (minY + maxY) / 2;
            comps.push({
                id: nextId,
                minX,
                maxX,
                minY,
                maxY,
                bw,
                bh,
                count,
                area,
                density,
                cx: cxm,
                cy: cym,
            });
            nextId++;
        }
    }
    return { comps, labels };
}

function areaQuadrilatero(p) {
    let a = 0;
    for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        a += p[i].x * p[j].y - p[j].x * p[i].y;
    }
    return Math.abs(a / 2);
}

function validarCantosFiducial(corners, w, h) {
    const minDim = Math.min(w, h);
    let minEdge = Infinity;
    for (let i = 0; i < 4; i++) {
        const j = (i + 1) % 4;
        const dx = corners[i].x - corners[j].x;
        const dy = corners[i].y - corners[j].y;
        const len = Math.hypot(dx, dy);
        if (len < minEdge) minEdge = len;
    }
    const area = areaQuadrilatero(corners);
    if (minEdge < minDim * 0.12) return false;
    if (area < w * h * 0.08) return false;
    if (area > w * h * 0.55) return false;
    return true;
}

function acumularCinzaPorComponente(dataGrey, labels, w, h, compCount) {
    const sumG = new Float64Array(compCount);
    const cnt = new Float64Array(compCount);
    for (let i = 0; i < w * h; i++) {
        const lab = labels[i];
        if (lab < 0) continue;
        sumG[lab] += dataGrey[i];
        cnt[lab] += 1;
    }
    return { sumG, cnt };
}

function filtrarCandidatosFiducial(comps, sumG, cnt, w, h) {
    const minDim = Math.min(w, h);
    const minSide = Math.max(3, minDim * 0.012);
    const maxSide = minDim * 0.14;
    const minArea = 35;
    const maxArea = Math.min(w * h * 0.004, 9000);
    const out = [];
    for (const c of comps) {
        if (c.count < minArea || c.area > maxArea) continue;
        if (c.bw < minSide || c.bh < minSide || c.bw > maxSide || c.bh > maxSide) continue;
        const ar = c.bw / Math.max(1, c.bh);
        if (ar < 0.55 || ar > 1.85) continue;
        if (c.density < 0.38) continue;
        const meanG = cnt[c.id] > 0 ? sumG[c.id] / cnt[c.id] : 255;
        if (meanG > 118) continue;
        out.push({ ...c, meanGrey: meanG });
    }
    return out;
}

function escolherQuatroCantos(cands, w, h) {
    if (cands.length < 4) return null;

    const cxAll = cands.reduce((s, c) => s + c.cx, 0) / cands.length;
    const cyAll = cands.reduce((s, c) => s + c.cy, 0) / cands.length;

    function melhor(pool, scoreFn) {
        let best = null;
        let bestS = Infinity;
        for (const c of pool) {
            const s = scoreFn(c);
            if (s < bestS) {
                bestS = s;
                best = c;
            }
        }
        return best;
    }

    const tlP = melhor(
        cands.filter((c) => c.cx <= cxAll && c.cy <= cyAll),
        (c) => c.cx + c.cy,
    );
    const trP = melhor(
        cands.filter((c) => c.cx >= cxAll && c.cy <= cyAll),
        (c) => -c.cx + c.cy,
    );
    const brP = melhor(
        cands.filter((c) => c.cx >= cxAll && c.cy >= cyAll),
        (c) => -c.cx - c.cy,
    );
    const blP = melhor(
        cands.filter((c) => c.cx <= cxAll && c.cy >= cyAll),
        (c) => c.cx - c.cy,
    );

    const picked = [tlP, trP, brP, blP];
    if (picked.some((p) => !p)) {
        const byCorner = (cornerScore) => {
            let b = null;
            let bs = Infinity;
            for (const c of cands) {
                const s = cornerScore(c);
                if (s < bs) {
                    bs = s;
                    b = c;
                }
            }
            return b;
        };
        const tl2 = byCorner((c) => c.cx * c.cx + c.cy * c.cy);
        const tr2 = byCorner((c) => (w - c.cx) * (w - c.cx) + c.cy * c.cy);
        const br2 = byCorner((c) => (w - c.cx) * (w - c.cx) + (h - c.cy) * (h - c.cy));
        const bl2 = byCorner((c) => c.cx * c.cx + (h - c.cy) * (h - c.cy));
        if (!tl2 || !tr2 || !br2 || !bl2) return null;
        const ids = new Set([tl2.id, tr2.id, br2.id, bl2.id]);
        if (ids.size < 4) return null;
        return [
            { x: tl2.cx, y: tl2.cy },
            { x: tr2.cx, y: tr2.cy },
            { x: br2.cx, y: br2.cy },
            { x: bl2.cx, y: bl2.cy },
        ];
    }

    const ids = new Set(picked.map((p) => p.id));
    if (ids.size < 4) return null;

    return [
        { x: tlP.cx, y: tlP.cy },
        { x: trP.cx, y: trP.cy },
        { x: brP.cx, y: brP.cy },
        { x: blP.cx, y: blP.cy },
    ];
}

function tentarHomografia(dataGrey, w, h) {
    const thr = otsuThreshold(dataGrey, w, h);
    const binary = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) binary[i] = dataGrey[i] < thr ? 1 : 0;

    const { comps, labels } = labelDarkComponents(binary, w, h);
    const { sumG, cnt } = acumularCinzaPorComponente(dataGrey, labels, w, h, comps.length);
    const cands = filtrarCandidatosFiducial(comps, sumG, cnt, w, h);
    const corners = escolherQuatroCantos(cands, w, h);
    if (!corners) return null;
    if (!validarCantosFiducial(corners, w, h)) return null;

    const src4 = corners;
    const dst4 = [
        { x: 0, y: 0 },
        { x: OUT_W - 1, y: 0 },
        { x: OUT_W - 1, y: OUT_H - 1 },
        { x: 0, y: OUT_H - 1 },
    ];

    const H = homographyFromFourPairs(src4, dst4);
    if (!H) return null;
    const Hinv = invert3x3(H);
    if (!Hinv) return null;

    const warped = warpPerspectiveGrey(dataGrey, w, h, Hinv, OUT_W, OUT_H);
    return { warped, w: OUT_W, h: OUT_H, H, corners };
}

function valorPercentilEscuro(hist, n, frac) {
    const target = Math.max(1, Math.floor(n * frac));
    let cum = 0;
    for (let v = 0; v < 256; v++) {
        cum += hist[v];
        if (cum >= target) return v;
    }
    return 255;
}

function mediana5(a, b, c, d, e) {
    const arr = [a, b, c, d, e].sort((x, y) => x - y);
    return arr[2];
}

function inkPorColuna(statsArr) {
    return statsArr.map(
        (s) => PESO_MEDIA_INK * (255 - s.mean) + PESO_PERC_INK * (255 - s.pEsc),
    );
}

function haMultiMarcaInkOuFrac(ink, frac) {
    const inkS = [...ink].sort((a, b) => b - a);
    if (
        inkS[0] >= MULTI_INK_TOP_MIN &&
        inkS[1] >= MULTI_INK_SEGUNDO_MIN &&
        inkS[1] >= inkS[0] * MULTI_INK_RATIO12
    ) {
        return true;
    }
    const fS = [...frac].sort((a, b) => b - a);
    if (
        fS[0] >= MULTI_FRAC_TOP_MIN &&
        fS[1] >= MULTI_FRAC_SEG_MIN &&
        fS[1] >= fS[0] * MULTI_FRAC_RATIO12
    ) {
        return true;
    }
    return false;
}

/** Força "?" e flag quando há evidência de duas marcações fortes (padrão OMR profissional). */
function enriquecerLinhaComMultiMarca(statsArr, frac, res) {
    if (!haMultiMarcaInkOuFrac(inkPorColuna(statsArr), frac)) {
        return { ...res, alerta_multi_marca: false };
    }
    return {
        ...res,
        escolhida: '?',
        certeza: false,
        alerta_multi_marca: true,
    };
}

/** Histograma + média no miolo da célula (sem contorno da bolha vazia). */
function statsBolhaColuna(data, w, h, x0, y0, x1, y1) {
    const ix0 = Math.max(0, Math.floor(x0));
    const iy0 = Math.max(0, Math.floor(y0));
    const ix1 = Math.min(w, Math.ceil(x1));
    const iy1 = Math.min(h, Math.ceil(y1));
    const hist = new Uint32Array(256);
    let sum = 0;
    let n = 0;
    let minV = 255;
    for (let y = iy0; y < iy1; y++) {
        for (let x = ix0; x < ix1; x++) {
            const v = data[y * w + x];
            hist[v]++;
            sum += v;
            n++;
            if (v < minV) minV = v;
        }
    }
    if (n <= 0) return { mean: 255, min: 255, pEsc: 255 };
    const mean = sum / n;
    const pEsc = valorPercentilEscuro(hist, n, FRAC_PERC_ESCURO);
    return { mean, min: minV, pEsc };
}

/**
 * Por linha: vence a coluna com maior tinta (mesma métrica `ink` que o miolo da bolha).
 * Exige margem entre 1ª e 2ª e spread na linha; senão "?" e o chamador tenta mediana+Otsu.
 */
function decidirLetraColunaMaisIntensa(statsArr) {
    const ink = inkPorColuna(statsArr);
    const idxSorted = [0, 1, 2, 3, 4].sort((a, b) => ink[b] - ink[a]);
    const bestIdx = idxSorted[0];
    const secondIdx = idxSorted[1];
    const spreadAbs = Math.max(...ink) - Math.min(...ink);
    const marginAbs = ink[bestIdx] - ink[secondIdx];
    const med = mediana5(ink[0], ink[1], ink[2], ink[3], ink[4]);
    const rel = ink.map((v) => v - med);
    const contrast = Math.round(spreadAbs * 100) / 100;
    const ratio = Math.round((ink[bestIdx] / (ink[secondIdx] + 0.15)) * 100) / 100;
    const leituras = LETRAS.map((L, i) => ({
        letra: L,
        media: Math.round(statsArr[i].mean * 100) / 100,
        pEsc: statsArr[i].pEsc,
        min: Math.round(statsArr[i].min * 100) / 100,
        ink: Math.round(ink[i] * 100) / 100,
        rel: Math.round(rel[i] * 100) / 100,
    }));

    const incerto =
        ink[bestIdx] < MAX_INT_COL_INK_MIN ||
        marginAbs < MAX_INT_COL_GAP_MIN ||
        spreadAbs < MAX_INT_COL_SPREAD_MIN;
    if (incerto) {
        return { escolhida: '?', contrast, certeza: false, ratio, leituras };
    }
    return {
        escolhida: LETRAS[bestIdx],
        contrast,
        certeza: marginAbs >= 3.5 && ink[bestIdx] >= 9,
        ratio,
        leituras,
    };
}

/**
 * Compara as 5 colunas entre si: bolha vazia deixa todas parecidas → sem pico → "?" (não chuta A–E).
 */
function decidirLetraPorLinha(statsArr) {
    const ink = inkPorColuna(statsArr);
    const med = mediana5(ink[0], ink[1], ink[2], ink[3], ink[4]);
    const rel = ink.map((v) => v - med);
    const idxSorted = [0, 1, 2, 3, 4].sort((a, b) => rel[b] - rel[a]);
    const bestIdx = idxSorted[0];
    const secondIdx = idxSorted[1];
    const peak = rel[bestIdx];
    const secondPeak = rel[secondIdx];
    const spread = Math.max(...ink) - Math.min(...ink);
    const contrast = Math.round(spread * 100) / 100;
    const ratio = Math.round((peak / (secondPeak + 0.15)) * 100) / 100;

    const semMarcaClara =
        peak < PEAK_RELATIVO_MIN ||
        spread < SPREAD_INK_MIN ||
        ink[bestIdx] < INK_ABS_MIN ||
        peak - secondPeak < GAP_RELATIVO_MIN;

    if (semMarcaClara) {
        const inkSorted = [...ink].sort((a, b) => b - a);
        const gapInk = inkSorted[0] - inkSorted[1];
        if (spread >= SPREAD_INK_MIN * 0.62 && gapInk >= 1.9 && inkSorted[0] >= INK_ABS_MIN * 0.72) {
            const argmax = ink.indexOf(inkSorted[0]);
            return {
                escolhida: LETRAS[argmax],
                contrast,
                certeza: false,
                ratio,
                leituras: LETRAS.map((L, i) => ({
                    letra: L,
                    media: Math.round(statsArr[i].mean * 100) / 100,
                    pEsc: statsArr[i].pEsc,
                    min: Math.round(statsArr[i].min * 100) / 100,
                    ink: Math.round(ink[i] * 100) / 100,
                    rel: Math.round(rel[i] * 100) / 100,
                })),
            };
        }
        return {
            escolhida: '?',
            contrast,
            certeza: false,
            ratio,
            leituras: LETRAS.map((L, i) => ({
                letra: L,
                media: Math.round(statsArr[i].mean * 100) / 100,
                pEsc: statsArr[i].pEsc,
                min: Math.round(statsArr[i].min * 100) / 100,
                ink: Math.round(ink[i] * 100) / 100,
                rel: Math.round(rel[i] * 100) / 100,
            })),
        };
    }

    return {
        escolhida: LETRAS[bestIdx],
        contrast,
        certeza: true,
        ratio,
        leituras: LETRAS.map((L, i) => ({
            letra: L,
            media: Math.round(statsArr[i].mean * 100) / 100,
            pEsc: statsArr[i].pEsc,
            min: Math.round(statsArr[i].min * 100) / 100,
            ink: Math.round(ink[i] * 100) / 100,
            rel: Math.round(rel[i] * 100) / 100,
        })),
    };
}

/**
 * Segunda pista: Otsu na faixa inteira A–E da linha; em cada bolha, fração de pixels abaixo do limiar.
 * Funciona bem quando a mediana da linha “apaga” marca real ou cria falso pico.
 */
function decidirLetraPorFracaoEscura(frac) {
    const idxSorted = [0, 1, 2, 3, 4].sort((a, b) => frac[b] - frac[a]);
    const b0 = idxSorted[0];
    const margin = frac[b0] - frac[idxSorted[1]];
    const fmax = frac[b0];
    if (fmax < 0.048) return { escolhida: '?', certeza: false, margin };
    if (margin < 0.018) return { escolhida: '?', certeza: false, margin };
    const cert = margin >= 0.042 && fmax >= 0.085;
    return { escolhida: LETRAS[b0], certeza: cert, margin };
}

function mergeLinhaOmrMedianaFracao(resInk, resFrac) {
    const F = resFrac.escolhida;
    const I = resInk.escolhida;
    if (I === F) {
        return { ...resInk, certeza: resInk.certeza && resFrac.certeza };
    }
    if (F === '?' && I !== '?') return resInk;
    if (F !== '?' && I === '?') {
        return {
            ...resInk,
            escolhida: F,
            certeza: resFrac.certeza,
        };
    }
    if (resFrac.margin >= 0.032 && resFrac.certeza) {
        return { ...resInk, escolhida: F, certeza: false };
    }
    if (resInk.certeza) return { ...resInk, certeza: false };
    if (resFrac.margin >= 0.026) return { ...resInk, escolhida: F, certeza: false };
    return { ...resInk, escolhida: I, certeza: false };
}

/**
 * Lê uma linha A–E: primeiro coluna de maior tinta; se ambíguo, fusão mediana + fração escura (Otsu).
 * @param {number} [qnumFrac] fração do painel para coluna Q. (resto = A–E)
 */
function lerLinhaBolhasRegiao(dataRaw, w, h, xPanel0f, xPanel1f, y0f, y1f, qnumFrac = QNUM_FRAC_PANEL_DEFAULT) {
    const xP0 = Math.floor(w * xPanel0f);
    const xP1 = Math.floor(w * xPanel1f);
    const y0 = Math.floor(h * y0f);
    const y1 = Math.floor(h * y1f);
    if (xP1 <= xP0 || y1 <= y0) {
        return {
            escolhida: '?',
            contrast: 0,
            certeza: false,
            ratio: 0,
            alerta_multi_marca: false,
            leituras: LETRAS.map((L) => ({
                letra: L,
                media: 255,
                pEsc: 255,
                min: 255,
                ink: 0,
                rel: 0,
            })),
        };
    }
    const panelW = xP1 - xP0;
    const qf = Math.min(0.28, Math.max(0.06, Number(qnumFrac) || QNUM_FRAC_PANEL_DEFAULT));
    const qnumW = Math.max(1, Math.floor(panelW * qf));
    const bx0 = xP0 + qnumW;
    const bx1 = xP1;
    const rowH = y1 - y0;
    const yCore0 = y0 + rowH * CORE_Y0;
    const yCore1 = y0 + rowH * CORE_Y1;
    const colW = (bx1 - bx0) / 5;
    const statsArr = [];
    for (let col = 0; col < 5; col++) {
        const c0 = bx0 + col * colW;
        const c1 = bx0 + (col + 1) * colW;
        const cw = c1 - c0;
        const ix0 = c0 + cw * CORE_X0;
        const ix1 = c0 + cw * CORE_X1;
        statsArr.push(statsBolhaColuna(dataRaw, w, h, ix0, yCore0, ix1, yCore1));
    }
    const { hist: hComb, n: nComb } = histogramRoiGray(dataRaw, w, bx0, yCore0, bx1, yCore1);
    const thrRow = otsuFromHistogram(hComb, nComb);
    const frac = [];
    for (let col = 0; col < 5; col++) {
        const c0 = bx0 + col * colW;
        const c1 = bx0 + (col + 1) * colW;
        const cw = c1 - c0;
        const ix0 = c0 + cw * CORE_X0;
        const ix1 = c0 + cw * CORE_X1;
        frac.push(fractionBelowThr(dataRaw, w, ix0, yCore0, ix1, yCore1, thrRow));
    }
    const resMax = decidirLetraColunaMaisIntensa(statsArr);
    if (resMax.escolhida !== '?') return enriquecerLinhaComMultiMarca(statsArr, frac, resMax);
    const resInk = decidirLetraPorLinha(statsArr);
    const resFrac = decidirLetraPorFracaoEscura(frac);
    return enriquecerLinhaComMultiMarca(statsArr, frac, mergeLinhaOmrMedianaFracao(resInk, resFrac));
}

/** Pula o `<thead>` escuro da tabela de bolhas: ~1 linha de altura, limitado a 13% da faixa. */
function yTopoCorpoBolhas(yg0, yg1, n) {
    const span = yg1 - yg0;
    if (span <= 0) return yg0;
    const leftN = Math.ceil(n / 2);
    const rightN = n - leftN;
    const maxRows = Math.max(leftN, rightN, 1);
    const umaLinha = span / maxRows;
    const skip = Math.min(umaLinha * 1.05, span * 0.13);
    return yg0 + skip;
}

/** Soma picos na distribuição de tinta (margem + “pico” vs uniforme) — calibra coluna Q. sem favorecer alinhamento errado. */
function pontuacaoGradeLeituras(leituras) {
    if (!Array.isArray(leituras) || leituras.length === 0) return -1;
    let s = 0;
    for (const row of leituras) {
        const L = row?.leituras;
        if (!Array.isArray(L) || L.length < 5) continue;
        const raw = L.map((x) => Math.max(0, Number(x.ink) || 0));
        const sumInk = raw.reduce((a, b) => a + b, 0) + 1e-6;
        const p = raw.map((v) => v / sumInk);
        let ent = 0;
        for (const pi of p) {
            if (pi > 1e-10) ent -= pi * Math.log(pi);
        }
        const entMax = Math.log(5);
        const picagem = entMax - ent;
        const sorted = [...raw].sort((a, b) => b - a);
        s += (sorted[0] - sorted[1]) * 0.45;
        s += picagem * 2.8;
        s += (Number(row.contrast) || 0) * 0.12;
    }
    return s;
}

function montarGrade(
    data,
    w,
    h,
    n,
    leftX0,
    leftX1,
    rightX0,
    rightX1,
    yg0,
    yg1,
    rowPad = ROW_PAD_DEFAULT,
    qnumFrac = QNUM_FRAC_PANEL_DEFAULT,
) {
    const yTop = yTopoCorpoBolhas(yg0, yg1, n);
    const leftN = Math.ceil(n / 2);
    const rightN = n - leftN;
    const out = [];
    const spanBody = yg1 - yTop;
    for (let i = 0; i < leftN; i++) {
        const rowH = spanBody / leftN;
        const y0f = yTop + i * rowH + rowH * rowPad;
        const y1f = yTop + (i + 1) * rowH - rowH * rowPad;
        out.push(lerLinhaBolhasRegiao(data, w, h, leftX0, leftX1, y0f, y1f, qnumFrac));
    }
    for (let i = 0; i < rightN; i++) {
        const rowH = spanBody / rightN;
        const y0f = yTop + i * rowH + rowH * rowPad;
        const y1f = yTop + (i + 1) * rowH - rowH * rowPad;
        out.push(lerLinhaBolhasRegiao(data, w, h, rightX0, rightX1, y0f, y1f, qnumFrac));
    }
    return out;
}

/** Para um enquadramento vertical fixo, testa várias larguras da coluna Q. e fica com a grade mais “legível”. */
function melhorGradeComQnumSweep(data, w, h, n, leftX0, leftX1, rightX0, rightX1, yg0, yg1, rowPad = ROW_PAD_DEFAULT) {
    let melhor = null;
    let melhorP = -1;
    for (const qf of QNUM_FRAC_SWEEP) {
        const g = montarGrade(data, w, h, n, leftX0, leftX1, rightX0, rightX1, yg0, yg1, rowPad, qf);
        const p = pontuacaoGradeLeituras(g);
        if (p > melhorP) {
            melhorP = p;
            melhor = g;
        }
    }
    return melhor || montarGrade(data, w, h, n, leftX0, leftX1, rightX0, rightX1, yg0, yg1, rowPad, QNUM_FRAC_PANEL_DEFAULT);
}

function melhorCandidatoY(data, w, h, n, leftX0, leftX1, rightX0, rightX1, candidatos) {
    let melhor = null;
    let melhorScore = -1;
    let label = '';
    for (const [yg0, yg1] of candidatos) {
        if (yg1 <= yg0) continue;
        const leituras = melhorGradeComQnumSweep(data, w, h, n, leftX0, leftX1, rightX0, rightX1, yg0, yg1);
        const pCalib = pontuacaoGradeLeituras(leituras);
        const score =
            leituras.reduce((s, q) => s + q.contrast + (q.certeza ? 2.5 : 0) + (q.ratio || 0) * 0.5, 0) +
            pCalib * 0.06;
        if (score > melhorScore) {
            melhorScore = score;
            melhor = leituras;
            label = `${Math.round(yg0 * 100)}–${Math.round(yg1 * 100)}% altura`;
        }
    }
    return { leituras: melhor, label };
}

// --- API pública -------------------------------------------------------------

/**
 * @param {Buffer} imageBuffer
 * @returns {Promise<{ escolhida: string, contrast: number, certeza: boolean, leituras: object[], largura: number, altura: number, faixa_escolhida?: string }>}
 */
async function analisarLinhaBolhasDemo(imageBuffer) {
    const { data, w, h } = await carregarGreyNormalizado(imageBuffer, MAX_LADO_OMR_LINHA_DEMO);
    const faixas = [
        [0.3, 0.52],
        [0.34, 0.58],
        [0.38, 0.62],
        [0.42, 0.66],
        [0.46, 0.72],
    ];
    let melhor = null;
    for (const [y0f, y1f] of faixas) {
        if (y1f <= y0f) continue;
        const r = lerLinhaBolhasRegiao(data, w, h, 0.08, 0.92, y0f, y1f);
        if (!melhor || r.contrast > melhor.contrast) melhor = { ...r, _faixa: `${Math.round(y0f * 100)}–${Math.round(y1f * 100)}%` };
    }
    if (!melhor) {
        return {
            escolhida: '?',
            contrast: 0,
            certeza: false,
            ratio: 0,
            alerta_multi_marca: false,
            leituras: LETRAS.map((L) => ({
                letra: L,
                media: 255,
                pEsc: 255,
                min: 255,
                ink: 0,
                rel: 0,
            })),
            largura: w,
            altura: h,
        };
    }
    const { _faixa, ...rest } = melhor;
    return { ...rest, largura: w, altura: h, faixa_escolhida: _faixa };
}

/**
 * @param {Buffer} imageBuffer
 * @param {number} numQuestoes
 * @returns {Promise<object>}
 */
async function analisarGabaritoCapaDemo(imageBuffer, numQuestoes) {
    const n = Math.min(Math.max(Number(numQuestoes) || 1, 1), 50);
    const maxLado = MAX_LADO_OMR_CAPA;
    const greyNorm = await carregarGreyNormalizado(imageBuffer, maxLado);
    const greyLin = await carregarGreyLinear(imageBuffer, maxLado);
    const data = greyLin.data;
    const w = greyLin.w;
    const h = greyLin.h;
    const mesmasDim = greyNorm.w === greyLin.w && greyNorm.h === greyLin.h;

    const previewEntrada = await cinzaRawParaPreviewJpeg(
        data,
        w,
        h,
        'Cinza após girar + limitar o maior lado (linear, sem esticar histograma) — base da leitura das bolhas',
    );

    const basePreview = {
        max_lado_pipeline_px: maxLado,
        entrada: previewEntrada,
        preview_jpeg_max_lado: {
            entrada: OMR_PREVIEW_JPEG_MAX_LADO,
            retificado: OMR_PREVIEW_RETIFICADO_MAX_LADO,
        },
    };

    const candidatosY = [
        [RECT_Y0, RECT_Y1],
        [0.05, 0.92],
        [0.1, 0.9],
        [0.12, 0.88],
        [0.04, 0.9],
    ];

    let previewRetificadoOpcional = null;
    const hom = tentarHomografia(greyNorm.data, greyNorm.w, greyNorm.h);
    if (hom && hom.warped) {
        let warpedLeitura = hom.warped;
        if (mesmasDim) {
            const Hinv = invert3x3(hom.H);
            if (Hinv) {
                warpedLeitura = warpPerspectiveGrey(greyLin.data, greyLin.w, greyLin.h, Hinv, OUT_W, OUT_H);
            }
        }
        previewRetificadoOpcional = await cinzaRawParaPreviewJpeg(
            warpedLeitura,
            hom.w,
            hom.h,
            'Após retificar pelos fiduciais (tamanho fixo para leitura da grade)',
            {
                maxPreviewLado: OMR_PREVIEW_RETIFICADO_MAX_LADO,
                quality: OMR_PREVIEW_RETIFICADO_QUALITY,
            },
        );
        const { leituras, label } = melhorCandidatoY(
            warpedLeitura,
            hom.w,
            hom.h,
            n,
            RECT_LEFT_X0,
            RECT_LEFT_X1,
            RECT_RIGHT_X0,
            RECT_RIGHT_X1,
            candidatosY,
        );
        if (leituras && leituras.length === n) {
            return {
                questoes: leituras,
                largura: hom.w,
                altura: hom.h,
                y_grid_escolhido: label,
                omr_metodo: 'homografia_fiduciais',
                omr_detalhe:
                    'Fiduciais em imagem normalizada; retificação no cinza linear; coluna Q. por busca; por questão: tinta máx., mediana + Otsu; duas marcas fortes → ? (alerta_multi_marca).',
                omr_preview: {
                    ...basePreview,
                    retificado: previewRetificadoOpcional,
                    retificado_grade_px: { largura: OUT_W, altura: OUT_H },
                },
            };
        }
    }

    const leftX0 = 0.07;
    const leftX1 = 0.47;
    const rightX0 = 0.53;
    const rightX1 = 0.93;
    const fbY = [
        [0.26, 0.8],
        [0.22, 0.76],
        [0.3, 0.84],
        [0.18, 0.74],
        [0.2, 0.82],
    ];
    const { leituras: melhor, label: melhorYLabel } = melhorCandidatoY(
        data,
        w,
        h,
        n,
        leftX0,
        leftX1,
        rightX0,
        rightX1,
        fbY,
    );
    const final = melhor || melhorGradeComQnumSweep(data, w, h, n, leftX0, leftX1, rightX0, rightX1, 0.26, 0.8);
    return {
        questoes: final,
        largura: w,
        altura: h,
        y_grid_escolhido: melhorYLabel || '26–80% (fallback)',
        omr_metodo: 'grade_fixa',
        omr_detalhe:
            'Grade na imagem original; cinza linear; coluna Q. por busca; tinta + mediana + Otsu; duas marcas fortes → ? (revisão). Prefira fiduciais e foto nítida.',
        omr_preview: {
            ...basePreview,
            retificado: previewRetificadoOpcional,
            retificado_grade_px: previewRetificadoOpcional ? { largura: OUT_W, altura: OUT_H } : null,
        },
    };
}

module.exports = { analisarLinhaBolhasDemo, analisarGabaritoCapaDemo, LETRAS };
