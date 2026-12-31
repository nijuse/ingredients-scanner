import { Controller, Get } from '@nestjs/common';
import {
  HealthCheck,
  HealthCheckResult,
  HealthCheckService,
  HealthIndicatorResult,
} from '@nestjs/terminus';
import { ConfigService } from '@nestjs/config';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../../common/decorators/public.decorator.js';

@Controller()
export class HealthController {
  constructor(
    private readonly health: HealthCheckService,
    private readonly configService: ConfigService,
  ) {}

  /**
   * Liveness probe - checks if the process is alive
   * Should NOT check external dependencies (DB, APIs)
   * Only returns 200 if the application process is running
   */
  @Get('health')
  @Public()
  @SkipThrottle()
  @HealthCheck()
  async check(): Promise<HealthCheckResult> {
    return this.health.check([]);
  }

  /**
   * Readiness probe - checks if the application can handle requests
   * Checks external dependencies (config, APIs)
   * Returns 503 if not ready to serve traffic
   */
  @Get('ready')
  @Public()
  @SkipThrottle()
  @HealthCheck()
  async ready(): Promise<HealthCheckResult> {
    return this.health.check([
      () => this.checkConfig(),
    ]);
  }

  private async checkConfig(): Promise<HealthIndicatorResult> {
    const geminiApiKey = this.configService.get<string>('GEMINI_API_KEY');
    const isHealthy = !!geminiApiKey;

    return {
      config: {
        status: isHealthy ? 'up' : 'down',
        geminiApiKeyConfigured: isHealthy,
      },
    };
  }
}