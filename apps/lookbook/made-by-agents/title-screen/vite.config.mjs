import {defineConfig} from 'vite';

// art/ is served and copied as it is: the atlas jsons name their png files, so the names must stay
export default defineConfig({
  publicDir: 'art',
  server: {port: 5313, strictPort: true},
  build: {chunkSizeWarningLimit: 1500},
});
