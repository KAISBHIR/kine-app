import { defineConfig } from 'vite';
import { fileURLToPath } from 'node:url';

const r = (p: string) => fileURLToPath(new URL(p, import.meta.url));

export default defineConfig({
  resolve: {
    alias: {
      '@kine/shared': r('../../packages/shared/src/index.ts'),
      '@kine/movement-engine': r('../../packages/movement-engine/src/index.ts'),
      '@kine/exercise-library': r('../../packages/exercise-library/src/index.ts'),
      // More specific first: Vite matches aliases in order.
      '@kine/pose-source/web': r('../../packages/pose-source/src/web.ts'),
      '@kine/pose-source': r('../../packages/pose-source/src/index.ts'),
    },
  },
  server: {
    host: true,
    port: 5173,
    // The API runs separately in dev (npm run dev:api); same origin for cookies.
    proxy: { '/api': 'http://localhost:8787' },
  },
  build: {
    rollupOptions: {
      // Two pages: the patient app (/) and the physio dashboard (/pro).
      input: { main: r('./index.html'), pro: r('./pro.html') },
    },
  },
  optimizeDeps: {
    exclude: ['@mediapipe/tasks-vision'],
  },
});
