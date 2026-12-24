import {
  Controller,
  Post,
  UploadedFile,
  UseInterceptors,
  BadRequestException,
  Body,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { ScanService, OcrResponse } from './scan.service.js';
import type {
  RefineTextRequest,
  CompareProductsRequest,
} from './scan.service.js';

@Controller('scan')
export class ScanController {
  constructor(private readonly scanService: ScanService) {}

  @Post()
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: 5 * 1024 * 1024,
      },
      fileFilter: (_req, file, callback) => {
        const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];

        if (!allowedTypes.includes(file.mimetype)) {
          return callback(
            new BadRequestException('지원하지 않는 이미지 형식입니다.'),
            false,
          );
        }

        callback(null, true);
      },
    }),
  )
  async analyze(@UploadedFile() file: Express.Multer.File) {
    const result = await this.scanService.analyzeImage(file);

    return {
      status: 'ok',
      data: result,
    };
  }

  @Post('refine')
  async refineFromText(@Body() request: RefineTextRequest) {
    const result = await this.scanService.refineFromText(request);

    return {
      status: 'ok',
      data: result,
    };
  }

  @Post('ocr')
  @UseInterceptors(
    FileInterceptor('file', {
      limits: {
        fileSize: 5 * 1024 * 1024,
      },
      fileFilter: (_req, file, callback) => {
        const allowedTypes = ['image/jpeg', 'image/png', 'image/webp'];

        if (!allowedTypes.includes(file.mimetype)) {
          return callback(
            new BadRequestException('지원하지 않는 이미지 형식입니다.'),
            false,
          );
        }

        callback(null, true);
      },
    }),
  )
  async extractOcr(
    @UploadedFile() file: Express.Multer.File,
  ): Promise<OcrResponse> {
    const text = await this.scanService.extractTextFromImage(file);

    return {
      status: 'ok',
      data: { text },
    };
  }

  @Post('compare')
  async compareProducts(@Body() request: CompareProductsRequest) {
    const result = await this.scanService.compareProducts(request);

    return {
      status: 'ok',
      data: result,
    };
  }
}
