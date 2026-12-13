const devHost = typeof window !== 'undefined' && window.location?.hostname ? window.location.hostname : 'localhost';

export const environment = {
  production: false,
  apiUrl: `http://${devHost}:3000/api/v1`,
  socketUrl: `http://${devHost}:3000`,
};
