// Load apps/api/.env before any module reads process.env (Node >= 20.12 built-in, no dotenv needed).
// Checked relative to the compiled file: dist/env.js -> apps/api/.env, dist-e2e/src/env.js -> apps/api/.env.
import { existsSync } from 'node:fs';
import { join } from 'node:path';

const file = [join(__dirname, '..', '.env'), join(__dirname, '..', '..', '.env')].find(existsSync);
if (file) process.loadEnvFile(file);
