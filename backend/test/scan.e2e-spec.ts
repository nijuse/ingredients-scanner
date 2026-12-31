import { Test, TestingModule } from '@nestjs/testing';
import { INestApplication, ValidationPipe, StandardSchemaValidationPipe } from '@nestjs/common';
import request from 'supertest';
import { App } from 'supertest/types.js';
import { AppModule } from '../src/app.module.js';
import { ScanService } from '../src/modules/scan/scan.service.js';
import type { AIRefinedResult } from '../src/modules/scan/ai.service.js';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter.js';

// Helper to create valid image buffers with correct magic bytes
const createJpegBuffer = (size = 1024): Buffer => {
  const buffer = Buffer.alloc(size);
  // JPEG magic bytes: FF D8 FF
  buffer[0] = 0xff;
  buffer[1] = 0xd8;
  buffer[2] = 0xff;
  return buffer;
};

const createPngBuffer = (size = 1024): Buffer => {
  const buffer = Buffer.alloc(size);
  // PNG magic bytes: 89 50 4E 47 0D 0A 1A 0A
  buffer[0] = 0x89;
  buffer[1] = 0x50;
  buffer[2] = 0x4e;
  buffer[3] = 0x47;
  buffer[4] = 0x0d;
  buffer[5] = 0x0a;
  buffer[6] = 0x1a;
  buffer[7] = 0x0a;
  return buffer;
};

const createWebpBuffer = (size = 1024): Buffer => {
  const buffer = Buffer.alloc(size);
  // WebP magic bytes: RIFF....WEBP
  buffer[0] = 0x52; // R
  buffer[1] = 0x49; // I
  buffer[2] = 0x46; // F
  buffer[3] = 0x46; // F
  // File size at offset 4-7 (little endian)
  buffer[8] = 0x57; // W
  buffer[9] = 0x45; // E
  buffer[10] = 0x42; // B
  buffer[11] = 0x50; // P
  return buffer;
};

const createGifBuffer = (size = 1024): Buffer => {
  const buffer = Buffer.alloc(size);
  // GIF magic bytes: GIF87a or GIF89a
  buffer[0] = 0x47; // G
  buffer[1] = 0x49; // I
  buffer[2] = 0x46; // F
  buffer[3] = 0x38; // 8
  buffer[4] = 0x37; // 7
  buffer[5] = 0x61; // a
  return buffer;
};

describe('ScanController (e2e)', () => {
  let app: INestApplication<App>;
  let scanService: ScanService;

  const mockAIResult: AIRefinedResult = {
    ingredients: ['밀가루(밀, 글루텐)', '설탕', '정제수'],
    safetyClassification: {
      safe: [{ name: '정제수', category: 'safe', reason: '물' }],
      moderate: [{ name: '설탕', category: 'moderate', reason: '당류' }],
      avoid: [],
      allergen: [{ name: '밀가루(밀, 글루텐)', category: 'allergen', reason: '밀 알레르기' }],
    },
    productSafetyClassification: {
      category: 'moderate',
      reason: '알레르기 유발 원재료 포함',
    },
  };

  beforeEach(async () => {
    const moduleFixture: TestingModule = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(ScanService)
      .useValue({
        analyzeImage: vi.fn().mockResolvedValue(mockAIResult),
        refineFromText: vi.fn().mockResolvedValue(mockAIResult),
        extractTextFromImage: vi.fn().mockResolvedValue('추출된 텍스트'),
        compareProducts: vi.fn().mockResolvedValue({
          products: [
            { name: '제품A', safe: 1, moderate: 1, avoid: 0, score: 2.5 },
            { name: '제품B', safe: 1, moderate: 1, avoid: 0, score: 2.5 },
          ],
          recommendation: {
            productName: '제품A',
            reason: '추천 이유',
          },
        }),
      })
      .compile();

    app = moduleFixture.createNestApplication();

    // Apply same global configuration as main.ts
    app.setGlobalPrefix('api', {
      exclude: ['health', 'ready'],
    });

    app.useGlobalPipes(
      new StandardSchemaValidationPipe(),
    );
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
    app.useGlobalFilters(new HttpExceptionFilter());

    await app.init();

    scanService = moduleFixture.get<ScanService>(ScanService);
  });

  afterEach(async () => {
    await app.close();
  });

  describe('POST /api/scan', () => {
    it('should analyze image and return result', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/scan')
        .attach('file', createJpegBuffer(), 'test.jpg')
        .expect(201);

      expect(response.body.status).toBe('ok');
      expect(response.body.data).toEqual(mockAIResult);
      expect(scanService.analyzeImage).toHaveBeenCalled();
    });

    it('should return 400 for missing file', async () => {
      await request(app.getHttpServer())
        .post('/api/scan')
        .expect(400);
    });

    it('should return 400 for unsupported file type', async () => {
      await request(app.getHttpServer())
        .post('/api/scan')
        .attach('file', createGifBuffer(), 'test.gif')
        .expect(400);
    });

    it('should return 413 for file size > 5MB (server payload limit)', async () => {
      const largeBuffer = createJpegBuffer(6 * 1024 * 1024);
      await request(app.getHttpServer())
        .post('/api/scan')
        .attach('file', largeBuffer, 'large.jpg')
        .expect(413);
    });
  });

  describe('POST /api/scan/refine', () => {
    it('should refine text and return result', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/scan/refine')
        .send({
          rawOcrText: '원재료: 밀가루, 설탕, 정제수',
          parsedIngredients: ['밀가루'],
          uncertainIngredients: [],
        })
        .expect(201);

      expect(response.body.status).toBe('ok');
      expect(response.body.data).toEqual(mockAIResult);
      expect(scanService.refineFromText).toHaveBeenCalledWith({
        rawOcrText: '원재료: 밀가루, 설탕, 정제수',
        parsedIngredients: ['밀가루'],
        uncertainIngredients: [],
      });
    });

    it('should return 400 for missing rawOcrText', async () => {
      await request(app.getHttpServer())
        .post('/api/scan/refine')
        .send({
          parsedIngredients: ['밀가루'],
        })
        .expect(400);
    });

    it('should return 400 for empty rawOcrText', async () => {
      await request(app.getHttpServer())
        .post('/api/scan/refine')
        .send({
          rawOcrText: '',
          parsedIngredients: [],
        })
        .expect(400);
    });

    it('should return 400 for invalid parsedIngredients', async () => {
      await request(app.getHttpServer())
        .post('/api/scan/refine')
        .send({
          rawOcrText: 'test',
          parsedIngredients: ['valid', ''],
        })
        .expect(400);
    });
  });

  describe('POST /api/scan/ocr', () => {
    it('should extract OCR text from image', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/scan/ocr')
        .attach('file', createJpegBuffer(), 'test.jpg')
        .expect(201);

      expect(response.body.status).toBe('ok');
      expect(response.body.data.text).toBe('추출된 텍스트');
      expect(scanService.extractTextFromImage).toHaveBeenCalled();
    });

    it('should return 400 for missing file', async () => {
      await request(app.getHttpServer())
        .post('/api/scan/ocr')
        .expect(400);
    });
  });

  describe('POST /api/scan/compare', () => {
    it('should compare products and return recommendation', async () => {
      const response = await request(app.getHttpServer())
        .post('/api/scan/compare')
        .send({
          products: [
            { productName: '제품A', ingredients: ['밀가루', '설탕', '정제수'] },
            { productName: '제품B', ingredients: ['밀가루', '소금', '정제수'] },
          ],
        })
        .expect(201);

      expect(response.body.status).toBe('ok');
      expect(response.body.data.products).toHaveLength(2);
      expect(response.body.data.recommendation).toBeDefined();
      expect(scanService.compareProducts).toHaveBeenCalled();
    });

    it('should return 400 for less than 2 products', async () => {
      await request(app.getHttpServer())
        .post('/api/scan/compare')
        .send({
          products: [{ productName: 'A', ingredients: ['a'] }],
        })
        .expect(400);
    });

    it('should return 400 for missing product name', async () => {
      await request(app.getHttpServer())
        .post('/api/scan/compare')
        .send({
          products: [
            { productName: 'A', ingredients: ['a'] },
            { productName: '', ingredients: ['b'] },
          ],
        })
        .expect(400);
    });

    it('should return 400 for empty ingredients', async () => {
      await request(app.getHttpServer())
        .post('/api/scan/compare')
        .send({
          products: [
            { productName: 'A', ingredients: ['a'] },
            { productName: 'B', ingredients: [] },
          ],
        })
        .expect(400);
    });
  });
});