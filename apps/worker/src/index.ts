import { Worker } from 'bullmq';

const connection = { url: process.env.REDIS_URL ?? 'redis://localhost:6379' };

// Placeholder consumer proving the queue wiring; real jobs (email, AI, execution) arrive in later phases.
const worker = new Worker('system', async (job) => ({ handled: job.name }), { connection });
worker.on('ready', () => console.log('worker ready'));

for (const sig of ['SIGINT', 'SIGTERM'] as const) process.on(sig, () => void worker.close().then(() => process.exit(0)));
