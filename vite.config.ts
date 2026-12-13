import { defineConfig } from "vite";
import react from "@vitejs/plugin-react-swc";
import path from "path";
import fs from "fs";
import { pathToFileURL } from "url";
import { componentTagger } from "lovable-tagger";
import { VitePWA } from "vite-plugin-pwa";
import { withMonthReports } from "./src/lib/sitemapMonths";

// Each build's id: written to /version.json and into the app, so an open page can tell that a
// newer build is live (src/lib/appVersion.ts), and added to the service worker's script so the
// browser never takes an old copy of it from its cache
const BUILD_ID = Date.now().toString(36);

/** /version.json with this build's id */
const versionFile = () => ({
  name: "version-file",
  generateBundle(this: { emitFile: (file: { type: "asset"; fileName: string; source: string }) => void }) {
    this.emitFile({ type: "asset", fileName: "version.json", source: JSON.stringify({ build: BUILD_ID }) });
  },
});

/**
 * Finished HTML for the start page, the guides and the kommun pages (src/prerender/pages.ts), so
 * search engines and Google's ad review read their text without running the app. A small second
 * build bundles that file for Node; each page is written to dist/<path>/index.html.
 */
const prerenderPages = () => {
  let outDir = "dist";
  let root = process.cwd();
  return {
    name: "prerender-pages",
    apply: "build" as const,
    configResolved(config: { root: string; build: { outDir: string } }) {
      root = config.root;
      outDir = path.resolve(config.root, config.build.outDir);
    },
    async closeBundle() {
      const { build } = await import("vite");
      // Inside the project, so Node finds the packages the bundle leaves out
      const tmp = path.resolve(root, "node_modules/.cache/prerender-pages");
      await build({
        configFile: false,
        root,
        logLevel: "warn",
        resolve: {
          alias: [
            { find: "@/integrations/supabase/client", replacement: path.resolve(__dirname, "./src/prerender/supabaseStub.ts") },
            { find: "@", replacement: path.resolve(__dirname, "./src") },
          ],
        },
        define: { __BUILD_ID__: JSON.stringify(BUILD_ID) },
        build: {
          ssr: path.resolve(__dirname, "./src/prerender/pages.ts"),
          outDir: tmp,
          emptyOutDir: true,
          rollupOptions: { output: { entryFileNames: "pages.mjs", format: "es" } },
        },
      });
      const mod = await import(`${pathToFileURL(path.join(tmp, "pages.mjs")).href}?${BUILD_ID}`);
      const template = fs.readFileSync(path.join(outDir, "index.html"), "utf8");
      for (const page of mod.staticPages()) {
        const html = mod.renderPage(template, page);
        // Hosts find a page either as /guider/x.html or as /guider/x/index.html; both are written
        const files = page.path === "/" ? ["index.html"] : [`${page.path.slice(1)}.html`, `${page.path.slice(1)}/index.html`];
        for (const name of files) {
          const file = path.join(outDir, name);
          fs.mkdirSync(path.dirname(file), { recursive: true });
          fs.writeFileSync(file, html);
        }
      }
      fs.rmSync(tmp, { recursive: true, force: true });
    },
  };
};

/** sitemap.xml with the finished monthly reports of the bigger kommuner (src/lib/sitemapMonths) */
const sitemapMonths = () => {
  let outDir = "dist";
  return {
    name: "sitemap-months",
    apply: "build" as const,
    configResolved(config: { root: string; build: { outDir: string } }) {
      outDir = path.resolve(config.root, config.build.outDir);
    },
    closeBundle() {
      const file = path.join(outDir, "sitemap.xml");
      if (fs.existsSync(file)) fs.writeFileSync(file, withMonthReports(fs.readFileSync(file, "utf8")));
    },
  };
};

// https://vitejs.dev/config/
export default defineConfig(({ mode }) => ({
  define: {
    __BUILD_ID__: JSON.stringify(mode === "development" ? "dev" : BUILD_ID),
  },
  server: {
    host: "::",
    port: 8080,
    hmr: {
      overlay: false,
    },
  },
  plugins: [
    react(),
    mode === "development" && componentTagger(),
    versionFile(),
    sitemapMonths(),
    prerenderPages(),
    VitePWA({
      // A new version takes over as soon as it is installed and the old version's files are
      // removed. Open pages reload when it is safe (src/lib/appVersion.ts).
      registerType: "prompt",
      // The install icons aren't needed offline; the browser fetches them when installing
      includeManifestIcons: false,
      devOptions: {
        enabled: false,
      },
      includeAssets: ["lovable-uploads/c2e577a8-2adc-46ca-b331-79142ec40f70.png"],
      workbox: {
        // The page itself (index.html) is never served from the service worker's copy when there
        // is a network: it names the files of the newest build, so every visit starts on the
        // newest version. The copy is kept only for when the visitor is offline.
        navigateFallback: null,
        runtimeCaching: [
          {
            // Built files have their content in their name, so a saved copy never goes stale
            urlPattern: ({ url, sameOrigin }) => sameOrigin && url.pathname.startsWith("/assets/"),
            handler: "CacheFirst",
            options: { cacheName: "assets", expiration: { maxEntries: 80, maxAgeSeconds: 30 * 24 * 60 * 60 } },
          },
          {
            urlPattern: ({ request, url }) => request.mode === "navigate" && !url.pathname.startsWith("/~oauth"),
            handler: "NetworkFirst",
            options: {
              cacheName: "pages",
              networkTimeoutSeconds: 6,
              fetchOptions: { cache: "no-cache" } as RequestInit,
              expiration: { maxEntries: 20 },
            },
          },
        ],
        globPatterns: ["**/*.{js,css,ico,png,svg,webp,woff2}"],
        // Not shown by the app: the 512 px install icon and two unused uploads (about 0.9 MB)
        // Kept small, so a new version installs and takes over in a moment: a page opened from an
        // old saved copy (a link in an e-mail, say) then shows the new one at once instead of
        // after several seconds. The big parts used on some pages only (the admin page, the
        // district names, the map library, the landing page's story) are saved the first time
        // they are used instead (runtimeCaching below).
        globIgnores: [
          "**/pwa-512x512.png", "**/lovable-uploads/442645a7-*.png", "**/lovable-uploads/f5451b06-*.png",
          "**/assets/Admin-*.js", "**/assets/districts-*.js", "**/assets/textPlace.worker-*.js", "**/assets/leaflet-*.js", "**/assets/StickyStory-*.js",
        ],
        importScripts: [`/sw-push.js?v=${BUILD_ID}`],
        skipWaiting: true,
        clientsClaim: true,
        cleanupOutdatedCaches: true,
      },
      manifest: {
        name: "CrimeAlert — Säkerhetskarta",
        short_name: "CrimeAlert",
        description: "Realtidsbaserad säkerhets- och incidentkarta för Sverige.",
        theme_color: "#0a0a0a",
        background_color: "#0a0a0a",
        display: "standalone",
        orientation: "portrait-primary",
        start_url: "/",
        scope: "/",
        icons: [
          {
            src: "/pwa-192x192.png",
            sizes: "192x192",
            type: "image/png",
          },
          {
            src: "/pwa-512x512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any maskable",
          },
        ],
      },
    }),
  ].filter(Boolean),
  build: {
    rollupOptions: {
      output: {
        // Rarely-changing vendor code gets its own chunks so browsers keep them cached across deploys
        manualChunks: {
          react: ["react", "react-dom", "react-router-dom"],
          supabase: ["@supabase/supabase-js"],
        },
      },
    },
  },
  resolve: {
    alias: {
      "@": path.resolve(__dirname, "./src"),
    },
  },
}));
