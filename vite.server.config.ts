import { defineConfig } from 'vite'

// The cPanel target: one ESM bundle for Node that imports the shared Hono
// routes from src/worker. Dependencies stay external so the server's
// `npm install` provides them, which is what Passenger expects.
export default defineConfig({
  build: {
    ssr: 'server/index.ts',
    outDir: 'dist/server',
    emptyOutDir: true,
    target: 'node22',
    minify: false,
    rollupOptions: { output: { entryFileNames: 'app.js', format: 'es' } },
  },
})
