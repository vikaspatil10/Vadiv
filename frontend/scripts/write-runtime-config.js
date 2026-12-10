'use strict';

const fs = require('fs');
const path = require('path');

const outputPath = path.resolve(__dirname, '../dist/restaurant-frontend/assets/runtime-config.js');
const config = {
  apiUrl: process.env.API_URL || '/api/v1',
  socketUrl: process.env.SOCKET_URL || '',
};

fs.mkdirSync(path.dirname(outputPath), { recursive: true });
fs.writeFileSync(outputPath, `window.__APP_CONFIG__ = ${JSON.stringify(config)};\n`, 'utf8');
console.log(`Wrote frontend runtime config to ${outputPath}`);