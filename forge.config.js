const { FusesPlugin } = require('@electron-forge/plugin-fuses');
const { FuseV1Options, FuseVersion } = require('@electron/fuses');

require('dotenv').config();
const { execSync } = require('node:child_process');

module.exports = {
  publishers: [
    {
      name: '@electron-forge/publisher-github',
      config: {
        repository: {
          owner: 'official-afterchange',
          name: 'Bezalel'
        },
        prerelease: false,
        draft: true
      }
    },
    {
      name: '@electron-forge/publisher-github',
      config: {
        repository: {
          owner: 'CFPT-ANTEC-PH',
          name: '2026-27_BeZi'
        },
        prerelease: false,
        draft: true
      }
    }
  ],
  packagerConfig: {
    asar: true,
    // Fichiers de développement qui n'ont rien à faire dans l'app installée
    // (sources TypeScript : seul le JavaScript compilé est livré)
    ignore: [/^\/test($|\/)/, /^\/build\/test($|\/)/, /^\/src\/ts($|\/)/, /^\/src\/main($|\/)/, /^\/tsconfig.*\.json$/,/^\/docs($|\/)/, /^\/\.github($|\/)/, /^\/\.obsidian($|\/)/, /^\/\.claude($|\/)/, /^\/\.env$/],
    // macOS : les fichiers .bzl s'ouvrent avec Bezalel (Windows : voir handleSquirrelEvent dans index.js)
    extendInfo: {
      CFBundleDocumentTypes: [
        {
          CFBundleTypeName: 'Bezalel project',
          CFBundleTypeRole: 'Editor',
          LSHandlerRank: 'Owner',
          CFBundleTypeExtensions: ['bzl']
        }
      ]
    }
  },
  // Le TypeScript est compilé avant chaque empaquetage (src/js et build/)
  hooks: {
    generateAssets: async () => {
      execSync('npm run build', { stdio: 'inherit' });
    }
  },
  rebuildConfig: {},
  makers: [
    {
      name: '@electron-forge/maker-squirrel',
      config: {},
    },
    {
      name: '@electron-forge/maker-zip',
      platforms: ['darwin'],
    },
    {
      name: '@electron-forge/maker-deb',
      config: {
        options: { mimeType: ['application/x-bezalel-project'] }
      },
    },
    {
      name: '@electron-forge/maker-rpm',
      config: {},
    },
  ],
  plugins: [
    {
      name: '@electron-forge/plugin-auto-unpack-natives',
      config: {},
    },
    // Fuses are used to enable/disable various Electron functionality
    // at package time, before code signing the application
    new FusesPlugin({
      version: FuseVersion.V1,
      [FuseV1Options.RunAsNode]: false,
      [FuseV1Options.EnableCookieEncryption]: true,
      [FuseV1Options.EnableNodeOptionsEnvironmentVariable]: false,
      [FuseV1Options.EnableNodeCliInspectArguments]: false,
      [FuseV1Options.EnableEmbeddedAsarIntegrityValidation]: true,
      [FuseV1Options.OnlyLoadAppFromAsar]: true,
    }),
  ],
};
