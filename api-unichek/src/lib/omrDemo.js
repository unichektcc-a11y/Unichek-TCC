/**
 * Leitor OMR UniCheck.
 *
 * Contrato publico mantido:
 * - analisarGabaritoCapaDemo(imageBuffer, numQuestoes)
 * - analisarLinhaBolhasDemo(imageBuffer)
 * - LETRAS
 *
 * Fluxo:
 * 1. detecta os 4 quadrados pretos da area OMR;
 * 2. retifica a perspectiva;
 * 3. le somente o layout atual: tabela unica, linhas = questoes, colunas = A-E;
 * 4. mede o centro de cada bolha e decide pela alternativa com maior tinta relativa na linha.
 */
const sharp = require('sharp');

const LETRAS = ['A', 'B', 'C', 'D', 'E'];

const MAX_LADO_OMR_CAPA = 2048;
const MAX_LADO_OMR_LINHA_DEMO = 1280;
const OUT_W = 1920;
const OUT_H = 1020;

const OMR_PREVIEW_JPEG_MAX_LADO = 820;
const OMR_PREVIEW_JPEG_QUALITY = 80;
const OMR_PREVIEW_RETIFICADO_MAX_LADO = 1180;
const OMR_PREVIEW_RETIFICADO_QUALITY = 90;

const QNUM_FRAC_SWEEP = [0.055, 0.065, 0.075, 0.085, 0.095, 0.11, 0.125];
const ROW_PAD_SWEEP = [0.08, 0.1, 0.12, 0.14];
const TABLE_X_SWEEP = [
    [0.035, 0.965],
    [0.045, 0.955],
    [0.055, 0.945],
    [0.065, 0.935],
    [0.075, 0.925],
];
const TABLE_Y_SWEEP = [
    [0.06, 0.95],
    [0.08, 0.94],
    [0.1, 0.93],
    [0.12, 0.92],
    [0.14, 0.9],
];

const BUBBLE_CENTER_X_SWEEP = [0.44, 0.465, 0.49, 0.515];
const BUBBLE_CENTER_Y_OFFSETS = [-0.14, -0.07, 0, 0.07, 0.14];
const FIRST_ROW_CENTER_Y_OFFSETS = [-0.36, -0.28, -0.2, -0.12, -0.04, 0.04, 0.12, 0.2, 0.28, 0.36];
/** Varredura vertical ampla (1ª/última linha e linhas do meio mal alinhadas na foto). */
const ALL_ROW_CENTER_Y_OFFSETS = [...new Set([...BUBBLE_CENTER_Y_OFFSETS, ...FIRST_ROW_CENTER_Y_OFFSETS])];

const MIN_PEAK_ABOVE_MEDIAN = 16;
const MIN_GAP_BEST_SECOND = 7;
const MIN_DARK_FRAC = 0.035;
const CERT_GAP = 16;
const CERT_PEAK = 26;
const MULTI_MIN_DARK_FRAC = 0.16;
const MULTI_MAX_GAP = 9;
/** Múltipla marcação: duas bolhas com tinta forte na mesma linha (sem varredura Y ampla). */
const MULTI_MARK_MIN_DARK = 0.12;
const MULTI_MARK_MIN_REL_SCORE = 9;
const MULTI_SECOND_VS_BEST_DARK = 0.52;

async function carregarGrey(imageBuffer, maxLado, normalize = false) {
    let img = sharp(imageBuffer)
        .rotate()
        .resize({
            width: maxLado,
            height: maxLado,
            fit: 'inside',
            withoutEnlargement: false,
            kernel: sharp.kernel.lanczos3,
        })
        .greyscale();
    if (normalize) img = img.normalize();
    const { data, info } = await img.raw().toBuffer({ resolveWithObject: true });
    return { data, w: info.width, h: info.height };
}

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
    let best = 0;
    let thr = 127;
    for (let t = 0; t < 256; t++) {
        wB += hist[t];
        if (wB === 0) continue;
        const wF = n - wB;
        if (wF === 0) break;
        sumB += t * hist[t];
        const mB = sumB / wB;
        const mF = (sum - sumB) / wF;
        const v = wB * wF * (mB - mF) * (mB - mF);
        if (v > best) {
            best = v;
            thr = t;
        }
    }
    return thr;
}

function labelDarkComponents(binary, w, h) {
    const n = w * h;
    const labels = new Int32Array(n).fill(-1);
    const comps = [];
    const q = new Int32Array(n);
    let nextId = 0;

    for (let y = 0; y < h; y++) {
        for (let x = 0; x < w; x++) {
            const start = y * w + x;
            if (!binary[start] || labels[start] !== -1) continue;

            let head = 0;
            let tail = 0;
            q[tail++] = start;
            labels[start] = nextId;
            let minX = x;
            let maxX = x;
            let minY = y;
            let maxY = y;
            let count = 0;

            while (head < tail) {
                const idx = q[head++];
                const cy = Math.floor(idx / w);
                const cx = idx - cy * w;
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
                        q[tail++] = ni;
                    }
                }
            }

            const bw = maxX - minX + 1;
            const bh = maxY - minY + 1;
            const area = bw * bh;
            comps.push({
                id: nextId,
                minX,
                maxX,
                minY,
                maxY,
                bw,
                bh,
                area,
                count,
                density: area > 0 ? count / area : 0,
                cx: (minX + maxX) / 2,
                cy: (minY + maxY) / 2,
            });
            nextId++;
        }
    }
    return comps;
}

function escolherQuatroFiduciais(data, w, h) {
    const thr = Math.min(130, otsuThreshold(data, w, h) + 8);
    const binary = new Uint8Array(w * h);
    for (let i = 0; i < w * h; i++) binary[i] = data[i] < thr ? 1 : 0;
    const comps = labelDarkComponents(binary, w, h);
    const minDim = Math.min(w, h);
    const minSide = minDim * 0.012;
    const maxSide = minDim * 0.12;
    const minArea = Math.max(25, minDim * minDim * 0.000025);
    const maxArea = w * h * 0.006;

    const cands = comps.filter((c) => {
        if (c.count < minArea || c.area > maxArea) return false;
        if (c.bw < minSide || c.bh < minSide || c.bw > maxSide || c.bh > maxSide) return false;
        const ar = c.bw / Math.max(1, c.bh);
        if (ar < 0.55 || ar > 1.8) return false;
        if (c.density < 0.35) return false;
        return true;
    });

    if (cands.length < 4) return null;

    function nearest(scoreFn) {
        let best = null;
        let bestScore = Infinity;
        for (const c of cands) {
            const s = scoreFn(c);
            if (s < bestScore) {
                bestScore = s;
                best = c;
            }
        }
        return best;
    }

    const tl = nearest((c) => c.cx * c.cx + c.cy * c.cy);
    const tr = nearest((c) => (w - c.cx) * (w - c.cx) + c.cy * c.cy);
    const br = nearest((c) => (w - c.cx) * (w - c.cx) + (h - c.cy) * (h - c.cy));
    const bl = nearest((c) => c.cx * c.cx + (h - c.cy) * (h - c.cy));
    if (!tl || !tr || !br || !bl) return null;
    const ids = new Set([tl.id, tr.id, br.id, bl.id]);
    if (ids.size < 4) return null;

    const corners = [
        { x: tl.cx, y: tl.cy },
        { x: tr.cx, y: tr.cy },
        { x: br.cx, y: br.cy },
        { x: bl.cx, y: bl.cy },
    ];
    const widthTop = Math.hypot(corners[1].x - corners[0].x, corners[1].y - corners[0].y);
    const widthBottom = Math.hypot(corners[2].x - corners[3].x, corners[2].y - corners[3].y);
    const heightLeft = Math.hypot(corners[3].x - corners[0].x, corners[3].y - corners[0].y);
    const heightRight = Math.hypot(corners[2].x - corners[1].x, corners[2].y - corners[1].y);
    if (Math.min(widthTop, widthBottom, heightLeft, heightRight) < minDim * 0.18) return null;
    return corners;
}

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
    const h = solveLinear8(A, b);
    if (!h) return null;
    return [
        [h[0], h[1], h[2]],
        [h[3], h[4], h[5]],
        [h[6], h[7], 1],
    ];
}

function invert3x3(H) {
    const a = H[0][0], b = H[0][1], c = H[0][2];
    const d = H[1][0], e = H[1][1], f = H[1][2];
    const g = H[2][0], h = H[2][1], i = H[2][2];
    const A = e * i - f * h;
    const B = -(d * i - f * g);
    const C = d * h - e * g;
    const D = -(b * i - c * h);
    const E = a * i - c * g;
    const F = -(a * h - b * g);
    const G = b * f - c * e;
    const HH = -(a * f - c * d);
    const I = a * e - b * d;
    const det = a * A + b * B + c * C;
    if (Math.abs(det) < 1e-12) return null;
    const inv = 1 / det;
    return [
        [A * inv, D * inv, G * inv],
        [B * inv, E * inv, HH * inv],
        [C * inv, F * inv, I * inv],
    ];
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

function warpPerspectiveGrey(src, sw, sh, Hinv, dw, dh) {
    const out = Buffer.alloc(dw * dh);
    for (let y = 0; y < dh; y++) {
        for (let x = 0; x < dw; x++) {
            const px = Hinv[0][0] * x + Hinv[0][1] * y + Hinv[0][2];
            const py = Hinv[1][0] * x + Hinv[1][1] * y + Hinv[1][2];
            const pz = Hinv[2][0] * x + Hinv[2][1] * y + Hinv[2][2];
            if (Math.abs(pz) < 1e-8) {
                out[y * dw + x] = 255;
                continue;
            }
            const v = bilinearSample(src, sw, sh, px / pz, py / pz);
            out[y * dw + x] = Math.max(0, Math.min(255, Math.round(v)));
        }
    }
    return out;
}

function tentarRetificar(imageNorm, imageLin) {
    const corners = escolherQuatroFiduciais(imageNorm.data, imageNorm.w, imageNorm.h);
    if (!corners) return null;
    const dst = [
        { x: 0, y: 0 },
        { x: OUT_W - 1, y: 0 },
        { x: OUT_W - 1, y: OUT_H - 1 },
        { x: 0, y: OUT_H - 1 },
    ];
    const H = homographyFromFourPairs(corners, dst);
    if (!H) return null;
    const Hinv = invert3x3(H);
    if (!Hinv) return null;
    const warped = warpPerspectiveGrey(imageLin.data, imageLin.w, imageLin.h, Hinv, OUT_W, OUT_H);
    return { data: warped, w: OUT_W, h: OUT_H, corners };
}

function clamp(v, lo, hi) {
    return Math.max(lo, Math.min(hi, v));
}

function median(values) {
    const arr = [...values].sort((a, b) => a - b);
    return arr[Math.floor(arr.length / 2)] ?? 0;
}

function statsCentroBolha(data, w, h, cx, cy, r) {
    const x0 = Math.max(0, Math.floor(cx - r));
    const x1 = Math.min(w - 1, Math.ceil(cx + r));
    const y0 = Math.max(0, Math.floor(cy - r));
    const y1 = Math.min(h - 1, Math.ceil(cy + r));
    const rr = r * r;
    let sum = 0;
    let n = 0;
    let dark = 0;
    let min = 255;
    for (let y = y0; y <= y1; y++) {
        const dy = y - cy;
        const row = y * w;
        for (let x = x0; x <= x1; x++) {
            const dx = x - cx;
            if (dx * dx + dy * dy > rr) continue;
            const v = data[row + x];
            sum += v;
            n++;
            if (v < min) min = v;
            if (v < 150) dark++;
        }
    }
    if (n <= 0) return { mean: 255, darkFrac: 0, min: 255, score: 0, roi: { cx, cy, r } };
    const mean = sum / n;
    const darkFrac = dark / n;
    const score = (255 - mean) + darkFrac * 150 + Math.max(0, 170 - min) * 0.12;
    return { mean, darkFrac, min, score, roi: { cx, cy, r } };
}

/**
 * Quantas alternativas parecem marcadas na mesma linha (≥2 → inválido).
 * Usa darkFrac/score no centro da linha (sem varrer Y), para não confundir com a linha de cima/baixo.
 */
function contarBolhasMarcadasNaLinha(darkFracs, scores) {
    const med = median(scores);
    const marcadas = [];
    for (let i = 0; i < 5; i++) {
        const d = darkFracs[i] || 0;
        const rel = (scores[i] || 0) - med;
        if (d >= MULTI_MARK_MIN_DARK && rel >= MULTI_MARK_MIN_REL_SCORE) marcadas.push(i);
    }
    if (marcadas.length < 2) return marcadas.length;

    const porDark = darkFracs
        .map((d, i) => ({ d, i }))
        .filter(({ i }) => marcadas.includes(i))
        .sort((a, b) => b.d - a.d);
    if (porDark.length >= 2 && porDark[1].d < porDark[0].d * MULTI_SECOND_VS_BEST_DARK) {
        return 1;
    }
    return marcadas.length;
}

function statsCentroBolhaMelhorY(data, w, h, cx, cy, r, rowH, offsets = ALL_ROW_CENTER_Y_OFFSETS) {
    let best = null;
    let bestScore = -Infinity;
    for (const off of offsets) {
        const s = statsCentroBolha(data, w, h, cx, cy + rowH * off, r);
        if (s.score > bestScore) {
            bestScore = s.score;
            best = s;
        }
    }
    return best || statsCentroBolha(data, w, h, cx, cy, r);
}

function lerLinhaTabelaUnica(data, w, h, geom, rowIdx) {
    const { x0, x1, y0, y1, qFrac, rowPad, centerXFrac, n } = geom;
    const tableW = x1 - x0;
    const qW = tableW * qFrac;
    const optW = (tableW - qW) / 5;
    const rowH = (y1 - y0) / n;
    const ry0 = y0 + rowIdx * rowH + rowH * rowPad;
    const ry1 = y0 + (rowIdx + 1) * rowH - rowH * rowPad;
    const cy = (ry0 + ry1) / 2;
    const radius = clamp(Math.min(optW * 0.043, rowH * 0.23), 6, 22);
    const yOffsetsLeitura =
        rowIdx === 0 || rowIdx === n - 1 ? ALL_ROW_CENTER_Y_OFFSETS : BUBBLE_CENTER_Y_OFFSETS;

    const stats = [];
    const statsLinhaFixa = [];
    for (let col = 0; col < 5; col++) {
        const cellX0 = x0 + qW + col * optW;
        const cx = cellX0 + optW * centerXFrac;
        stats.push(statsCentroBolhaMelhorY(data, w, h, cx, cy, radius, rowH, yOffsetsLeitura));
        statsLinhaFixa.push(statsCentroBolha(data, w, h, cx, cy, radius));
    }

    const scores = stats.map((s) => s.score);
    const darkFracs = stats.map((s) => s.darkFrac);
    const scoresFixos = statsLinhaFixa.map((s) => s.score);
    const darkFracsFixos = statsLinhaFixa.map((s) => s.darkFrac);
    const order = [0, 1, 2, 3, 4].sort((a, b) => scores[b] - scores[a]);
    const bestIdx = order[0];
    const secondIdx = order[1];
    const med = median(scores);
    const best = scores[bestIdx] || 0;
    const second = scores[secondIdx] || 0;
    const peak = best - med;
    const gap = best - second;
    const spread = Math.max(...scores) - Math.min(...scores);
    const darkBest = darkFracs[bestIdx] || 0;
    const darkSecond = darkFracs[secondIdx] || 0;

    let escolhida = '?';
    let certeza = false;
    let alerta_multi_marca = false;

    const bolhasMarcadas = contarBolhasMarcadasNaLinha(darkFracsFixos, scoresFixos);

    if (bolhasMarcadas >= 2) {
        alerta_multi_marca = true;
    } else if (peak >= MIN_PEAK_ABOVE_MEDIAN && gap >= MIN_GAP_BEST_SECOND && darkBest >= MIN_DARK_FRAC) {
        escolhida = LETRAS[bestIdx];
        certeza = gap >= CERT_GAP && peak >= CERT_PEAK;
        if (
            darkBest >= MULTI_MIN_DARK_FRAC &&
            darkSecond >= MULTI_MIN_DARK_FRAC &&
            gap <= MULTI_MAX_GAP
        ) {
            escolhida = '?';
            certeza = false;
            alerta_multi_marca = true;
        }
    }

    const leituras = LETRAS.map((letra, i) => ({
        letra,
        media: Math.round(stats[i].mean * 100) / 100,
        min: Math.round(stats[i].min * 100) / 100,
        darkFrac: Math.round(stats[i].darkFrac * 1000) / 1000,
        ink: Math.round(stats[i].score * 100) / 100,
        rel: Math.round((scores[i] - med) * 100) / 100,
    }));

    return {
        escolhida,
        contrast: Math.round(spread * 100) / 100,
        certeza,
        ratio: Math.round((best / (second + 0.01)) * 100) / 100,
        alerta_multi_marca,
        leituras,
        debug: {
            gap: Math.round(gap * 100) / 100,
            peak: Math.round(peak * 100) / 100,
            dark_best: Math.round(darkBest * 1000) / 1000,
            dark_second: Math.round(darkSecond * 1000) / 1000,
            bolhas_marcadas: bolhasMarcadas,
        },
    };
}

function pontuarGrade(leituras) {
    if (!Array.isArray(leituras) || !leituras.length) return -Infinity;
    let total = 0;
    for (const row of leituras) {
        const dbg = row.debug || {};
        total += (Number(dbg.peak) || 0) * 0.8;
        total += (Number(dbg.gap) || 0) * 1.25;
        total += row.escolhida !== '?' ? 20 : -4;
        total += row.alerta_multi_marca ? -18 : 0;
    }
    return total;
}

function montarGradeTabelaUnica(data, w, h, n, geom) {
    const out = [];
    for (let i = 0; i < n; i++) out.push(lerLinhaTabelaUnica(data, w, h, { ...geom, n }, i));
    return out;
}

function melhorGradeTabelaUnica(data, w, h, n, xCands = TABLE_X_SWEEP, yCands = TABLE_Y_SWEEP) {
    let best = null;
    let bestScore = -Infinity;
    let bestGeom = null;

    for (const [x0f, x1f] of xCands) {
        for (const [y0f, y1f] of yCands) {
            for (const qFrac of QNUM_FRAC_SWEEP) {
                for (const rowPad of ROW_PAD_SWEEP) {
                    for (const centerXFrac of BUBBLE_CENTER_X_SWEEP) {
                        const geom = {
                            x0: x0f * w,
                            x1: x1f * w,
                            y0: y0f * h,
                            y1: y1f * h,
                            qFrac,
                            rowPad,
                            centerXFrac,
                        };
                        const leituras = montarGradeTabelaUnica(data, w, h, n, geom);
                        const score = pontuarGrade(leituras);
                        if (score > bestScore) {
                            bestScore = score;
                            best = leituras;
                            bestGeom = { x0f, x1f, y0f, y1f, qFrac, rowPad, centerXFrac };
                        }
                    }
                }
            }
        }
    }

    return {
        leituras: best || [],
        score: Math.round(bestScore * 100) / 100,
        geom: bestGeom,
        label: bestGeom
            ? `${Math.round(bestGeom.y0f * 100)}-${Math.round(bestGeom.y1f * 100)}% altura; ${Math.round(bestGeom.x0f * 100)}-${Math.round(bestGeom.x1f * 100)}% largura (tabela unica)`
            : 'grade nao calibrada',
    };
}

function resultadoVazio(n, largura = 0, altura = 0) {
    return {
        questoes: Array.from({ length: n }, () => ({
            escolhida: '?',
            contrast: 0,
            certeza: false,
            ratio: 0,
            alerta_multi_marca: false,
            leituras: LETRAS.map((letra) => ({ letra, media: 255, min: 255, darkFrac: 0, ink: 0, rel: 0 })),
        })),
        largura,
        altura,
        y_grid_escolhido: 'sem grade',
        omr_metodo: 'sem_leitura',
        omr_detalhe: 'Nao foi possivel calibrar a area do gabarito.',
        omr_preview: null,
    };
}

async function analisarLinhaBolhasDemo(imageBuffer) {
    const { data, w, h } = await carregarGrey(imageBuffer, MAX_LADO_OMR_LINHA_DEMO, true);
    const geom = {
        x0: w * 0.08,
        x1: w * 0.92,
        y0: h * 0.34,
        y1: h * 0.66,
        qFrac: 0.001,
        rowPad: 0.14,
        centerXFrac: 0.49,
        n: 1,
    };
    const row = lerLinhaTabelaUnica(data, w, h, geom, 0);
    return { ...row, largura: w, altura: h, faixa_escolhida: '34-66%' };
}

async function analisarGabaritoCapaDemo(imageBuffer, numQuestoes) {
    const n = Math.min(Math.max(Number(numQuestoes) || 1, 1), 80);
    const greyNorm = await carregarGrey(imageBuffer, MAX_LADO_OMR_CAPA, true);
    const greyLin = await carregarGrey(imageBuffer, MAX_LADO_OMR_CAPA, false);

    const previewEntrada = await cinzaRawParaPreviewJpeg(
        greyLin.data,
        greyLin.w,
        greyLin.h,
        'Imagem em cinza usada como entrada do OMR',
    );
    const basePreview = {
        max_lado_pipeline_px: MAX_LADO_OMR_CAPA,
        entrada: previewEntrada,
        preview_jpeg_max_lado: {
            entrada: OMR_PREVIEW_JPEG_MAX_LADO,
            retificado: OMR_PREVIEW_RETIFICADO_MAX_LADO,
        },
    };

    const ret = tentarRetificar(greyNorm, greyLin);
    if (ret) {
        const previewRetificado = await cinzaRawParaPreviewJpeg(
            ret.data,
            ret.w,
            ret.h,
            'Area OMR retificada pelos quatro quadrados pretos',
            { maxPreviewLado: OMR_PREVIEW_RETIFICADO_MAX_LADO, quality: OMR_PREVIEW_RETIFICADO_QUALITY },
        );
        const grade = melhorGradeTabelaUnica(ret.data, ret.w, ret.h, n);
        if (grade.leituras.length === n) {
            return {
                questoes: grade.leituras,
                largura: ret.w,
                altura: ret.h,
                y_grid_escolhido: grade.label,
                omr_metodo: 'homografia_fiduciais_tabela_unica',
                omr_detalhe:
                    'Leitura independente por visao computacional: 4 fiduciais, homografia, tabela unica e score por centro de bolha.',
                omr_preview: {
                    ...basePreview,
                    retificado: previewRetificado,
                    retificado_grade_px: { largura: ret.w, altura: ret.h },
                    grade_calibrada: grade.geom,
                    grade_score: grade.score,
                },
            };
        }
    }

    const gradeFallback = melhorGradeTabelaUnica(greyLin.data, greyLin.w, greyLin.h, n, [
        [0.04, 0.96],
        [0.06, 0.94],
        [0.08, 0.92],
    ], [
        [0.22, 0.82],
        [0.25, 0.82],
        [0.28, 0.84],
        [0.18, 0.78],
    ]);
    if (!gradeFallback.leituras.length) return resultadoVazio(n, greyLin.w, greyLin.h);
    return {
        questoes: gradeFallback.leituras,
        largura: greyLin.w,
        altura: greyLin.h,
        y_grid_escolhido: gradeFallback.label,
        omr_metodo: 'grade_fixa_tabela_unica',
        omr_detalhe:
            'Fallback sem homografia: tabela unica estimada na imagem original. Prefira foto com os quatro quadrados pretos visiveis.',
        omr_preview: {
            ...basePreview,
            retificado: null,
            retificado_grade_px: null,
            grade_calibrada: gradeFallback.geom,
            grade_score: gradeFallback.score,
        },
    };
}
module.exports = { analisarLinhaBolhasDemo, analisarGabaritoCapaDemo, LETRAS };
