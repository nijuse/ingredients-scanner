import { Module } from '@nestjs/common';
import { ScanController } from './scan.controller.js';
import { ScanService } from './scan.service.js';
import { AIService } from './ai.service.js';

@Module({
  controllers: [ScanController],
  providers: [ScanService, AIService],
})
export class ScanModule {}
