import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module.js';

async function bootstrap() {
  const app = await NestFactory.create(AppModule);
  // 모바일 앱의 서버 접근 허용
  await app.listen(3000, '0.0.0.0');
  console.log('Server running on port 3000');
  // await app.listen(process.env.PORT ?? 3000);
}
await bootstrap();
