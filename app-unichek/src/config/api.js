// src/config/api.js
const PORT = '3000';
const IP_FIXO = '192.168.0.21'; // Quando mudar de rede, você só mexe aqui!

export const getApiUrl = async () => {
  return `http://${IP_FIXO}:${PORT}`;
};