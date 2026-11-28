import { defineConfig } from 'vite'

// The cPanel target: one ESM bundle for Node that imports the shared Hono
// routes from src/worker. Dependencies stay external so the server's
// `npm install` provides them, which is what Passenger expects.
export default defineConfig({
  // The client build already owns the public assets; the server serves them
  // from dist/client, so it does not need its own copy.
  publicDir: false,
  build: {
    ssr: 'server/index.ts',
    outDir: 'dist/server',
    emptyOutDir: true,
    target: 'node22',
    minify: false,
    // `.mjs` so Node loads it as ESM whatever the surrounding package.json says;
    // the CommonJS startup file imports it by name.
    rollupOptions: { output: { entryFileNames: 'app.mjs', format: 'es' } },
  },
})
