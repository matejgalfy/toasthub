import { createParamDecorator, type ExecutionContext, SetMetadata } from '@nestjs/common';
import type { FastifyRequest } from 'fastify';

import { AppError } from '../../common/errors/app-error';
import type { AuthSession, AuthUser } from './auth.config';

declare module 'fastify' {
  interface FastifyRequest {
    /** Set by `SessionGuard` on every route that isn't `@Public()`. */
    auth?: Pick<AuthSession, 'session' | 'user'>;
  }
}

export const IS_PUBLIC = 'toasthub:isPublic';
export const IS_OPTIONAL_AUTH = 'toasthub:isOptionalAuth';

/** Opts a route or controller out of the global `SessionGuard`. */
export const Public = () => SetMetadata(IS_PUBLIC, true);

/** Allows anonymous access while still resolving an active session into `request.auth` when present. */
export const OptionalAuth = () => SetMetadata(IS_OPTIONAL_AUTH, true);

/** The signed-in, active user. Only valid behind `SessionGuard`. */
export const CurrentUser = createParamDecorator((_data: unknown, context: ExecutionContext) => {
  const user = context.switchToHttp().getRequest<FastifyRequest>().auth?.user;
  if (!user) throw new AppError('UNAUTHENTICATED', 'Authentication required');
  return user satisfies AuthUser;
});

/** The signed-in, active user when present, or `null` on `@OptionalAuth()` routes. */
export const OptionalUser = createParamDecorator((_data: unknown, context: ExecutionContext) => {
  const user = context.switchToHttp().getRequest<FastifyRequest>().auth?.user ?? null;
  return user satisfies AuthUser | null;
});
