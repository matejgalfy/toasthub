import { Body, Controller, Get, Put, Query } from '@nestjs/common';
import { ApiBearerAuth, ApiCookieAuth } from '@nestjs/swagger';
import {
  pageQuerySchema,
  submitTotwVoteSchema,
  type ToastOfTheWeekPage,
  toastOfTheWeekPageSchema,
  type TotwVoteState,
  totwVoteStateSchema,
} from '@toasthub/shared';
import { createZodDto, ZodResponse } from 'nestjs-zod';

import type { AuthUser } from '../auth/auth.config';
import { CurrentUser } from '../auth/auth.decorators';
import { TotwService } from './totw.service';

class ToastOfTheWeekPageDto extends createZodDto(toastOfTheWeekPageSchema) {}
class PageQueryDto extends createZodDto(pageQuerySchema) {}
class TotwVoteStateDto extends createZodDto(totwVoteStateSchema) {}
class SubmitTotwVoteDto extends createZodDto(submitTotwVoteSchema) {}

@ApiCookieAuth()
@ApiBearerAuth()
@Controller('toast-of-the-week')
export class TotwController {
  constructor(private readonly totw: TotwService) {}

  /** Every finalized week, newest first: the winner, no winner, or a winner removed since. */
  @Get()
  @ZodResponse({ status: 200, type: ToastOfTheWeekPageDto })
  history(@Query() query: PageQueryDto): Promise<ToastOfTheWeekPage> {
    return this.totw.history(query);
  }

  /** Anonymous Sunday ballot for the current week, excluding the caller's own toasts (BR-TOTW-2). */
  @Get('vote')
  @ZodResponse({ status: 200, type: TotwVoteStateDto })
  getVoteState(@CurrentUser() user: AuthUser): Promise<TotwVoteState> {
    return this.totw.getVoteState(user.id);
  }

  /** Replaces the caller's ranked top-3 Sunday ballot (`[]` clears all picks). */
  @Put('vote')
  @ZodResponse({ status: 200, type: TotwVoteStateDto })
  submitVote(
    @CurrentUser() user: AuthUser,
    @Body() body: SubmitTotwVoteDto,
  ): Promise<TotwVoteState> {
    return this.totw.submitVote(user.id, body.toastIds);
  }
}
