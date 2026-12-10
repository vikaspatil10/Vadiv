const fs = require('fs');
const cfg = {
  version: 1,
  newProjectRoot: 'projects',
  projects: {
    'restaurant-frontend': {
      projectType: 'application',
      schematics: {
        '@schematics/angular:component': { style: 'scss' }
      },
      root: '',
      sourceRoot: 'src',
      prefix: 'app',
      architect: {
        build: {
          builder: '@angular-devkit/build-angular:browser',
          options: {
            outputPath: 'dist/restaurant-frontend',
            index: 'src/index.html',
            main: 'src/main.ts',
            polyfills: ['zone.js'],
            tsConfig: 'tsconfig.app.json',
            assets: ['src/assets'],
            styles: ['src/styles.scss'],
            scripts: []
          },
          configurations: {
            production: {
              budgets: [
                { type: 'initial', maximumWarning: '500kb', maximumError: '1mb' }
              ],
              outputHashing: 'all',
              optimization: true
            },
            development: {
              buildOptimizer: false,
              optimization: false,
              sourceMap: true,
              namedChunks: true
            }
          },
          defaultConfiguration: 'production'
        },
        serve: {
          builder: '@angular-devkit/build-angular:dev-server',
          configurations: {
            production: { buildTarget: 'restaurant-frontend:build:production' },
            development: { buildTarget: 'restaurant-frontend:build:development' }
          },
          defaultConfiguration: 'development'
        }
      }
    }
  }
};
fs.writeFileSync('angular.json', JSON.stringify(cfg, null, 2));
console.log('angular.json created successfully');
