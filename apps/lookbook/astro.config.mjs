import {fileURLToPath} from 'node:url';
import {satteri} from '@astrojs/markdown-satteri';
import tailwindcss from '@tailwindcss/vite';
import {defineConfig} from 'astro/config';
import {siteLinks} from './src/site/siteLinks.js';
import {urlContract} from './src/site/urlContractIntegration.js';

process.env.ASTRO_TELEMETRY_DISABLED = '1';

/** @type {import('./src/site/siteLinks.js').SiteRoots} */
const siteRoots = {
  repoRoot: fileURLToPath(new URL('../../', import.meta.url)).replace(/\/$/, ''),
  docsDir: fileURLToPath(new URL('../../packages/twopoint5d/docs', import.meta.url)),
  catalogDir: fileURLToPath(new URL('../../packages/twopoint5d/catalog', import.meta.url)),
};

// https://astro.build/config
export default defineConfig({
  // the origin the agent package links its pages from (`scripts/agentPackage/siteOrigin.mjs`)
  site: 'https://twopoint5d.dev',
  base: '/',
  // holds the root until the landing page takes it over
  redirects: {'/': '/lookbook/'},
  // every URL a published package linked to stays a page of the site (src/site/urlContract.ts)
  integrations: [urlContract()],
  markdown: {
    // the guides and the catalog link each other as files; the site serves them as pages
    processor: satteri({mdastPlugins: [siteLinks(siteRoots)]}),
  },
  server: {
    host: true,
    allowedHosts: true,
  },
  vite: {
    plugins: [tailwindcss()],
  },
});
