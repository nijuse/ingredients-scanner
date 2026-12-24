import {
  BadRequestException,
  Injectable,
  InternalServerErrorException,
  Logger,
  HttpException,
} from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { GoogleGenAI } from '@google/genai';

export interface AIModelContext {
  preferredModel?: string;
}

export interface ClassifiedIngredient {
  name: string;
  category: 'safe' | 'moderate' | 'avoid' | 'allergen';
  reason?: string;
}

export interface ProductClassification {
  category: 'safe' | 'moderate' | 'avoid';
  reason: string;
}

export interface ClassificationResult {
  productClassification: ProductClassification;
  ingredientClassifications: ClassifiedIngredient[];
}

export interface AIRefinedResult {
  ingredients: string[];
  safetyClassification: {
    safe: ClassifiedIngredient[];
    moderate: ClassifiedIngredient[];
    avoid: ClassifiedIngredient[];
    allergen: ClassifiedIngredient[];
  };
  productSafetyClassification: ProductClassification;
}

// Error types that should trigger fallback
const RETRYABLE_ERROR_CODES = [
  'RESOURCE_EXHAUSTED',
  'UNAVAILABLE',
  'DEADLINE_EXCEEDED',
  'INTERNAL',
];

const RETRYABLE_ERROR_MESSAGES = [
  'rate limit',
  'quota exceeded',
  'timeout',
  '429',
  '503',
  '504',
  '500',
];

function isRetryableError(error: Error): boolean {
  const message = error.message.toLowerCase();
  return (
    RETRYABLE_ERROR_CODES.some((code) =>
      message.includes(code.toLowerCase()),
    ) || RETRYABLE_ERROR_MESSAGES.some((msg) => message.includes(msg))
  );
}

@Injectable()
export class AIService {
  private readonly logger = new Logger(AIService.name);
  private readonly genAI: GoogleGenAI;
  private readonly model: string;
  private readonly fallbackModels: string[];

  constructor(private readonly configService: ConfigService) {
    const apiKey = this.configService.get<string>('GEMINI_API_KEY');

    if (!apiKey) {
      throw new Error('GEMINI_API_KEY가 설정되지 않았습니다.');
    }

    this.genAI = new GoogleGenAI({ apiKey });
    this.model =
      this.configService.get<string>('GEMINI_MODEL') ?? 'gemini-3.8-flash';

    // Fallback models for rate limit / quota exceeded handling
    this.fallbackModels = [
      'gemini-3.8-flash',
      'gemini-3.6-flash',
      'gemini-3.1-flash-lite',
    ].filter((m) => m !== this.model);

    this.logger.log(`GEMINI_MODEL: ${this.model}`);
    this.logger.log(`Fallback models: ${this.fallbackModels.join(', ')}`);
  }

  /**
   * Extract ingredients from OCR text using AI
   */
  async extractIngredients(
    rawOcrText: string,
    parsedIngredients: string[],
    uncertainIngredients: string[] = [],
    context: AIModelContext = {},
  ): Promise<string[]> {
    const systemPrompt = this.getIngredientExtractionPrompt();
    const ingredientText =
      this.extractIngredientSection(rawOcrText) ?? rawOcrText;

    const userPrompt = this.buildExtractionUserPrompt(
      ingredientText,
      parsedIngredients,
      uncertainIngredients,
    );

    const response = await this.callAIWithFallback(
      systemPrompt,
      userPrompt,
      context,
    );

    const ingredients = this.parseIngredientsResponse(response);

    if (ingredients.length === 0) {
      this.logger.warn('AI returned empty ingredients, falling back to parsed');
      return parsedIngredients;
    }

    const restored = this.restoreParenthesesFromOriginal(
      ingredients,
      parsedIngredients,
    );

    return this.filterNonIngredients(restored);
  }

  /**
   * Refine OCR text and classify ingredients
   */
  async refineFromText(
    rawOcrText: string,
    parsedIngredients: string[] = [],
    uncertainIngredients: string[] = [],
    context: AIModelContext = {},
  ): Promise<AIRefinedResult> {
    if (!rawOcrText?.trim()) {
      throw new BadRequestException('OCR 텍스트가 필요합니다.');
    }

    const ingredients = await this.extractIngredients(
      rawOcrText,
      parsedIngredients,
      uncertainIngredients,
      context,
    );

    if (ingredients.length === 0) {
      throw new BadRequestException(
        '이미지에서 원재료명을 확인하지 못했습니다. 원재료명 영역을 다시 촬영해주세요.',
      );
    }

    const classification = await this.classifyIngredients(ingredients, context);

    return {
      ingredients,
      safetyClassification: {
        safe: classification.ingredientClassifications.filter(
          (item) => item.category === 'safe',
        ),
        moderate: classification.ingredientClassifications.filter(
          (item) => item.category === 'moderate',
        ),
        avoid: classification.ingredientClassifications.filter(
          (item) => item.category === 'avoid',
        ),
        allergen: classification.ingredientClassifications.filter(
          (item) => item.category === 'allergen',
        ),
      },
      productSafetyClassification: classification.productClassification,
    };
  }

  /**
   * Extract text from image using OCR (Gemini Vision)
   * Returns raw OCR text without analysis
   */
  async extractTextFromImage(
    file: Express.Multer.File,
    context: AIModelContext = {},
  ): Promise<string> {
    if (!file) {
      throw new BadRequestException('이미지 파일이 필요합니다.');
    }

    try {
      const prompt = this.getOcrPrompt();

      const response = await this.callAIWithFallbackForOCR(
        prompt,
        file,
        context,
      );

      if (!response.text?.trim()) {
        throw new BadRequestException(
          '이미지에서 텍스트를 추출하지 못했습니다.',
        );
      }

      return response.text.trim();
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      this.logger.error(
        '[OCR] Gemini 이미지 텍스트 추출 실패',
        error instanceof Error ? error.stack : String(error),
      );

      throw new InternalServerErrorException(
        '이미지에서 텍스트를 추출하지 못했습니다.',
      );
    }
  }

  /**
   * Call AI for OCR with fallback models
   */
  private async callAIWithFallbackForOCR(
    prompt: string,
    file: Express.Multer.File,
    context: AIModelContext,
  ): Promise<{ text: string | null }> {
    const { result } = await this.generateWithFallback(
      'OCR',
      context,
      (model, signal) =>
        this.genAI.models.generateContent({
          model,
          contents: [
            {
              role: 'user',
              parts: [
                { text: prompt },
                {
                  inlineData: {
                    mimeType: file.mimetype,
                    data: file.buffer.toString('base64'),
                  },
                },
              ],
            },
          ],
          config: {
            temperature: 0.1,
            thinkingConfig: { thinkingBudget: 0 },
            abortSignal: signal,
          },
        }),
    );

    return { text: result.text ?? null };
  }

  /**
   * Classify ingredients into safety categories
   */
  async classifyIngredients(
    ingredients: string[],
    context: AIModelContext = {},
  ): Promise<ClassificationResult> {
    if (ingredients.length === 0) {
      return {
        productClassification: {
          category: 'moderate',
          reason: '원재료 없음',
        },
        ingredientClassifications: [],
      };
    }

    const uniqueIngredients = [
      ...new Set(ingredients.map((i) => i.trim()).filter(Boolean)),
    ];

    const systemPrompt = this.getClassificationPrompt();
    const userPrompt = this.buildClassificationUserPrompt(uniqueIngredients);

    const response = await this.callAIWithFallback(
      systemPrompt,
      userPrompt,
      context,
    );

    return this.parseClassificationResponse(response);
  }

  /**
   * Call Gemini for text generation with fallback models.
   */
  private async callAIWithFallback(
    systemPrompt: string,
    userPrompt: string,
    context: AIModelContext,
  ): Promise<string> {
    const { result } = await this.generateWithFallback(
      'AI',
      context,
      (model, signal) =>
        this.genAI.models.generateContent({
          model,
          contents: [
            {
              role: 'user',
              parts: [{ text: `${systemPrompt}\n\n${userPrompt}` }],
            },
          ],
          config: {
            temperature: 0.1,
            thinkingConfig: { thinkingBudget: 0 },
            abortSignal: signal,
          },
        }),
    );

    return result.text ?? '';
  }

  /**
   * Generate AI response with model fallback.
   * A successful model is reused for subsequent calls in the same scan request.
   */
  private async generateWithFallback<T>(
    operation: string,
    context: AIModelContext,
    request: (model: string, signal: AbortSignal) => Promise<T>,
  ): Promise<{ result: T; model: string }> {
    const allModels = [...new Set([this.model, ...this.fallbackModels])];

    const preferredModel = context.preferredModel ?? this.model;

    const modelList = [
      preferredModel,
      ...allModels.filter((model) => model !== preferredModel),
    ];

    let lastError: Error | null = null;

    for (let i = 0; i < modelList.length; i++) {
      const currentModel = modelList[i];
      const timeoutMs = i === 0 ? 60_000 : 90_000;

      const controller = new AbortController();

      let timeoutId: ReturnType<typeof setTimeout> | undefined;

      try {
        this.logger.log(
          `[${operation}] Calling AI with model: ${currentModel}`,
        );

        const timeoutPromise = new Promise<never>((_, reject) => {
          timeoutId = setTimeout(() => {
            reject(
              new Error(`${operation}: Request timeout after ${timeoutMs}ms`),
            );
            controller.abort();
          }, timeoutMs);
        });

        const result = await Promise.race([
          request(currentModel, controller.signal),
          timeoutPromise,
        ]);

        // Reuse the successful model for the next AI operation
        context.preferredModel = currentModel;

        this.logger.log(
          `[${operation}] AI call succeeded with model: ${currentModel}`,
        );

        return {
          result,
          model: currentModel,
        };
      } catch (error) {
        const normalizedError =
          error instanceof Error ? error : new Error(String(error));

        lastError = normalizedError;

        this.logger.warn(
          `[${operation}] Call failed for model ${currentModel}: ${normalizedError.message}`,
        );

        if (!isRetryableError(normalizedError)) {
          throw normalizedError;
        }

        if (i < modelList.length - 1) {
          this.logger.warn(
            `[${operation}] Switching to fallback model: ${modelList[i + 1]}`,
          );
        }
      } finally {
        if (timeoutId) {
          clearTimeout(timeoutId);
        }
      }
    }

    this.logger.error(`[${operation}] All Gemini models failed.`);

    throw lastError ?? new Error(`${operation}: All models failed`);
  }

  /**
   * Parse ingredients from AI response
   */
  private parseIngredientsResponse(response: string): string[] {
    const cleaned = this.stripMarkdownCodeFence(response);

    try {
      const parsed = JSON.parse(cleaned);
      let ingredients: unknown[];
      if (Array.isArray(parsed)) {
        ingredients = parsed;
      } else if (
        parsed &&
        typeof parsed === 'object' &&
        Array.isArray((parsed as any).ingredients)
      ) {
        ingredients = (parsed as any).ingredients;
      } else {
        this.logger.warn('Unexpected response format:', parsed);
        return [];
      }

      return ingredients
        .map((item) => String(item).trim())
        .filter((item) => item.length >= 2 && /[가-힣A-Za-z]/.test(item));
    } catch (e) {
      this.logger.warn('JSON parse failed, trying text extraction:', e);
      return this.extractIngredientsFromText(response);
    }
  }

  /**
   * Parse classification response with strict validation
   */
  private parseClassificationResponse(response: string): ClassificationResult {
    const cleaned = this.stripMarkdownCodeFence(response);

    try {
      const parsed = JSON.parse(cleaned);
      if (parsed && typeof parsed === 'object') {
        // Parse product classification with validation
        let productClassification: ProductClassification = {
          category: 'moderate',
          reason: '분류 실패',
        };
        if (
          parsed.productClassification &&
          typeof parsed.productClassification === 'object'
        ) {
          const pc = parsed.productClassification as Record<string, unknown>;
          if (
            typeof pc.category === 'string' &&
            typeof pc.reason === 'string'
          ) {
            const category = pc.category as 'safe' | 'moderate' | 'avoid';
            if (['safe', 'moderate', 'avoid'].includes(category)) {
              productClassification = {
                category,
                reason: pc.reason.trim(),
              };
            }
          }
        }

        // Parse ingredient classifications with validation
        let ingredientClassifications: ClassifiedIngredient[] = [];
        if (Array.isArray(parsed.ingredientClassifications)) {
          const rawClassifications =
            parsed.ingredientClassifications as unknown[];
          const mapped: (ClassifiedIngredient | null)[] =
            rawClassifications.map(
              (item: unknown): ClassifiedIngredient | null => {
                if (typeof item === 'object' && item !== null) {
                  const obj = item as Record<string, unknown>;
                  if (
                    typeof obj.name === 'string' &&
                    typeof obj.category === 'string'
                  ) {
                    const category = obj.category as
                      'safe' | 'moderate' | 'avoid' | 'allergen';
                    if (
                      ['safe', 'moderate', 'avoid', 'allergen'].includes(
                        category,
                      )
                    ) {
                      return {
                        name: obj.name.trim(),
                        category,
                        reason:
                          typeof obj.reason === 'string'
                            ? obj.reason.trim()
                            : undefined,
                      };
                    }
                  }
                }
                return null;
              },
            );
          ingredientClassifications = mapped.filter(
            (item): item is ClassifiedIngredient => item !== null,
          );
        }

        return { productClassification, ingredientClassifications };
      }
      this.logger.warn('Unexpected classification response format:', parsed);
      return {
        productClassification: { category: 'moderate', reason: '분류 실패' },
        ingredientClassifications: [],
      };
    } catch (e) {
      this.logger.warn('Classification JSON parse failed:', e);
      return {
        productClassification: { category: 'moderate', reason: '분류 실패' },
        ingredientClassifications: [],
      };
    }
  }

  /**
   * Remove markdown code fences
   */
  private stripMarkdownCodeFence(response: string): string {
    let cleaned = response.trim();
    const openingFence = cleaned.match(/^```(?:json)?[ \t]*\r?\n?/i);

    if (openingFence) {
      cleaned = cleaned.slice(openingFence[0].length);
      const closingFenceIndex = cleaned.lastIndexOf('```');
      if (closingFenceIndex >= 0) {
        cleaned = cleaned.slice(0, closingFenceIndex);
      }
    }

    return cleaned.trim();
  }

  /**
   * Extract ingredients from plain text fallback
   */
  private extractIngredientsFromText(text: string): string[] {
    const ingredients: string[] = [];

    // Match numbered items
    const numberedMatches = text.matchAll(
      /^\s*\d+[.)]\s*[`"']?([^`"'\n]+)[`"']?/gm,
    );
    for (const match of numberedMatches) {
      const item = match[1].trim();
      if (item.length >= 2 && /[가-힣A-Za-z]/.test(item)) {
        ingredients.push(item);
      }
    }

    // Match bullet points
    const bulletMatches = text.matchAll(/^\s*[-•]\s*[`"']?([^`"'\n]+)[`"']?/gm);
    for (const match of bulletMatches) {
      const item = match[1].trim();
      if (item.length >= 2 && /[가-힣A-Za-z]/.test(item)) {
        ingredients.push(item);
      }
    }

    if (ingredients.length > 0) {
      return ingredients;
    }

    // Last resort: backticks
    const backtickMatches = text.matchAll(/`([^`\n]{2,})`/g);
    for (const match of backtickMatches) {
      const item = match[1].trim();
      if (
        item.length >= 2 &&
        /[가-힣A-Za-z]/.test(item) &&
        !/^(line|줄|단계|분석|과정|이유|원인|결과)$/i.test(item)
      ) {
        if (!ingredients.includes(item)) {
          ingredients.push(item);
        }
      }
    }

    return ingredients;
  }

  /**
   * Extract ingredient section from OCR text
   * Fixed: now includes ingredients on the same line as the header
   */
  public extractIngredientSection(text: string): string | null {
    const lines = text.split('\n');
    let inIngredientSection = false;
    const ingredientLines: string[] = [];

    for (const line of lines) {
      const trimmed = line.trim();

      // Start markers - check if this line contains ingredient header AND ingredients
      const startMatch = trimmed.match(
        /^(원재료명\s*및\s*함량|원재료명|원재료|ingredients)[\s:：]*([\s\S]*)$/i,
      );
      if (startMatch) {
        inIngredientSection = true;
        // Include any ingredients on the same line after the header
        const afterHeader = startMatch[2]?.trim();
        if (afterHeader && afterHeader.length > 0) {
          ingredientLines.push(afterHeader);
        }
        continue;
      }

      // End markers
      if (
        /알레르기|영양정보|영양\s*성분|섭취\s*방법|보관\s*방법|제조원|판매원|유통|소비자\s*상담|고객\s*상담|주소|전화|반품|교환|유통기한|제조일|소비기한/i.test(
          trimmed,
        )
      ) {
        if (inIngredientSection) break;
        continue;
      }

      if (inIngredientSection && trimmed.length > 0) {
        ingredientLines.push(trimmed);
      }
    }

    return ingredientLines.length > 0 ? ingredientLines.join('\n') : null;
  }

  /**
   * Restore parentheses from original parsed ingredients
   * Improved: stricter matching to avoid merging different ingredients
   */
  private restoreParenthesesFromOriginal(
    aiIngredients: string[],
    originalIngredients: string[],
  ): string[] {
    const originalMap = new Map<string, string>();
    for (const orig of originalIngredients) {
      const base = this.normalizeForMatch(this.extractBaseName(orig));
      if (!base) continue;
      const existing = originalMap.get(base);
      if (!existing || orig.length > existing.length) {
        originalMap.set(base, orig);
      }
    }

    const restored: string[] = [];
    const usedOriginalKeys = new Set<string>();

    for (const aiIng of aiIngredients) {
      const aiBase = this.normalizeForMatch(this.extractBaseName(aiIng));
      let matchedOriginal = originalMap.get(aiBase);

      // Only try fuzzy matching if exact match fails, with stricter criteria
      if (!matchedOriginal) {
        for (const [origBase, origFull] of originalMap.entries()) {
          if (aiBase && this.similarIngredientStrict(aiBase, origBase)) {
            matchedOriginal = origFull;
            break;
          }
        }
      }

      // Avoid substring matching that could merge different ingredients
      // Only use if we have a very strong match
      if (!matchedOriginal) {
        for (const [origBase, origFull] of originalMap.entries()) {
          if (aiBase && origBase.length > 4 && aiBase.length > 4) {
            // Only match if one is almost entirely contained in the other
            const shorter = aiBase.length < origBase.length ? aiBase : origBase;
            const longer = aiBase.length < origBase.length ? origBase : aiBase;
            if (
              longer.includes(shorter) &&
              shorter.length / longer.length > 0.8
            ) {
              matchedOriginal = origFull;
              break;
            }
          }
        }
      }

      if (matchedOriginal && !usedOriginalKeys.has(matchedOriginal)) {
        const aiParenContent = this.extractParenthesesContent(aiIng);
        const origParenContent =
          this.extractParenthesesContent(matchedOriginal);

        if (origParenContent.length > aiParenContent.length) {
          restored.push(matchedOriginal);
        } else {
          restored.push(aiIng);
        }
        usedOriginalKeys.add(matchedOriginal);
      } else {
        restored.push(aiIng);
      }
    }

    return restored;
  }

  /**
   * Stricter similarity check to avoid merging different ingredients
   */
  private similarIngredientStrict(a: string, b: string): boolean {
    if (a === b) return true;
    const min = Math.min(a.length, b.length);
    if (min < 4) return false; // Require longer minimum length
    const aNums = a.replace(/[가-힣]/g, '');
    const bNums = b.replace(/[가-힣]/g, '');
    if (aNums !== bNums) return false;
    const aKorean = a.replace(/[^가-힣]/g, '');
    const bKorean = b.replace(/[^가-힣]/g, '');
    if (aKorean.length < 4 || bKorean.length < 4) return false; // Stricter Korean length requirement

    const dp: number[][] = Array.from(
      { length: aKorean.length + 1 },
      (_, i) => {
        const row = new Array<number>(bKorean.length + 1).fill(0);
        row[0] = i;
        return row;
      },
    );
    for (let j = 1; j <= bKorean.length; j++) dp[0][j] = j;
    for (let i = 1; i <= aKorean.length; i++) {
      for (let j = 1; j <= bKorean.length; j++) {
        dp[i][j] = Math.min(
          dp[i - 1][j] + 1,
          dp[i][j - 1] + 1,
          dp[i - 1][j - 1] + (aKorean[i - 1] === bKorean[j - 1] ? 0 : 1),
        );
      }
    }
    const dist = dp[aKorean.length][bKorean.length];
    // Stricter distance threshold: max 1 for short names, 2 for long names
    return dist <= (min >= 10 ? 2 : 1);
  }

  /**
   * Filter out non-ingredient garbage
   * Fixed: allow English-only ingredient names
   */
  private filterNonIngredients(ingredients: string[]): string[] {
    const nonIngredientPatterns = [
      /^\d+호\s*\(?[가-힣]+동\)?$/,
      /^\d+호$/,
      /\d+\s*호.*(?:동|읍|면|리|구|시|군|로|길)/,
      /^(서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)(특별시|광역시|도)?$/,
      /(시|군|구)\s*(로|길)\s*\d+/,
      /도로명|지번/,
      /제조원|판매원|유통전문|유통\s*전문|업체|법인|상호|주식회사|\(주\)/,
      /포장재질|HDPE|용기|라벨|동봉된/,
      /^(제조|로트|LOT|바코드|일련)?\s*\d{4,}$/,
      /^\d{4,}\s*(년|월|일)?$/,
      /^[\d\s.%]+$/,
      /^(열량|단백질|지방|탄수화물|나트륨|당류|콜레스테롤|트랜스지방|포화지방)\s*[\d.]+\s*(kcal|g|mg|%)?$/,
      /^(섭취|보관|직사광선|습한|주의|알레르기|알류|가금류|고객|상담|센터|전화|연락처)$/,
      /^[ㄱ-ㅎㅏ-ㅣA-Za-z0-9\s]{1,2}$/,
      // Removed: /^[^가-힣]*$/ - This was filtering out English-only ingredients
    ];

    const compiledPatterns = nonIngredientPatterns.map((p) => new RegExp(p));
    const seen = new Set<string>();

    const filtered = ingredients
      .filter((ing) => {
        const trimmed = ing.trim();
        if (trimmed.length === 0) return false;

        // Fix brackets
        let processed = trimmed;
        const brackets: string[] = [];
        let invalidBrackets = false;
        for (const char of trimmed) {
          if (char === '(' || char === '[') {
            brackets.push(char);
          } else if (char === ')' || char === ']') {
            const expected = char === ')' ? '(' : '[';
            if (brackets.pop() !== expected) {
              invalidBrackets = true;
              break;
            }
          }
        }
        if (invalidBrackets || brackets.length > 0) {
          const fixed = this.fixBrackets(trimmed);
          if (fixed) {
            processed = fixed;
          } else {
            return false;
          }
        }

        const key = this.normalizeForMatch(processed);
        if (seen.has(key)) return false;
        seen.add(key);

        for (const pattern of compiledPatterns) {
          if (pattern.test(processed)) return false;
        }

        // Fixed: Allow English-only ingredients (e.g., "Wheat Flour", "Soy Protein")
        if (!/[가-힣A-Za-z]/.test(processed)) return false;

        return true;
      })
      .map((ing) => {
        const trimmed = ing.trim();
        const fixed = this.fixBrackets(trimmed);
        return fixed || trimmed;
      });

    return filtered;
  }

  /**
   * Fix common bracket issues - improved algorithm
   */
  private fixBrackets(ingredient: string): string | null {
    const trimmed = ingredient.trim();
    if (!trimmed) return null;

    const openParen = (trimmed.match(/\(/g) || []).length;
    const closeParen = (trimmed.match(/\)/g) || []).length;
    const openBracket = (trimmed.match(/\[/g) || []).length;
    const closeBracket = (trimmed.match(/\]/g) || []).length;

    if (openParen === closeParen && openBracket === closeBracket) {
      return trimmed;
    }

    let fixed = trimmed;

    // Fix unmatched parentheses
    if (openParen > closeParen) {
      const lastOpenParen = fixed.lastIndexOf('(');
      if (lastOpenParen >= 0) {
        const beforeParen = fixed.slice(0, lastOpenParen + 1);
        let afterParen = fixed.slice(lastOpenParen + 1);

        // Common OCR corrections for Korean ingredient suffixes
        afterParen = afterParen
          .replace(/\s*시만[!~!_]*$/, '료')
          .replace(/\s*김미료[!~!_]*$/, '감미료')
          .replace(/감미\s*시만[!~!_]*$/, '감미료')
          .replace(/[가-힣\s]+[!~!_]+$/, '감미료');

        if (!afterParen.endsWith(')')) {
          afterParen = afterParen + ')';
        }

        fixed = beforeParen + afterParen;
      } else if (!fixed.endsWith(')')) {
        fixed = fixed + ')';
      }
    }

    if (openBracket > closeBracket) {
      if (!fixed.endsWith(']')) {
        fixed = fixed + ']';
      }
    }

    if (closeParen > openParen) {
      fixed = fixed.replace(/^\)+/, '');
    }
    if (closeBracket > openBracket) {
      fixed = fixed.replace(/^\]+/, '');
    }

    // Verify fix
    const newOpenParen = (fixed.match(/\(/g) || []).length;
    const newCloseParen = (fixed.match(/\)/g) || []).length;
    const newOpenBracket = (fixed.match(/\[/g) || []).length;
    const newCloseBracket = (fixed.match(/\]/g) || []).length;

    if (newOpenParen === newCloseParen && newOpenBracket === newCloseBracket) {
      return fixed;
    }

    // Aggressive fix: balance brackets properly
    let balanced = '';
    let parenDepth = 0;
    let bracketDepth = 0;
    for (const ch of fixed) {
      if (ch === '(') {
        parenDepth++;
        balanced += ch;
      } else if (ch === '[') {
        bracketDepth++;
        balanced += ch;
      } else if (ch === ')') {
        if (parenDepth > 0) {
          parenDepth--;
          balanced += ch;
        }
      } else if (ch === ']') {
        if (bracketDepth > 0) {
          bracketDepth--;
          balanced += ch;
        }
      } else {
        balanced += ch;
      }
    }

    // Close any remaining open brackets
    balanced += ')'.repeat(parenDepth);
    balanced += ']'.repeat(bracketDepth);

    const finalOpenParen = (balanced.match(/\(/g) || []).length;
    const finalCloseParen = (balanced.match(/\)/g) || []).length;
    const finalOpenBracket = (balanced.match(/\[/g) || []).length;
    const finalCloseBracket = (balanced.match(/\]/g) || []).length;

    if (
      finalOpenParen === finalCloseParen &&
      finalOpenBracket === finalCloseBracket &&
      balanced.length >= 2
    ) {
      return balanced;
    }

    return null;
  }

  /**
   * Extract base name without parentheses
   */
  private extractBaseName(ingredient: string): string {
    let result = '';
    let depth = 0;
    for (const ch of ingredient) {
      if (ch === '(' || ch === '[') {
        depth++;
      } else if (ch === ')' || ch === ']') {
        depth = Math.max(0, depth - 1);
      } else if (depth === 0) {
        result += ch;
      }
    }
    return result.trim();
  }

  /**
   * Normalize for comparison
   */
  private normalizeForMatch(s: string): string {
    return s.replace(/\s/g, '').toLowerCase();
  }

  /**
   * Extract parentheses content
   */
  private extractParenthesesContent(ingredient: string): string {
    let content = '';
    let depth = 0;
    let inParen = false;
    for (const ch of ingredient) {
      if (ch === '(' || ch === '[') {
        depth++;
        inParen = true;
      } else if (ch === ')' || ch === ']') {
        depth = Math.max(0, depth - 1);
        if (depth === 0) inParen = false;
      } else if (inParen) {
        content += ch;
      }
    }
    return content;
  }

  // ==================== Prompts ====================
  private getOcrPrompt(): string {
    return `
당신은 식품 포장지의 원재료명과 표시 사항을 정확하게 추출하는 OCR 전문가입니다.

이미지에 보이는 텍스트를 최대한 원문 그대로 추출하세요.

규칙:
1. 원재료명, 원재료 및 함량 영역을 빠짐없이 추출하세요.
2. 원재료의 순서와 괄호, 쉼표, 숫자, 영문 표기를 최대한 보존하세요.
3. 원재료명뿐 아니라 이후 AI 분석에 필요한 전체 포장지 텍스트도 추출하세요.
4. 알레르기 표시, 영양정보, 제품명 등 다른 텍스트도 이미지에 보이면 추출하세요.
5. 글자가 불분명하면 임의로 추측하지 말고 읽을 수 있는 부분까지만 추출하세요.
6. OCR 결과를 요약하거나 해석하거나 원재료를 분류하지 마세요.
7. 이미지에 없는 텍스트를 만들어내지 마세요.

출력:
이미지에서 인식한 텍스트만 반환하세요.
설명이나 마크다운은 추가하지 마세요.
`;
  }

  private getIngredientExtractionPrompt(): string {
    return (
      '당신은 한국 식품 원재료명 전문가입니다. 주어진 OCR 텍스트와 1차 파싱 결과에서 원재료명 및 함량 구역에 적힌 원재료를 추출하여 JSON 배열로 반환하세요.\n\n' +
      '핵심 규칙:\n' +
      '1. **구역 제한**: 원재료명 머리말 뒤부터 다음 정보 구역(알레르기, 영양정보, 섭취/보관 안내, 제조사, 주소 등) 이전까지만 추출합니다.\n' +
      '2. **구분자**: 쉼표(, / ， / 、) 또는 줄바꿈으로 구분된 항목만 추출합니다. **괄호( ) [ ] 안의 쉼표는 구분자가 아닙니다.**\n' +
      '3. **함량/알레르기 제외**: %(퍼센트) 수치와 "함유", "알레르기" 문구는 원재료에서 제외합니다.\n' +
      '4. **띄어쓰기 정규화": "밀 가루" → "밀가루", "대두 유" → "대두유" 처럼 붙여씁니다.\n' +
      '5. 【최우선】 **괄호 내용 보존**: 괄호 안의 내용(원산지, 부원료, 첨가물, 혼합제제 구성성분)은 **절대 분리하지 말고 원문 그대로 유지**하세요.\n' +
      '   - 예: "구운스위트콘분말(로스티드스위트콘파우더, 덱스트린, 호박분말)(뉴질랜드산)" → 그대로 출력\n' +
      '   - 예: "분리대두단백1(분리대두단백, 레시틴)(미국산)" → 그대로 출력 [분리 금지]\n' +
      '   - 예: "효소처리스테비아(감미료)" → 그대로 출력\n' +
      '   - 예: "밀가루(밀, 글루텐)" → 그대로 출력\n' +
      '6. **명백한 OCR 오타 적극 보정**: OCR로 인해 글자가 깨지거나 띄어쓰기가 망가진 경우, 문맥과 식품 원재료 지식을 활용해 표준명으로 복원하세요.\n' +
      '   - "세소금" → "정제소금", "카제인나트\'" → "카제인나트륨"\n' +
      '   - "면 분리대두단백" → "분리대두단백", "분리유e가제인" → "분리유청단백"\n' +
      '   - "식물성크림2 콘플레이크" → "식물성크림2", "구운이" → "구운스위트콘분말"\n' +
      '   - "수크랄로스(감미 시만!" → "수크랄로스(감미료)", "스테비아(김미료)" → "스테비아(감미료)"\n' +
      '   - "L-이소트" → "L-이소류신", "L트레오닌" → "L-트레오닌"\n' +
      '7. **최대한 많은 원재료 추출**: OCR 노이즈가 있어도 식품 원재료로 판단되는 모든 항목을 빠짐없이 추출하세요. 불확실해도 원재료일 가능성이 있으면 포함.\n' +
      '8. **불확실 항목 재구성 (필수)**: 1차 파싱에서 불확실로 분류된 항목들은 OCR 오인식으로 조각난 동일 원재료의 변형들입니다. 이를 식품 원재료 지식으로 **조합/복원하여 온전한 원재료명으로 재구성하세요**.\n' +
      '   - 예: "구운이몬드분태", "민미 레이크 구운아몬드분태" → "구운아몬드분태"\n' +
      '   - 예: "네랄혼합말", "네랄호합분말", "아 네랄훈합말" → "미네랄혼합분말"\n' +
      '   - 예: "혼합제제(L로 리딘염산염", "제제(L-로이신 L-발린", "O라제제 (L-로이신", "제제 (로이신 L-발린 L-라이신" → "혼합제제(L-로이신, L-발린, L-라이신)"\n' +
      '   - 예: "볶은귀리춘", "말(세 인니" → "볶은귀리분말"\n' +
      '   - 예: "로스(감미료)", "로스감미로)", "크람로스(같미로)" → "수크랄로스(감미료)"\n' +
      '9. **절대 제외**: 주소, 제조사/판매원, 포장재질, 로트번호, 영양성분 수치, 섭취/보관 문구, 식별 불가한 OCR 조각은 포함하지 마세요.\n' +
      '10. **출력 형식**: 오직 JSON 객체 하나만 반환: {"ingredients":["원재료1", "원재료2", ...]}. 설명, 마크다운, 생각 과정 금지.'
    );
  }

  private getClassificationPrompt(): string {
    return (
      '당신은 한국 식품 안전성 평가 전문가입니다. 주어진 원재료 목록을 분석하여 다음 두 가지를 수행하세요:\n\n' +
      '1. **제품 전체 안전도 분류**: 원재료 전체를 종합하여 제품을 다음 3가지로 분류\n' +
      '2. **개별 원재료 상세 분류**: 각 원재료를 다음 4가지 카테고리로 분류\n\n' +
      '분류 기준:\n' +
      '1. **먹어도 돼요 (safe)**: 일반적인 섭취 조건에서 특별한 주의가 필요하지 않은 경우\n' +
      '   - 일반적으로 사용되는 식품 원재료 및 식품 첨가물\n' +
      '   - 곡류, 채소, 과일, 육류, 어류, 유제품 등 일반적인 식품 원료\n' +
      '   - 비타민, 미네랄, 천연 향료/색소, 발효 및 가공 원료 등\n' +
      '   - 일반적인 사용 조건에서 안전성이 인정되는 성분\n\n' +
      '2. **쏘쏘 (moderate)**: 섭취량, 섭취 빈도 또는 개인 특성에 따라 주의가 필요한 경우\n' +
      '   - 당류, 시럽 등 과다 섭취 시 주의가 필요한 성분\n' +
      '   - 나트륨 공급원, 지방 및 유지류 등 섭취량 관리가 필요한 성분\n' +
      '   - 합성 보존료, 감미료, 착색료, 착향료 등 사용 목적과 섭취량을 고려해야 하는 첨가물\n' +
      '   - 산도조절제, 증점제, 안정제, 가공 전분 및 단백질 등\n' +
      '   - 특정 개인에게 민감 반응을 일으킬 가능성이 있는 성분\n' +
      '   - 안전성이나 사용량에 대한 판단 근거가 충분하지 않은 성분\n\n' +
      '3. **먹지 말아요 (avoid)**: 구체적인 근거에 따라 섭취를 피하는 것이 적절한 경우\n' +
      '   - 해당 제품의 사용 조건에서 법적 사용 기준 위반이 확인된 성분\n' +
      '   - 식품에 혼입된 유해 물질 등 섭취 회피가 필요한 성분\n' +
      '   - 부분경화유 등 트랜스지방 함량이 높은 원료가 사용된 경우에는 확인 가능한 정보에 근거하여 판단\n' +
      '   - 특정 성분이 포함되었다는 사실만으로 위험성을 단정하지 말고, 실제 유해성에 대한 근거를 확인하세요.\n\n' +
      '4. **알레르기 주의 (allergen)**: 일반적인 식품 안전성과 별개로 특정인에게 알레르기 위험이 있는 원재료\n' +
      '   - 알레르기 유발 표시 대상 원재료(땅콩, 새우, 게, 밀, 대두, 우유, 계란, 호두, 잣, 메밀, 토마토, 복숭아, 고등어, 조개류 등) 및 이를 원료로 한 성분\n' +
      '   - 알레르기 유발 성분은 일반적인 유해성과 구분하여 allergen으로 분류하세요.\n\n' +
      '중요 규칙:\n' +
      '- 제품 분류는 전체 원재료를 종합적으로 판단하세요. allergen은 제품 전체 등급에 직접 영향을 주지 않습니다.\n' +
      '- 개별 원재료 분류 시 괄호 안 내용(원산지, 부원료, 함량 등)은 참고만 하세요.\n' +
      '- 동일 원재료가 여러 번 나와도 한 번만 분류하세요.\n' +
      '- 특정 식품 첨가물이 포함되었다는 이유만으로 avoid 처리하지 마세요.\n' +
      '- BHA, BHT, TBHQ, 사카린, 사이클라메이트, 아질산나트륨, 타르색소 등도 성분명만으로 avoid 처리하지 마세요.\n' +
      '- 위 성분들은 실제 사용 조건, 관련 규제 및 확인 가능한 과학적 근거를 고려하여 판단하세요.\n' +
      '- 성분의 함량이나 실제 섭취량을 알 수 없다면 임의로 추측하지 마세요.\n' +
      '- 원재료 목록만으로 제품 전체의 안전성을 확정하지 마세요.\n' +
      '- 불확실한 경우 moderate로 분류하고, 판단이 불확실한 이유를 reason에 설명하세요.\n' +
      '- 알레르기 유발 원재료는 안전성(avoid)과 별도로 allergen으로 분류하세요.\n' +
      '- reason에는 해당 분류의 구체적인 근거를 간결하게 작성하세요.\n' +
      '- 제품 전체 분류는 개별 원재료의 분류를 단순 합산하지 말고, 전체 구성과 섭취 시 주의사항을 고려하세요.\n\n' +
      '출력은 오직 JSON 객체 하나만:\n' +
      '{"productClassification":{"category":"safe|moderate|avoid","reason":"제품 분류 이유"},"ingredientClassifications":[{"name":"원재료명","category":"safe|moderate|avoid|allergen","reason":"분류 이유"},...]}\n' +
      '설명, 마크다운, 생각 과정 금지.'
    );
  }

  private buildExtractionUserPrompt(
    ingredientOcrText: string,
    parsedIngredients: string[],
    uncertainIngredients: string[] = [],
  ): string {
    const uncertainSection =
      uncertainIngredients.length > 0
        ? `\n\n[중요] 1차 파싱에서 불확실로 분류된 항목들 (OCR 오인식으로 조각난 동일 원재료의 변형들 - 반드시 조합/복원하여 온전한 원재료명으로 재구성하세요):\n${uncertainIngredients.join(', ')}`
        : '';

    return `원재료 구역 OCR 텍스트:
${ingredientOcrText}

1차 파싱 확정 항목 (참고용):
${parsedIngredients.join(', ')}${uncertainSection}

출력 예시:
입력: "분리유청단백(미국산), 코코아분말(코코아, 설탕), 레시틴"
출력: {"ingredients":["분리유청단백(미국산)","코코아분말(코코아, 설탕)","레시틴"]}

입력: "밀가루(밀, 글루텐), 정제수, 설탕 10%"
출력: {"ingredients":["밀가루(밀, 글루텐)","정제수","설탕"]}

불확실 항목 재구성 예시:
불확실: "구운이몬드분태", "민미 레이크 구운아몬드분태"
→ 재구성: "구운아몬드분태"

불확실: "네랄혼합말", "네랄호합분말", "아 네랄훈합말"
→ 재구성: "미네랄혼합분말"

불확실: "혼합제제(L로 리딘염산염", "제제(L-로이신 L-발린", "O라제제 (L-로이신", "제제 (로이신 L-발린 L-라이신"
→ 재구성: "혼합제제(L-로이신, L-발린, L-라이신)"

위 텍스트와 불확실 항목에 실제로 적힌 원재료만 추출하여 {"ingredients":[...]} JSON으로만 응답하세요.`;
  }

  private buildClassificationUserPrompt(ingredients: string[]): string {
    const ingredientList = ingredients
      .map((ing, i) => `${i + 1}. ${ing}`)
      .join('\n');

    return (
      '다음 원재료 목록을 분석하여 제품 전체 안전도와 개별 원재료 상세 분류를 수행하세요:\n\n' +
      ingredientList +
      '\n\n' +
      '출력 예시:\n' +
      '입력:\n' +
      '1. 밀가루(밀, 글루텐)\n' +
      '2. 정제수\n' +
      '3. 설탕\n' +
      '4. 대두유\n' +
      '5. 수크랄로스(감미료)\n' +
      '6. 아질산나트륨\n' +
      '7. 땅콩\n\n' +
      '출력:\n' +
      '{"productClassification":{"category":"moderate","reason":"당류와 나트륨 섭취량을 고려할 필요가 있으며, 원재료의 실제 함량과 섭취량은 확인할 수 없음"},"ingredientClassifications":[\n' +
      '  {"name":"밀가루(밀, 글루텐)","category":"allergen","reason":"밀을 포함한 원재료로 밀 알레르기가 있는 사람은 주의 필요"},\n' +
      '  {"name":"정제수","category":"safe","reason":"일반적인 식품 원료인 물"},\n' +
      '  {"name":"설탕","category":"moderate","reason":"당류로 과다 섭취 시 섭취량 관리 필요"},\n' +
      '  {"name":"대두유","category":"allergen","reason":"대두 유래 원료로 대두 알레르기가 있는 사람은 주의 필요"},\n' +
      '  {"name":"수크랄로스(감미료)","category":"moderate","reason":"식품 첨가물로 사용량과 섭취 빈도를 고려할 필요가 있음"},\n' +
      '  {"name":"아질산나트륨","category":"moderate","reason":"식품 보존 목적으로 사용되는 첨가물이며 실제 사용량과 섭취량을 알 수 없어 주의 수준으로 분류"},\n' +
      '  {"name":"땅콩","category":"allergen","reason":"알레르기 유발 원재료로 땅콩 알레르기가 있는 사람은 주의 필요"}\n' +
      ']}\n\n' +
      '주의:\n' +
      '- 특정 첨가물의 이름만으로 avoid를 부여하지 마세요.\n' +
      '- 알레르기 유발 원재료는 allergen으로 분류하세요.\n' +
      '- 원재료의 함량이나 실제 섭취량을 임의로 추측하지 마세요.\n' +
      '- 위 원재료만 분석하여 JSON으로 응답하세요.'
    );
  }
}
