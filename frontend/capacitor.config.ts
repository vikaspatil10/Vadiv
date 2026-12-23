import type { CapacitorConfig } from '@capacitor/cli';

const config: CapacitorConfig = {
  appId: 'com.vadhiv.pos',
  appName: 'Vadhiv POS',
  webDir: 'dist/restaurant-frontend',
  server: {
    androidScheme: 'https',
  },
};

export default config;
