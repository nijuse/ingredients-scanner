import { Test, TestingModule } from '@nestjs/testing';
import { BadRequestException, InternalServerErrorException } from '@nestjs/common';
import { ScanService } from './scan.service.js';
import { AIService } from './ai.service.js';
import type { AIRefinedResult } from './ai.service.js';

// Mock AIService methods
const mockAIService = {
  extractTextFromImage: vi.fn(),
  refineFromText: vi.fn(),
  classifyIngredients: vi.fn(),
};

describe('ScanService', () => {
  let service: ScanService;
  let aiService: typeof mockAIService;

  beforeEach(async () => {
    vi.clearAllMocks();

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        ScanService,
        { provide: AIService, useValue: mockAIService },
      ],
    }).compile();

    service = module.get<ScanService>(ScanService);
    aiService = module.get(AIService);
  });

  describe('analyzeImage', () => {
    const mockFile = {
      originalname: 'test.jpg',
      mimetype: 'image/jpeg',
      size: 1024 * 1024,
      buffer: Buffer.from('fake-image-data'),
    } as Express.Multer.File;

    const mockAIResult: AIRefinedResult = {
      ingredients: ['밀가루', '설탕', '정제수'],
      safetyClassification: {
        safe: [{ name: '정제수', category: 'safe', reason: '물' }],
        moderate: [{ name: '설탕', category: 'moderate', reason: '당류' }],
        avoid: [],
        allergen: [{ name: '밀가루', category: 'allergen', reason: '밀 알레르기' }],
      },
      productSafetyClassification: {
        category: 'moderate',
        reason: '알레르기 유발 원재료 포함',
      },
    };

    it('should analyze image successfully', async () => {
      aiService.extractTextFromImage.mockResolvedValue('원재료: 밀가루, 설탕, 정제수');
      aiService.refineFromText.mockResolvedValue(mockAIResult);

      const result = await service.analyzeImage(mockFile);

      expect(result).toEqual(mockAIResult);
      expect(aiService.extractTextFromImage).toHaveBeenCalledWith(mockFile, {});
      expect(aiService.refineFromText).toHaveBeenCalledWith(
        '원재료: 밀가루, 설탕, 정제수',
        [],
        [],
        {},
      );
    });

    it('should throw BadRequestException when file is missing', async () => {
      await expect(service.analyzeImage(null as any)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should throw BadRequestException when file buffer is empty', async () => {
      const emptyFile = { ...mockFile, buffer: Buffer.from('') };
      await expect(service.analyzeImage(emptyFile)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should throw BadRequestException for unsupported mime type', async () => {
      const invalidFile = { ...mockFile, mimetype: 'image/gif' };
      await expect(service.analyzeImage(invalidFile)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should throw BadRequestException for file size > 5MB', async () => {
      const largeFile = { ...mockFile, size: 6 * 1024 * 1024, buffer: Buffer.alloc(6 * 1024 * 1024) };
      await expect(service.analyzeImage(largeFile)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should throw InternalServerErrorException when AI service fails', async () => {
      aiService.extractTextFromImage.mockRejectedValue(new Error('AI Error'));

      await expect(service.analyzeImage(mockFile)).rejects.toThrow(
        InternalServerErrorException,
      );
    });
  });

  describe('refineFromText', () => {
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

    it('should refine text successfully', async () => {
      aiService.refineFromText.mockResolvedValue(mockAIResult);

      const request = {
        rawOcrText: '원재료: 밀가루, 설탕, 정제수',
        parsedIngredients: ['밀가루'],
        uncertainIngredients: [],
      };

      const result = await service.refineFromText(request);

      expect(result).toEqual(mockAIResult);
      expect(aiService.refineFromText).toHaveBeenCalledWith(
        '원재료: 밀가루, 설탕, 정제수',
        ['밀가루'],
        [],
        {},
      );
    });

    it('should throw BadRequestException when rawOcrText is empty', async () => {
      await expect(
        service.refineFromText({ rawOcrText: '', parsedIngredients: [], uncertainIngredients: [] }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException when rawOcrText is whitespace only', async () => {
      await expect(
        service.refineFromText({ rawOcrText: '   ', parsedIngredients: [], uncertainIngredients: [] }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException when parsedIngredients is invalid', async () => {
      await expect(
        service.refineFromText({
          rawOcrText: 'test',
          parsedIngredients: ['valid', ''] as any,
          uncertainIngredients: [],
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException when uncertainIngredients is invalid', async () => {
      await expect(
        service.refineFromText({
          rawOcrText: 'test',
          parsedIngredients: [],
          uncertainIngredients: ['valid', ''] as any,
        }),
      ).rejects.toThrow(BadRequestException);
    });

    it('should handle undefined parsedIngredients and uncertainIngredients', async () => {
      aiService.refineFromText.mockResolvedValue(mockAIResult);

      await service.refineFromText({
        rawOcrText: 'test',
        parsedIngredients: undefined,
        uncertainIngredients: undefined,
      });

      expect(aiService.refineFromText).toHaveBeenCalledWith('test', [], [], {});
    });
  });

  describe('extractTextFromImage', () => {
    const mockFile = {
      originalname: 'test.jpg',
      mimetype: 'image/jpeg',
      size: 1024 * 1024,
      buffer: Buffer.from('fake-image-data'),
    } as Express.Multer.File;

    it('should extract text successfully', async () => {
      aiService.extractTextFromImage.mockResolvedValue('추출된 텍스트');

      const result = await service.extractTextFromImage(mockFile);

      expect(result).toBe('추출된 텍스트');
      expect(aiService.extractTextFromImage).toHaveBeenCalledWith(mockFile);
    });

    it('should throw BadRequestException when file is missing', async () => {
      await expect(service.extractTextFromImage(null as any)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should throw InternalServerErrorException when AI service fails', async () => {
      aiService.extractTextFromImage.mockRejectedValue(new Error('AI Error'));

      await expect(service.extractTextFromImage(mockFile)).rejects.toThrow(
        InternalServerErrorException,
      );
    });
  });

  describe('compareProducts', () => {
    const mockClassification = {
      productClassification: {
        category: 'moderate' as const,
        reason: '당류와 나트륨 주의',
      },
      ingredientClassifications: [
        { name: '밀가루', category: 'allergen' as const, reason: '밀 알레르기' },
        { name: '설탕', category: 'moderate' as const, reason: '당류' },
        { name: '정제수', category: 'safe' as const, reason: '물' },
        { name: '소금', category: 'moderate' as const, reason: '나트륨' },
      ],
    };

    it('should compare products successfully', async () => {
      aiService.classifyIngredients.mockResolvedValue(mockClassification);

      const request = {
        products: [
          { productName: '제품A', ingredients: ['밀가루', '설탕', '정제수'] },
          { productName: '제품B', ingredients: ['밀가루', '소금', '정제수'] },
        ],
      };

      const result = await service.compareProducts(request);

      expect(result.products).toHaveLength(2);
      expect(result.products[0].name).toBe('제품A');
      expect(result.products[1].name).toBe('제품B');
      expect(result.recommendation.productName).toBeDefined();
      expect(result.recommendation.reason).toBeDefined();
      expect(aiService.classifyIngredients).toHaveBeenCalledWith(
        ['밀가루', '설탕', '정제수', '소금'],
        {},
      );
    });

    it('should throw BadRequestException when products array is missing', async () => {
      await expect(service.compareProducts({ products: [] } as any)).rejects.toThrow(
        BadRequestException,
      );
    });

    it('should throw BadRequestException when less than 2 products', async () => {
      await expect(
        service.compareProducts({ products: [{ productName: 'A', ingredients: ['a'] }] } as any),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException when product name is missing', async () => {
      await expect(
        service.compareProducts({
          products: [
            { productName: 'A', ingredients: ['a'] },
            { productName: '', ingredients: ['b'] },
          ],
        } as any),
      ).rejects.toThrow(BadRequestException);
    });

    it('should throw BadRequestException when ingredients array is empty', async () => {
      await expect(
        service.compareProducts({
          products: [
            { productName: 'A', ingredients: ['a'] },
            { productName: 'B', ingredients: [] },
          ],
        } as any),
      ).rejects.toThrow(BadRequestException);
    });

    it('should handle unknown ingredients as moderate', async () => {
      const classificationWithUnknown = {
        ...mockClassification,
        ingredientClassifications: mockClassification.ingredientClassifications.filter(
          (i) => i.name !== '소금',
        ),
      };
      aiService.classifyIngredients.mockResolvedValue(classificationWithUnknown);

      const request = {
        products: [
          { productName: 'A', ingredients: ['밀가루', '설탕'] },
          { productName: 'B', ingredients: ['소금', '정제수'] }, // 소금은 분류되지 않음
        ],
      };

      const result = await service.compareProducts(request);

      // 소금은 unknown으로 moderate 처리
      const productB = result.products.find((p) => p.name === 'B');
      expect(productB?.moderate).toBeGreaterThan(0);
    });

    it('should throw InternalServerErrorException when AI service fails', async () => {
      aiService.classifyIngredients.mockRejectedValue(new Error('AI Error'));

      const request = {
        products: [
          { productName: 'A', ingredients: ['a'] },
          { productName: 'B', ingredients: ['b'] },
        ],
      };

      await expect(service.compareProducts(request)).rejects.toThrow(
        InternalServerErrorException,
      );
    });
  });
});