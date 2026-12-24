import { join } from 'node:path';
import dotenv from 'dotenv';
import { ApiRoot, loadConfig } from './load.ts';

dotenv.config({ path: [join(ApiRoot, '.env'), join(ApiRoot, '../../.env')], quiet: true });

export const Config = loadConfig(process.env);
export * from './types.ts';
