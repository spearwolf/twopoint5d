import tailwindcss from '@tailwindcss/vite';
import {defineConfig} from 'astro/config';

process.env.ASTRO_TELEMETRY_DISABLED = '1';

// https://astro.build/config
export default defineConfig({
  base: '/',
  // holds the root until the landing page takes it over
  redirects: {'/': '/lookbook/'},
  server: {
    host: true,
    allowedHosts: true,
  },
  vite: {
    plugins: [tailwindcss()],
  },
});
