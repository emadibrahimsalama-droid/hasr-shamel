import { execSync } from 'node:child_process';
import { copyFileSync, readFileSync, writeFileSync } from 'node:fs';
import { defineConfig, loadEnv } from 'vite';
import react from '@vitejs/plugin-react';

// Every build gets an id: the commit it was built from plus the minute it was
// built. It names the service worker's caches, it is stamped into sw.js, and it
// is printed in the app (حسابي / شاشة الدخول) so a phone can be asked which
// build it is actually running.
function buildId() {
  let commit = '';
  try {
    commit = String(process.env.GITHUB_SHA || execSync('git rev-parse --short HEAD', { stdio: ['ignore', 'pipe', 'ignore'] })).trim().slice(0, 7);
  } catch {
    commit = '';
  }
  const now = new Date();
  const pad = (n: number) => String(n).padStart(2, '0');
  const stamp = `${now.getUTCFullYear()}${pad(now.getUTCMonth() + 1)}${pad(now.getUTCDate())}${pad(now.getUTCHours())}${pad(now.getUTCMinutes())}`;
  // BUILD_ID pins the id: a rebuild for the same deploy, or a test that needs
  // two builds told apart
  if (process.env.BUILD_ID) return { id: String(process.env.BUILD_ID), commit: commit || 'local', at: now.toISOString() };
  return { id: commit ? `${commit}-${stamp}` : stamp, commit: commit || 'local', at: now.toISOString() };
}

// The head of index.html is written before any JavaScript runs, so the app name,
// the description and the home-screen title have to be baked in at build time.
// They come from the same edition switch the app itself uses.
export default defineConfig(({ mode }) => {
  const env = loadEnv(mode, process.cwd(), '');
  const edition =
    env.VITE_APP_EDITION === 'gift' ? 'gift' : env.VITE_APP_EDITION === 'betterhome' ? 'betterhome' : 'personal';

  const build = buildId();

  const brand =
    edition === 'betterhome'
      ? {
          title: env.VITE_BRAND_TITLE || 'Better Home',
          short: env.VITE_BRAND_TITLE || 'Better Home',
          description:
            env.VITE_BRAND_DESCRIPTION || 'حصر الكميات وإدارة المخازن لمشروع Midtown East — Better Home',
          manifest: 'betterhome/manifest.webmanifest',
          icon: 'betterhome/favicon-64.png',
          apple: 'betterhome/apple-touch-icon.png',
        }
      : edition === 'gift'
        ? {
            title: 'حصر شامل - هدية',
            short: 'حصر شامل',
            description: 'برنامج الحصر الشامل - حصر كميات الحفر والإحلال والحديد والخرسانة والكهرباء والسباكة والتشطيبات',
            manifest: 'manifest.webmanifest',
            icon: 'icons/favicon-64.png',
            apple: 'icons/apple-touch-icon.png',
          }
        : {
            title: 'برنامج الحصر الشامل',
            short: 'حصر شامل',
            description: 'برنامج الحصر الشامل - حصر كميات الحفر والإحلال والحديد والخرسانة والكهرباء والسباكة والتشطيبات',
            manifest: 'manifest.webmanifest',
            icon: 'icons/favicon-64.png',
            apple: 'icons/apple-touch-icon.png',
          };

  return {
    // the app can print the build it is running, and the worker caches under it
    define: {
      __BUILD_ID__: JSON.stringify(build.id),
      __BUILD_COMMIT__: JSON.stringify(build.commit),
      __BUILD_AT__: JSON.stringify(build.at),
    },
    plugins: [
      react(),
      {
        // sw.js ships from public/ with a placeholder; the build id goes in here,
        // so every deploy has a worker the browser has never seen before
        name: 'build-stamp',
        transformIndexHtml(html: string) {
          return html.replace('</head>', `  <meta name="build" content="${build.id}" />\n  </head>`);
        },
        closeBundle() {
          try {
            const file = 'dist/sw.js';
            writeFileSync(file, readFileSync(file, 'utf8').replace(/__BUILD_ID__/g, build.id));
            writeFileSync('dist/version.json', JSON.stringify(build, null, 2));
          } catch (error) {
            // a build without a stamped worker is still a usable build; it just
            // will not announce itself
            console.error('build-stamp', error);
          }
        },
      },
      {
        name: 'brand-html-head',
        transformIndexHtml(html: string) {
          return html
            .replace(/<title>[^<]*<\/title>/, `<title>${brand.title}</title>`)
            .replace(/<meta name="description" content="[^"]*" \/>/, `<meta name="description" content="${brand.description}" />`)
            .replace(
              /<meta name="apple-mobile-web-app-title" content="[^"]*" \/>/,
              `<meta name="apple-mobile-web-app-title" content="${brand.short}" />`,
            )
            .replace(/<link rel="manifest" href="[^"]*" \/>/, `<link rel="manifest" href="${brand.manifest}" />`)
            .replace(/href="icons\/favicon-64\.png"/, `href="${brand.icon}"`)
            .replace(/href="icons\/apple-touch-icon\.png"/, `href="${brand.apple}"`);
        },
      },
      {
        // Each site hands out its own iPhone profile at /install.mobileconfig.
        // Both files live in public/ because the two deployments share one tree,
        // so the edition decides which one is copied to the built site.
        name: 'install-profile',
        closeBundle() {
          const source =
            edition === 'betterhome'
              ? 'public/betterhome-install.mobileconfig'
              : 'public/hasr-install.mobileconfig';
          copyFileSync(source, 'dist/install.mobileconfig');
        },
      },
    ],
    build: {
      outDir: 'dist',
      sourcemap: false,
      chunkSizeWarningLimit: 1600,
      rollupOptions: {
        output: {
          // React and the Supabase client change far less often than the app, so
          // they get their own long-lived files and download in parallel.
          manualChunks(id: string) {
            if (id.includes('node_modules/@supabase')) return 'supabase';
            if (id.includes('node_modules/react')) return 'react';
            return undefined;
          },
        },
      },
    },
  };
});
