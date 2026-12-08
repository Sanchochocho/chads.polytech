import type { User } from '@prisma/client';
import type { Logger } from 'pino';

declare global {
  namespace Express {
    interface Request {
      authUser?: Pick<User, 'id' | 'username' | 'email' | 'isAdultConfirmed'>;
      authSessionId?: string;
      /** Request-scoped logger added by pino-http middleware. */
      log?: Logger;
    }
  }
}
export {};
