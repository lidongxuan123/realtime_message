import 'dotenv/config';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));

export const ROOT = path.resolve(__dirname, '..');

export const config = {
  port: Number(process.env.PORT || 3000),
  timezone: process.env.TZ || 'Asia/Shanghai',
  cron: process.env.CRON_SCHEDULE || '30 7 * * *',
  cronEnabled: process.env.CRON_ENABLED !== 'false',
  publishMode: (process.env.PUBLISH_MODE || 'draft').toLowerCase(), // draft | publish | off
  headless: process.env.HEADLESS !== 'false',
  profileDir: path.resolve(ROOT, process.env.BAIJIAHAO_PROFILE || '.baijiahao-profile'),
  outputDir: path.resolve(ROOT, 'output'),
  requestTimeout: Number(process.env.REQUEST_TIMEOUT || 15000),
  retries: Number(process.env.REQUEST_RETRIES || 2),
  adminToken: process.env.ADMIN_TOKEN || '',
};
