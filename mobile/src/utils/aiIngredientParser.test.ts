import { setAIConfig } from '@/config/ai';
import {
  refineIngredients,
  refineParsedLabel,
  clearAICache,
} from '@/utils/aiIngredientParser';
import type { ParsedLabel } from '@/utils/labelParser';
import { GoogleGenAI } from '@google/genai';

// Mock Google GenAI
jest.mock('@google/genai', () => ({
  GoogleGenAI: jest.fn().mockImplementation(() => ({
    models: {
      generateContent: jest.fn(),
    },
  })),
}));

const mockGenerateContent = jest.fn();
(GoogleGenAI as jest.Mock).mockImplementation(() => ({
  models: {
    generateContent: mockGenerateContent,
  },
}));

describe('Gemini ingredient refinement', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    // Clear AI cache between tests to avoid cache hits
    clearAICache();
  });

  it('calls generateContent and parses the returned ingredients', async () => {
    mockGenerateContent.mockResolvedValue({
      text: '{"ingredients":["밀가루", "설탕"]}',
    });

    setAIConfig({
      provider: 'gemini',
      model: 'gemini-3.8-flash',
      geminiApiKey: 'test-gemini-api-key',
      enabled: true,
      maxRetries: 0,
    });

    const result = await refineIngredients(
      '원재료명 및 함량: 밀가루, 설탕',
      ['밀가루', '설탕'],
    );

    expect(result.ingredients).toEqual(['밀가루', '설탕']);
    expect(result.error).toBeUndefined();
    expect(mockGenerateContent).toHaveBeenCalledTimes(1);
    expect(mockGenerateContent).toHaveBeenCalledWith(expect.objectContaining({
      model: 'gemini-3.8-flash',
      contents: expect.any(String),
      config: expect.objectContaining({
        systemInstruction: expect.any(String),
        maxOutputTokens: expect.any(Number),
        temperature: expect.any(Number),
      }),
    }));
  });

  it('reviews uncertain candidates and adds AI-confirmed ingredients', async () => {
    mockGenerateContent.mockResolvedValue({
      text: '{"ingredients":["밀가루", "볶은귀리"]}',
    });

    setAIConfig({
      provider: 'gemini',
      model: 'gemini-3.8-flash',
      geminiApiKey: 'test-gemini-api-key',
      enabled: true,
      maxRetries: 0,
    });

    const parsed: ParsedLabel = {
      ingredients: ['밀가루'],
      uncertain: ['볶은귀리'],
      allergens: [],
      score: 1,
    };
    const result = await refineParsedLabel(
      '원재료명 및 함량: 밀가루, 볶은귀리',
      parsed,
    );

    expect(result.ingredients).toEqual(['밀가루', '볶은귀리']);
    expect(result.uncertain).toEqual([]);
    expect(mockGenerateContent.mock.calls[0][0].contents).toContain(
      '참고: 1차 파싱에서 불확실로 분류된 항목들 (OCR에서 확인되면 포함):\n볶은귀리',
    );
  });

  it('handles AI errors gracefully', async () => {
    mockGenerateContent.mockRejectedValue(new Error('API Error: Internal Server Error'));

    setAIConfig({
      provider: 'gemini',
      model: 'gemini-3.8-flash',
      geminiApiKey: 'test-gemini-api-key',
      enabled: true,
      maxRetries: 0,
    });

    const result = await refineIngredients(
      '원재료명 및 함량: 밀가루, 설탕',
      ['밀가루', '설탕'],
    );

    expect(result.ingredients).toEqual(['밀가루', '설탕']);
    expect(result.error).toContain('API Error');
  });

  it('handles network errors gracefully', async () => {
    mockGenerateContent.mockRejectedValue(new Error('Network Error'));

    setAIConfig({
      provider: 'gemini',
      model: 'gemini-3.8-flash',
      geminiApiKey: 'test-gemini-api-key',
      enabled: true,
      maxRetries: 0,
    });

    const result = await refineIngredients(
      '원재료명 및 함량: 밀가루, 설탕',
      ['밀가루', '설탕'],
    );

    expect(result.ingredients).toEqual(['밀가루', '설탕']);
    expect(result.error).toContain('Network Error');
  });

  it('returns fallback when AI is disabled', async () => {
    setAIConfig({
      provider: 'gemini',
      model: 'gemini-3.8-flash',
      geminiApiKey: '',
      enabled: false,
      maxRetries: 0,
    });

    const result = await refineIngredients(
      '원재료명 및 함량: 밀가루, 설탕',
      ['밀가루', '설탕'],
    );

    expect(result.ingredients).toEqual(['밀가루', '설탕']);
    expect(result.error).toBe('AI disabled or not configured');
    expect(mockGenerateContent).not.toHaveBeenCalled();
  });

  it('parses AI response wrapped in markdown code fences', async () => {
    mockGenerateContent.mockResolvedValue({
      text: '```json\n{"ingredients":["분리대두단백", "분리유청단백", "식물성유지"]}\n```',
    });

    setAIConfig({
      provider: 'gemini',
      model: 'gemini-3.8-flash',
      geminiApiKey: 'test-gemini-api-key',
      enabled: true,
      maxRetries: 0,
    });

    const result = await refineIngredients(
      '원재료명 및 함량: 분리대두단백, 분리유청단백, 식물성유지',
      ['분리대두단백', '분리유청단백', '식물성유지'],
    );

    expect(result.ingredients).toEqual(['분리대두단백', '분리유청단백', '식물성유지']);
    expect(result.error).toBeUndefined();
  });

  it('parses fenced JSON when the closing code fence is missing', async () => {
    mockGenerateContent.mockResolvedValue({
      text: '```json\n{"ingredients":["분리대두단백", "분리유청단백"]}',
    });

    setAIConfig({
      provider: 'gemini',
      model: 'gemini-3.8-flash',
      geminiApiKey: 'test-gemini-api-key',
      enabled: true,
      maxRetries: 0,
    });

    const result = await refineIngredients(
      '원재료명 및 함량: 분리대두단백, 분리유청단백',
      ['분리대두단백', '분리유청단백'],
    );

    expect(result.ingredients).toEqual(['분리대두단백', '분리유청단백']);
    expect(result.error).toBeUndefined();
  });

  it('recovers complete ingredients from a truncated JSON response', async () => {
    mockGenerateContent.mockResolvedValue({
      text: '```json\n{"ingredients":["분리대두단백", "분리유청단백", "식물성',
    });

    setAIConfig({
      provider: 'gemini',
      model: 'gemini-3.8-flash',
      geminiApiKey: 'test-gemini-api-key',
      enabled: true,
      maxRetries: 0,
    });

    const result = await refineIngredients(
      '원재료명 및 함량: 분리대두단백, 분리유청단백, 식물성유지',
      ['분리대두단백', '분리유청단백', '식물성유지'],
    );

    expect(result.ingredients).toEqual(['분리대두단백', '분리유청단백']);
    expect(result.error).toBeUndefined();
  });

  it('parses direct JSON array response (legacy format)', async () => {
    mockGenerateContent.mockResolvedValue({
      text: '["밀가루", "설탕", "소금"]',
    });

    setAIConfig({
      provider: 'gemini',
      model: 'gemini-3.8-flash',
      geminiApiKey: 'test-gemini-api-key',
      enabled: true,
      maxRetries: 0,
    });

    const result = await refineIngredients(
      '원재료명 및 함량: 밀가루, 설탕, 소금',
      ['밀가루', '설탕', '소금'],
    );

    expect(result.ingredients).toEqual(['밀가루', '설탕', '소금']);
    expect(result.error).toBeUndefined();
  });

  it('parses plain text numbered list response (fallback)', async () => {
    mockGenerateContent.mockResolvedValue({
      text: '1. `크림`\n2. `볶은현미분말`\n3. `설탕`',
    });

    setAIConfig({
      provider: 'gemini',
      model: 'gemini-3.8-flash',
      geminiApiKey: 'test-gemini-api-key',
      enabled: true,
      maxRetries: 0,
    });

    const result = await refineIngredients(
      '원재료명 및 함량: 크림, 볶은현미분말, 설탕',
      ['크림', '볶은현미분말', '설탕'],
    );

    expect(result.ingredients).toEqual(['크림', '볶은현미분말', '설탕']);
    expect(result.error).toBeUndefined();
  });

  it('parses plain text bullet point response (fallback)', async () => {
    mockGenerateContent.mockResolvedValue({
      text: '- 크림\n- 볶은현미분말\n- 설탕',
    });

    setAIConfig({
      provider: 'gemini',
      model: 'gemini-3.8-flash',
      geminiApiKey: 'test-gemini-api-key',
      enabled: true,
      maxRetries: 0,
    });

    const result = await refineIngredients(
      '원재료명 및 함량: 크림, 볶은현미분말, 설탕',
      ['크림', '볶은현미분말', '설탕'],
    );

    expect(result.ingredients).toEqual(['크림', '볶은현미분말', '설탕']);
    expect(result.error).toBeUndefined();
  });

  it('extracts ingredients from model thinking text with backticks (fallback)', async () => {
    mockGenerateContent.mockResolvedValue({
      text: `Let's re-parse line by line carefully:

      Line 1-2: \`두단백1(분리대두단백)\` -> \`분리대두단백\`
      Line 3: \`유청단백\` -> \`분리유청단백\`
      So the ingredients are \`분리대두단백\`, \`분리유청단백\`.`,
    });

    setAIConfig({
      provider: 'gemini',
      model: 'gemini-3.8-flash',
      geminiApiKey: 'test-gemini-api-key',
      enabled: true,
      maxRetries: 0,
    });

    const result = await refineIngredients(
      '원재료명 및 함량: 분리대두단백, 분리유청단백',
      ['분리대두단백', '분리유청단백'],
    );

    // The backtick extraction finds all ingredient-like strings in backticks
    expect(result.ingredients).toEqual(['두단백1(분리대두단백)', '분리대두단백', '유청단백', '분리유청단백']);
    expect(result.error).toBeUndefined();
  });

  it('fixes unbalanced brackets in AI output (OCR noise) via refineParsedLabel', async () => {
    mockGenerateContent.mockResolvedValue({
      text: '{"ingredients":["수크랄로스", "스테비아", "구아검", "볶은현미분말"]}',
    });

    setAIConfig({
      provider: 'gemini',
      model: 'gemini-3.8-flash',
      geminiApiKey: 'test-gemini-api-key',
      enabled: true,
      maxRetries: 0,
    });

    // Simulate the case where original parsed ingredients have full parentheses
    // but AI returns simplified versions (which then get restored)
    const parsed = {
      ingredients: [
        '수크랄로스(감미료)',
        '스테비아(감미료)',
        '구아검',
        '볶은현미분말',
      ],
      uncertain: [],
      allergens: [],
      score: 4,
    };

    const result = await refineParsedLabel(
      '원재료명 및 함량: 수크랄로스(감미료), 스테비아(감미료), 구아검, 볶은현미분말',
      parsed,
    );

    // Should restore full parentheses from original
    expect(result.ingredients).toContain('수크랄로스(감미료)');
    expect(result.ingredients).toContain('스테비아(감미료)');
    expect(result.ingredients).toContain('구아검');
    expect(result.ingredients).toContain('볶은현미분말');
  });

  it('filters out ingredients with non-ingredient patterns', async () => {
    mockGenerateContent.mockResolvedValue({
      text: '{"ingredients":["수크랄로스(감미료)", "제조원 서울특별시", "구아검"]}',
    });

    setAIConfig({
      provider: 'gemini',
      model: 'gemini-3.8-flash',
      geminiApiKey: 'test-gemini-api-key',
      enabled: true,
      maxRetries: 0,
    });

    const parsed = {
      ingredients: ['수크랄로스(감미료)', '구아검'],
      uncertain: [],
      allergens: [],
      score: 2,
    };

    const result = await refineParsedLabel(
      '원재료명 및 함량: 수크랄로스(감미료), 구아검',
      parsed,
    );

    // Should keep valid ingredients but filter out manufacturer/address patterns
    expect(result.ingredients).toContain('수크랄로스(감미료)');
    expect(result.ingredients).toContain('구아검');
    expect(result.ingredients).not.toContain('제조원 서울특별시');
  });

  it('restores parentheses from original using fuzzy matching', async () => {
    mockGenerateContent.mockResolvedValue({
      text: '{"ingredients":["분리대두단백", "식물성크림", "수크랄로스"]}',
    });

    setAIConfig({
      provider: 'gemini',
      model: 'gemini-3.8-flash',
      geminiApiKey: 'test-gemini-api-key',
      enabled: true,
      maxRetries: 0,
    });

    const parsed = {
      ingredients: [
        '분리대두단백1(분리대두단백, 레시틴)(미국산)',
        '식물성크림2(콘플레이크, 덱스트린)(뉴질랜드산)',
        '수크랄로스(감미료)',
      ],
      uncertain: [],
      allergens: [],
      score: 3,
    };

    const result = await refineParsedLabel(
      '원재료명 및 함량: 분리대두단백1(분리대두단백, 레시틴)(미국산), 식물성크림2(콘플레이크, 덱스트린)(뉴질랜드산), 수크랄로스(감미료)',
      parsed,
    );

    // Should restore full parentheses from original
    expect(result.ingredients).toContain('분리대두단백1(분리대두단백, 레시틴)(미국산)');
    expect(result.ingredients).toContain('식물성크림2(콘플레이크, 덱스트린)(뉴질랜드산)');
    expect(result.ingredients).toContain('수크랄로스(감미료)');
  });
});