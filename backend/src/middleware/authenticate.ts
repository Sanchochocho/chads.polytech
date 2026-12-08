import type { RequestHandler } from 'express';
import { sessionFromRequest } from '../modules/auth/session.js';

export const authenticate: RequestHandler = async (req, _res, next) => {
  try {
    const session = await sessionFromRequest(req);
    if (session) {
      req.authUser = session.user;
      req.authSessionId = session.sessionId;
    }
    next();
  } catch (error) {
    next(error);
  }
};
