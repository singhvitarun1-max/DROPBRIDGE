import { randomInt, randomUUID } from 'node:crypto';
import { PAIRING_CODE_LENGTH } from '@dropbridge/protocol';

const CODE_SPACE = 10 ** PAIRING_CODE_LENGTH;

/**
 * Pairing codes come from `crypto.randomInt`, not `Math.random`.
 *
 * With a 10^6 space and codes that live for minutes, a predictable PRNG would
 * let someone else's code be guessed from a code you were issued. The cost of
 * a CSPRNG here is irrelevant; the downside of getting it wrong is a stranger
 * joining your transfer.
 */
export function generateCode(): string {
  return String(randomInt(0, CODE_SPACE)).padStart(PAIRING_CODE_LENGTH, '0');
}

/**
 * Draw a code that is not currently in use.
 *
 * Bounded retries: at realistic occupancy a collision is vanishingly unlikely,
 * and an unbounded loop would spin forever if the space ever did fill up.
 */
export function generateUniqueCode(isTaken: (code: string) => boolean, attempts = 32): string {
  for (let i = 0; i < attempts; i += 1) {
    const code = generateCode();
    if (!isTaken(code)) return code;
  }
  throw new Error('Unable to allocate a free pairing code');
}

export function generateRoomId(): string {
  return randomUUID();
}
