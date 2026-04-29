// src/config/api.js
const PORT = '3000';
const IP_FIXO = '10.237.251.147'; // Quando mudar de rede, você só mexe aqui!

export const getApiUrl = async () => {
  return `http://${IP_FIXO}:${PORT}`;
};