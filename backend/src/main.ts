import { NestFactory } from '@nestjs/core';
import { ValidationPipe, StandardSchemaValidationPipe } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { SwaggerModule, DocumentBuilder } from '@nestjs/swagger';
import { AppModule } from './app.module.js';
import { HttpExceptionFilter } from './common/filters/http-exception.filter.js';

function parseCorsOrigin(corsOrigin: string): string[] {
  if (!corsOrigin || corsOrigin.trim() === '') {
    return [];
  }
  // Split by comma, trim each, filter out empty strings
  return corsOrigin
    .split(',')
    .map((o) => o.trim())
    .filter((o) => o.length > 0);
}

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule);

  const configService = app.get(ConfigService);
  const port = configService.get<number>('PORT') ?? 3000;
  const corsOrigin = configService.get<string>('CORS_ORIGIN') ?? '*';
  const nodeEnv = configService.get<string>('NODE_ENV') ?? 'development';
  const trustProxy = configService.get<number>('TRUST_PROXY') ?? 0;

  // Global prefix (health/ready excluded)
  app.setGlobalPrefix('api', {
    exclude: ['health', 'ready'],
  });

  // CORS - validate and parse CORS_ORIGIN
  const allowedOrigins = parseCorsOrigin(corsOrigin);

  if (nodeEnv === 'production') {
    if (allowedOrigins.length === 0 || allowedOrigins.includes('*')) {
      throw new Error('CORS_ORIGIN must be set to specific domain(s) in production (no wildcards or empty)');
    }
    app.enableCors({
      origin: allowedOrigins,
      credentials: true,
    });
  } else {
    // Development: allow all origins for flexibility
    app.enableCors({
      origin: true,
      credentials: true,
    });
  }

  // Global validation pipe with Zod (StandardSchemaValidationPipe)
  app.useGlobalPipes(
    new StandardSchemaValidationPipe(),
  );

  // Also apply standard validation for whitelist/transform
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
      transformOptions: {
        enableImplicitConversion: true,
      },
    }),
  );

  // Global exception filter
  app.useGlobalFilters(new HttpExceptionFilter());

  // Swagger/OpenAPI - only in non-production or with explicit config
  if (nodeEnv !== 'production' || configService.get('SWAGGER_ENABLED') === 'true') {
    const swaggerConfig = new DocumentBuilder()
      .setTitle('Ingredients Scanner API')
      .setDescription('AI-powered food ingredient analysis API')
      .setVersion('1.0')
      .addBearerAuth()
      .build();

    const document = SwaggerModule.createDocument(app, swaggerConfig);
    SwaggerModule.setup('docs', app, document, {
      swaggerOptions: {
        persistAuthorization: true,
      },
    });
  }

  // Trust proxy for rate limiting behind load balancer
  // Only trust proxy if explicitly configured (TRUST_PROXY > 0)
  // This prevents IP spoofing when not behind a known proxy
  if (trustProxy > 0) {
    app.getHttpAdapter().getInstance().set('trust proxy', trustProxy);
  }

  // Graceful shutdown
  app.enableShutdownHooks();

  // HTTP server keep-alive for load balancers
  const httpServer = app.getHttpServer();
  httpServer.keepAliveTimeout = 65000;
  httpServer.headersTimeout = 66000;

  await app.listen(port, '0.0.0.0');
  console.log(`Server running on port ${port}`);
  console.log(`Environment: ${nodeEnv}`);
  if (nodeEnv !== 'production' || configService.get('SWAGGER_ENABLED') === 'true') {
    console.log(`API docs available at http://localhost:${port}/docs`);
  }
}

bootstrap();