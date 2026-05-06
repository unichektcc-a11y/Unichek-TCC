import { getApiUrl } from '../config/api';

export const registrarEvento = async (idUsuario, nomeEvento, infoAdicional = {}, segundos = 0) => {
    try {
        const baseUrl = await getApiUrl();
        await fetch(`${baseUrl}/api/analytics/log`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
                id_usuario: idUsuario,
                evento: nomeEvento,
                detalhes: infoAdicional,
                tempo_gasto: segundos
            }),
        });
    } catch (error) {
        console.log("Erro ao registrar log de análise:", error);
    }
};