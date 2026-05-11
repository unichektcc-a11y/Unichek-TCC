/**
 * Leitura experimental de “bolhas” por luminosidade (1 linha A–E).
 * Pressupõe folha clara e marca escura na coluna escolhida; é um laboratório, não OMR industrial.
 */
const sharp = require('sharp');

const LETRAS = ['A', 'B', 'C', 'D', 'E'];

/**
 * @param {Buffer} imageBuffer
 * @returns {Promise<{ escolhida: string, contrast: number, certeza: boolean, leituras: { letra: string, media: number }[], largura: number, altura: number }>}
 */
async function analisarLinhaBolhasDemo(imageBuffer) {
    const { data, info } = await sharp(imageBuffer)
        .rotate()
        .resize({ width: 720, height: 720, fit: 'inside', withoutEnlargement: false })
        .greyscale()
        .raw()
        .toBuffer({ resolveWithObject: true });

    const w = info.width;
    const h = info.height;
    const x0 = Math.floor(w * 0.08);
    const x1 = Math.floor(w * 0.92);
    const y0 = Math.floor(h * 0.38);
    const y1 = Math.floor(h * 0.62);
    const colW = (x1 - x0) / 5;

    const medias = [];
    for (let col = 0; col < 5; col++) {
        const cx0 = Math.floor(x0 + col * colW);
        const cx1 = Math.floor(x0 + (col + 1) * colW);
        let sum = 0;
        let n = 0;
        for (let y = y0; y < y1; y++) {
            for (let x = cx0; x < cx1; x++) {
                sum += data[y * w + x];
                n += 1;
            }
        }
        medias.push(n > 0 ? sum / n : 255);
    }

    const minM = Math.min(...medias);
    const maxM = Math.max(...medias);
    const contrast = maxM - minM;
    const idxMin = medias.indexOf(minM);
    const escolhida = LETRAS[idxMin];
    const certeza = contrast >= 14;

    return {
        escolhida,
        contrast: Math.round(contrast * 100) / 100,
        certeza,
        leituras: LETRAS.map((L, i) => ({
            letra: L,
            media: Math.round(medias[i] * 100) / 100,
        })),
        largura: w,
        altura: h,
    };
}

module.exports = { analisarLinhaBolhasDemo, LETRAS };
