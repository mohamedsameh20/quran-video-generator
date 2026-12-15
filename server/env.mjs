// Loads quran-reels/.env (gitignored) into process.env before anything reads it: put API keys
// there, e.g. PIXABAY_API_KEY=... Import this module first in every entry point.
import { existsSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const path = fileURLToPath(new URL('../.env', import.meta.url));
if (existsSync(path)) process.loadEnvFile(path);
