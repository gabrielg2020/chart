import pino from 'pino';
import { Config } from '../config/index.ts';

export const Logger = pino({ level: Config.application.logLevel });
