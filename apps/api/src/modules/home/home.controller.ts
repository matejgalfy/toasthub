import { Controller, Get, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth } from '@nestjs/swagger';
import { homeQuerySchema, type HomeResponse, homeResponseSchema } from '@toasthub/shared';
import { createZodDto, ZodResponse } from 'nestjs-zod';

import type { AuthUser } from '../auth/auth.config';
import { OptionalAuth, OptionalUser } from '../auth/auth.decorators';
import { HomeService } from './home.service';

class HomeQueryDto extends createZodDto(homeQuerySchema) {}
class HomeResponseDto extends createZodDto(homeResponseSchema) {}

@ApiCookieAuth()
@ApiBearerAuth()
@Controller('home')
export class HomeController {
  constructor(private readonly homeService: HomeService) {}

  /** Everything the home screen shows in one call: counts, streaks (signed-in only), the fact and last week's winner. */
  @Get()
  @OptionalAuth()
  @ZodResponse({ status: 200, type: HomeResponseDto })
  async get(
    @OptionalUser() user: AuthUser | null,
    @Query() query: HomeQueryDto,
  ): Promise<HomeResponse> {
    return this.homeService.get(user?.id ?? null, query.locale);
  }
}
