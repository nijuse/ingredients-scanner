import {
  BadRequestException,
  HttpException,
  Injectable,
  InternalServerErrorException,
  Logger,
} from '@nestjs/common';
import { AIService } from './ai.service.js';
import type { AIRefinedResult, AIModelContext } from './ai.service.js';

export interface ScanResponse {
  status: 'ok';
  data: AIRefinedResult;
}

export interface RefineTextRequest {
  rawOcrText: string;
  parsedIngredients?: string[];
  uncertainIngredients?: string[];
}

export interface OcrResponse {
  status: 'ok';
  data: {
    text: string;
  };
}

export interface CompareProductRequest {
  productName: string;
  ingredients: string[];
}

export interface CompareProductsRequest {
  products: CompareProductRequest[];
}

export interface CompareProductResult {
  name: string;
  safe: number;
  moderate: number;
  avoid: number;
  score: number;
}

export interface CompareProductsResponse {
  products: CompareProductResult[];
  recommendation: {
    productName: string;
    reason: string;
  };
}

@Injectable()
export class ScanService {
  private readonly maxFileSize = 5 * 1024 * 1024;

  private readonly allowedMimeTypes = ['image/jpeg', 'image/png', 'image/webp'];

  private readonly logger = new Logger(ScanService.name);

  constructor(private readonly aiService: AIService) {}

  /**
   * 이미지 분석
   * 이미지 업로드 → OCR → 원재료 추출 → 안전성 분류
   */
  async analyzeImage(file: Express.Multer.File): Promise<AIRefinedResult> {
    this.validateImage(file);

    try {
      const context: AIModelContext = {};

      const rawOcrText = await this.aiService.extractTextFromImage(
        file,
        context,
      );

      return await this.aiService.refineFromText(rawOcrText, [], [], context);
    } catch (error) {
      this.handleError(error, '이미지 분석 중 오류가 발생했습니다.', {
        fileName: file?.originalname,
        mimeType: file?.mimetype,
        fileSize: file?.size,
      });
    }
  }

  /**
   * OCR 텍스트 기반 원재료 분석
   */
  async refineFromText(request: RefineTextRequest): Promise<AIRefinedResult> {
    if (
      !request ||
      typeof request.rawOcrText !== 'string' ||
      !request.rawOcrText.trim()
    ) {
      throw new BadRequestException('OCR 텍스트가 필요합니다.');
    }

    const parsedIngredients = this.validateIngredientArray(
      request.parsedIngredients,
      'parsedIngredients',
    );

    const uncertainIngredients = this.validateIngredientArray(
      request.uncertainIngredients,
      'uncertainIngredients',
    );

    try {
      const context: AIModelContext = {};

      return await this.aiService.refineFromText(
        request.rawOcrText,
        parsedIngredients,
        uncertainIngredients,
        context,
      );
    } catch (error) {
      this.handleError(error, '텍스트 분석 중 오류가 발생했습니다.', {
        rawOcrTextLength: request.rawOcrText?.length,
        parsedIngredientsCount: parsedIngredients.length,
        uncertainIngredientsCount: uncertainIngredients.length,
      });
    }
  }

  /**
   * 이미지 OCR만 수행
   */
  async extractTextFromImage(file: Express.Multer.File): Promise<string> {
    this.validateImage(file);

    try {
      return await this.aiService.extractTextFromImage(file);
    } catch (error) {
      this.handleError(error, '이미지에서 텍스트 추출 중 오류가 발생했습니다.');
    }
  }

  /**
   * 원재료 배열 검증
   */
  private validateIngredientArray(
    ingredients: string[] | undefined,
    fieldName: string,
  ): string[] {
    if (ingredients === undefined) {
      return [];
    }

    if (
      !Array.isArray(ingredients) ||
      !ingredients.every(
        (item) => typeof item === 'string' && item.trim().length > 0,
      )
    ) {
      throw new BadRequestException(
        `${fieldName} 형식이 올바르지 않습니다. 문자열 배열이어야 합니다.`,
      );
    }

    return ingredients.map((item) => item.trim());
  }

  /**
   * 이미지 파일 기본 검증
   */
  private validateImage(file: Express.Multer.File): void {
    if (!file) {
      throw new BadRequestException('이미지를 첨부해주세요.');
    }

    if (!file.buffer || file.buffer.length === 0) {
      throw new BadRequestException('이미지 파일이 비어 있습니다.');
    }

    if (!this.allowedMimeTypes.includes(file.mimetype)) {
      throw new BadRequestException(
        'JPEG, PNG, WEBP 형식의 이미지만 업로드할 수 있습니다.',
      );
    }

    if (
      file.buffer.length > this.maxFileSize ||
      (typeof file.size === 'number' && file.size > this.maxFileSize)
    ) {
      throw new BadRequestException(
        '이미지 파일은 5MB 이하만 업로드할 수 있습니다.',
      );
    }
  }

  /**
   * 예외 처리
   */
  private handleError(
    error: unknown,
    message: string,
    context?: Record<string, unknown>,
  ): never {
    if (error instanceof HttpException) {
      throw error;
    }

    this.logger.error(message, {
      error: error instanceof Error ? error.message : String(error),
      stack: error instanceof Error ? error.stack : undefined,
      ...context,
    });

    throw new InternalServerErrorException(message);
  }

  /**
   * 여러 제품의 원재료를 비교하고 추천 제품 반환
   */
  async compareProducts(
    request: CompareProductsRequest,
  ): Promise<CompareProductsResponse> {
    if (!request || !Array.isArray(request.products)) {
      throw new BadRequestException('제품 목록이 필요합니다.');
    }

    if (request.products.length < 2) {
      throw new BadRequestException('2개 이상의 제품이 필요합니다.');
    }

    const products = request.products.map((product, index) => {
      if (
        !product ||
        typeof product.productName !== 'string' ||
        !product.productName.trim()
      ) {
        throw new BadRequestException(
          `${index + 1}번째 제품명이 올바르지 않습니다.`,
        );
      }

      const ingredients = this.validateIngredientArray(
        product.ingredients,
        `products[${index}].ingredients`,
      );

      return {
        productName: product.productName.trim(),
        ingredients,
      };
    });

    const allIngredients = [
      ...new Set(products.flatMap((product) => product.ingredients)),
    ];

    if (allIngredients.length === 0) {
      throw new BadRequestException('비교할 원재료가 없습니다.');
    }

    try {
      const context: AIModelContext = {};

      // 전체 제품의 원재료를 한 번에 분류
      const classification = await this.aiService.classifyIngredients(
        allIngredients,
        context,
      );

      const classificationMap = new Map(
        classification.ingredientClassifications.map((item) => [
          this.normalizeIngredientName(item.name),
          item,
        ]),
      );

      // 제품별 원재료 안전성 집계
      const productResults: CompareProductResult[] = products.map((product) => {
        let safe = 0;
        let moderate = 0;
        let avoid = 0;

        for (const ingredient of product.ingredients) {
          const normalized = this.normalizeIngredientName(ingredient);

          let matched = classificationMap.get(normalized);

          // 기존 모바일 로직과 동일하게 부분 일치 검사
          if (!matched) {
            for (const [key, classification] of classificationMap) {
              if (key.includes(normalized) || normalized.includes(key)) {
                matched = classification;
                break;
              }
            }
          }

          if (!matched) {
            moderate++;
          } else if (matched.category === 'safe') {
            safe++;
          } else if (matched.category === 'avoid') {
            avoid++;
          } else {
            // moderate와 allergen은 기존 비교 로직처럼 moderate에 포함
            moderate++;
          }
        }

        return {
          name: product.productName,
          safe,
          moderate,
          avoid,
          score: safe * 2 - avoid * 3 + moderate * 0.5,
        };
      });

      // 점수가 높은 제품을 추천
      const sorted = [...productResults].sort((a, b) => b.score - a.score);

      const winner = sorted[0];

      let reason = '';

      if (winner.avoid === 0 && winner.safe > 0) {
        reason = `${winner.name}은(는) 피해야 할 원재료가 없고, ${winner.safe}개의 좋은 원재료를 포함하고 있습니다.`;
      } else if (winner.avoid === 0) {
        reason = `${winner.name}은(는) 피해야 할 원재료가 없어 가장 안전합니다.`;
      } else if (winner.safe > 0) {
        reason = `${winner.name}은(는) ${winner.safe}개의 좋은 원재료가 있고, 피해야 할 원재료가 ${winner.avoid}개로 가장 적습니다.`;
      } else {
        reason = `${winner.name}은(는) 피해야 할 원재료가 ${winner.avoid}개로 가장 적어 비교적 안전합니다.`;
      }

      return {
        products: productResults,
        recommendation: {
          productName: winner.name,
          reason,
        },
      };
    } catch (error) {
      this.handleError(error, '제품 비교 분석 중 오류가 발생했습니다.', {
        productCount: products.length,
        ingredientCount: allIngredients.length,
      });
    }
  }

  /**
   * 원재료명 정규화
   */
  private normalizeIngredientName(name: string): string {
    return name
      .replace(/\([^)]*\)/g, '')
      .replace(/\[[^\]]*\]/g, '')
      .replace(/\s+/g, ' ')
      .trim()
      .toLowerCase();
  }
}
