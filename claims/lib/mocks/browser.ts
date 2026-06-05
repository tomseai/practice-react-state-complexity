import { setupWorker } from 'msw/browser';
import { handlers } from './handlers';

// Browser-side MSW worker. Started by MswReady before any claim fetch runs.
export const worker = setupWorker(...handlers);
