import { config } from 'zod';

// Zod would otherwise try to compile its checks as each one is defined. The content policy blocks
// that and reports it, so this has to be the first import, before any schema exists.
config({ jitless: true });
