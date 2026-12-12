
import { defineConfig } from 'vite';

const buildId =
  process.env.CF_PAGES_COMMIT_SHA ||
  process.env.GITHUB_SHA ||
  new Date().toISOString();

export default defineConfig({
  server: {
    host: '0.0.0.0'
  },

  define: {
    __SMART_EYE_BUILD_ID__: JSON.stringify(buildId)
  },

  plugins: [
    {
      name: 'smart-eye-build-version',

      generateBundle() {
        this.emitFile({
          type: 'asset',
          fileName: 'build-version.json',
          source: JSON.stringify({
            version: buildId
          })
        });
      }
    }
  ],

  build: {
    outDir: 'dist',
    sourcemap: true
  }
});
