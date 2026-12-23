type RuntimeConfig = {
  apiUrl?: string;
  socketUrl?: string;
};

const runtimeConfig = (window as Window & { __APP_CONFIG__?: RuntimeConfig }).__APP_CONFIG__ || {};
const apiUrl = runtimeConfig.apiUrl || 'https://vadhivservice.onrender.com/api/v1';

export const environment = {
  production: true,
  apiUrl,
  socketUrl: runtimeConfig.socketUrl || (apiUrl.startsWith('http') ? new URL(apiUrl).origin : window.location.origin),
};
