import { createSignalService } from './create-server.js';
import { logger } from './logger.js';

const service = createSignalService();

async function shutdown(signal: string): Promise<void> {
  logger.info('shutting down', { signal });
  try {
    await service.close();
    process.exit(0);
  } catch (error) {
    logger.error('shutdown failed', { error: String(error) });
    process.exit(1);
  }
}

process.on('SIGTERM', () => void shutdown('SIGTERM'));
process.on('SIGINT', () => void shutdown('SIGINT'));

process.on('unhandledRejection', (reason) => {
  logger.error('unhandled rejection', { reason: String(reason) });
});

service.listen().catch((error: unknown) => {
  logger.error('failed to start', { error: String(error) });
  process.exit(1);
});
