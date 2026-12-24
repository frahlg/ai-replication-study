// puppeteer och esbuild hämtas ur projektets node_modules (npm install).
import { createRequire } from 'node:module';
const PLATSER = [
  import.meta.url,
];
export const hamta = (namn) => { for (const p of PLATSER) try { return createRequire(p)(namn); } catch {} throw new Error(`${namn} saknas. Kör npm install i projektets mapp.`); };
