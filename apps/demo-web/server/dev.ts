/**
 * Local API server for development. Vite proxies /api here.
 *
 *   npm run dev:api -w @kine/demo-web
 */
import { createServer } from 'node:http';
import handler from './handler';

const port = Number(process.env.API_PORT ?? 8787);
createServer((req, res) => {
  void handler(req, res);
}).listen(port, () => {
  console.log(`API on http://localhost:${port}/api`);
});
