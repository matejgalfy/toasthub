import { randomInt } from 'node:crypto';

import { Module } from '@nestjs/common';

import { AchievementsModule } from '../achievements/achievements.module';
import { MailModule } from '../mail/mail.module';
import { StorageModule } from '../storage/storage.module';
import type { RandomIndex } from './totw-draw';
import { TotwController } from './totw.controller';
import { TOTW_CLOCK, TOTW_RANDOM, type TotwClock, TotwService } from './totw.service';

@Module({
  imports: [AchievementsModule, MailModule, StorageModule],
  controllers: [TotwController],
  providers: [
    TotwService,
    { provide: TOTW_RANDOM, useValue: ((n) => randomInt(n)) satisfies RandomIndex },
    { provide: TOTW_CLOCK, useValue: (() => new Date()) satisfies TotwClock },
  ],
  exports: [TotwService],
})
export class TotwModule {}
