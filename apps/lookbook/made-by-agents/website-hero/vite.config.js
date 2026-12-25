import {defineConfig} from 'vite';

export default defineConfig({
  base: './', // the build runs from any directory, inside an iframe too
  publicDir: 'art',
  server: {port: 5312, strictPort: true},
});
