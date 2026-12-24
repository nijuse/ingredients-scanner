import { Injectable } from '@nestjs/common';

@Injectable()
export class AppService {
  getHealth() {
    return {
      status: 'ok',
      message: 'Ingredients Scanner API is running',
      timestamp: new Date().toISOString(),
    };
  }
}
