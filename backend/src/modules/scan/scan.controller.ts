import {
  Controller,
  Post,
  UploadedFile,
  UseInterceptors,
  BadRequestException,
  Body,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import { Throttle } from '@nestjs/throttler';
import { ScanService } from './scan.service.js';
import {
  refineTextSchema,
  compareProductsSchema,
  type RefineTextRequest,
  type CompareProductsRequest,
} from './scan.schemas.js';

const MAX_FILE_SIZE = 5 * 1024 * 1024;
const ALLOWED_MIME_TYPES = ['image/jpeg', 'image/png', 'image/webp'];

// Magic bytes for file type validation
const FILE_SIGNATURES: Record<string, number[][]> = {
  'image/jpeg': [[0xff, 0xd8, 0xff]],
  'image/png': [[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
  'image/webp': [[0x52, 0x49, 0x46, 0x46]], // RIFF header, need to check "WEBP" at offset 8
};

function validateFileSignature(buffer: Buffer, mimetype: string): boolean {
  const signatures = FILE_SIGNATURES[mimetype];
  if (!signatures) return false;

  // Special handling for WebP (RIFF container)
  if (mimetype === 'image/webp') {
    return buffer.length >= 12 &&
      buffer[0] === 0x52 && buffer[1] === 0x49 && buffer[2] === 0x46 && buffer[3] === 0x46 &&
      buffer[8] === 0x57 && buffer[9] === 0x45 && buffer[10] === 0x42 && buffer[11] === 0x50;
  }

  return signatures.some((sig) =>
    sig.every((byte, index) => buffer[index] === byte),
  );
}

const fileInterceptor = FileInterceptor('file', {
  limits: {
    fileSize: MAX_FILE_SIZE,
  },
  fileFilter: (_req, file, callback) => {
    if (!ALLOWED_MIME_TYPES.includes(file.mimetype)) {
      return callback(
        new BadRequestException('지원하지 않는 이미지 형식입니다. (JPEG, PNG, WEBP만 가능)'),
        false,
      );
    }
    callback(null, true);
  },
});

@Controller('scan')
export class ScanController {
  constructor(private readonly scanService: ScanService) {}

  @Post()
  @UseInterceptors(fileInterceptor)
  @Throttle({ default: { ttl: 60000, limit: 20 } })
  async analyze(@UploadedFile() file: Express.Multer.File) {
    if (!file) {
      throw new BadRequestException('이미지를 첨부해주세요.');
    }
    // Additional validation: file content vs MIME type mismatch
    if (file.buffer && !validateFileSignature(file.buffer, file.mimetype)) {
      throw new BadRequestException('파일 내용과 형식이 일치하지 않습니다.');
    }

    const result = await this.scanService.analyzeImage(file);

    return {
      status: 'ok' as const,
      data: result,
    };
  }

  @Post('refine')
  @Throttle({ default: { ttl: 60000, limit: 30 } })
  async refineFromText(
    @Body({ schema: refineTextSchema }) request: RefineTextRequest,
  ) {
    const result = await this.scanService.refineFromText(request);

    return {
      status: 'ok' as const,
      data: result,
    };
  }

  @Post('ocr')
  @UseInterceptors(fileInterceptor)
  @Throttle({ default: { ttl: 60000, limit: 20 } })
  async extractOcr(
    @UploadedFile() file: Express.Multer.File,
  ): Promise<{ status: 'ok'; data: { text: string } }> {
    if (!file) {
      throw new BadRequestException('이미지를 첨부해주세요.');
    }
    // Additional validation: file content vs MIME type mismatch
    if (file.buffer && !validateFileSignature(file.buffer, file.mimetype)) {
      throw new BadRequestException('파일 내용과 형식이 일치하지 않습니다.');
    }

    const text = await this.scanService.extractTextFromImage(file);

    return {
      status: 'ok',
      data: { text },
    };
  }

  @Post('compare')
  @Throttle({ default: { ttl: 60000, limit: 30 } })
  async compareProducts(
    @Body({ schema: compareProductsSchema }) request: CompareProductsRequest,
  ) {
    const result = await this.scanService.compareProducts(request);

    return {
      status: 'ok' as const,
      data: result,
    };
  }
}