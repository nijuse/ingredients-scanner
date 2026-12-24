import AsyncStorage from '@react-native-async-storage/async-storage';
import {
  AI_CACHE_TTL_DAYS,
  AI_ENABLED,
  AI_MAX_CACHE_ENTRIES,
  AI_MAX_RETRIES,
  AI_MODEL,
  AI_PROVIDER,
  AI_TIMEOUT_MS,
  AI_API_KEY,
  AI_FALLBACK_MODELS,
} from 'react-native-dotenv';

/**
 * AI Configuration for Ingredient Extraction
 * Uses the Gemini API (via @google/genai) or the mock provider for testing.
 *
 * IMPORTANT: Model ID MUST be provided via AI_MODEL environment variable.
 * No hardcoded defaults - this prevents invalid model names like "Gemini 4 Hydrogen".
 * Valid model IDs: gemini-3.6-flash, gemini-3.8-flash, gemini-3.1-flash-lite
 * See: https://ai.google.dev/gemini-api/docs/models/gemini
 */

export type AIProvider = 'gemini' | 'mock';

export interface AIConfig {
  provider: AIProvider;
  model: string;
  geminiApiKey: string;
  maxTokens: number;
  temperature: number;
  timeoutMs: number;
  maxRetries: number;
  cacheTTLMs: number;
  maxCacheEntries: number;
  enabled: boolean;
}

// Parse fallback models from env (comma-separated)
// Must be valid Gemini model IDs (e.g., gemini-3.6-flash, gemini-3.8-flash)
function parseFallbackModels(envValue: string | undefined): readonly string[] {
  if (!envValue || !envValue.trim()) {
    // Default fallback models - valid Gemini model IDs (matching .env.example)
    return [
      'gemini-3.6-flash',
      'gemini-3.8-flash',
      'gemini-3.1-flash-lite',
    ] as const;
  }
  return envValue
    .split(',')
    .map(m => m.trim())
    .filter(Boolean) as readonly string[];
}

// Fallback models for rate limit / quota exceeded handling
// Ordered by preference: when one hits limit, try the next
// Configure via AI_FALLBACK_MODELS env var (comma-separated)
export const FALLBACK_MODELS: readonly string[] =
  parseFallbackModels(AI_FALLBACK_MODELS);

// Storage key for persisting the last successfully used model
const LAST_SUCCESSFUL_MODEL_STORAGE_KEY =
  '@ingredientsScanner:lastSuccessfulModel';

// Get the last successfully used model from persistent storage
export async function getLastSuccessfulModel(): Promise<string | null> {
  try {
    const stored = await AsyncStorage.getItem(
      LAST_SUCCESSFUL_MODEL_STORAGE_KEY,
    );
    return stored || null;
  } catch (e) {
    console.warn('[AI Config] Failed to load last successful model:', e);
    return null;
  }
}

// Save the last successfully used model to persistent storage
export async function setLastSuccessfulModel(model: string): Promise<void> {
  try {
    await AsyncStorage.setItem(LAST_SUCCESSFUL_MODEL_STORAGE_KEY, model);
  } catch (e) {
    console.warn('[AI Config] Failed to save last successful model:', e);
  }
}

// Clear the last successful model (e.g., on user logout or reset)
export async function clearLastSuccessfulModel(): Promise<void> {
  try {
    await AsyncStorage.removeItem(LAST_SUCCESSFUL_MODEL_STORAGE_KEY);
  } catch (e) {
    console.warn('[AI Config] Failed to clear last successful model:', e);
  }
}

// Default configuration - override via .env or runtime config
// NOTE: model is NOT set here - it MUST come from AI_MODEL env var
export const defaultAIConfig: AIConfig = {
  provider: 'gemini',
  model: '', // Will be set from AI_MODEL env var in getAIConfig()
  geminiApiKey: '',
  maxTokens: 1024,
  temperature: 0.1,
  timeoutMs: 30_000,
  maxRetries: 0,
  cacheTTLMs: 7 * 24 * 60 * 60 * 1000,
  maxCacheEntries: 500,
  enabled: false,
};

// Model options per provider (for UI selection)
// Valid Gemini model IDs - must match .env.example and actual API model names
export const AI_MODELS = {
  gemini: [
    { id: 'gemini-3.6-flash', name: 'Gemini 3.6 Flash' },
    { id: 'gemini-3.8-flash', name: 'Gemini 3.8 Flash' },
    { id: 'gemini-3.1-flash-lite', name: 'Gemini 3.1 Flash Lite' },
  ],
} as const;

// System prompt for Korean ingredient extraction
export const INGREDIENT_EXTRACTION_SYSTEM_PROMPT =
  '당신은 한국 식품 원재료명 전문가이자 안전성 평가 전문가입니다. 주어진 OCR 텍스트와 1차 파싱 결과에서 원재료명 및 함량 구역에 적힌 원재료를 추출하여 JSON 배열로 반환하세요.\n\n' +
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
  '10. **출력 형식**: 오직 JSON 객체 하나만 반환: {"ingredients":["원재료1", "원재료2", ...]}. 설명, 마크다운, 생각 과정 금지.\n\n' +
  '---\n' +
  '참고: 추출된 원재료는 추후 다음과 같은 기준으로 안전성 분류됩니다 (분류 시 참고용):\n' +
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
  '   - 알레르기 유발 성분은 일반적인 유해성과 구분하여 allergen으로 분류하세요.\n' +
  '중요: 특정 식품 첨가물이 포함되었다는 이유만으로 avoid 처리하지 마세요. BHA, BHT, TBHQ, 사카린, 사이클라메이트, 아질산나트륨, 타르색소 등도 성분명만으로 avoid 처리하지 말고, 실제 사용 조건, 관련 규제 및 확인 가능한 과학적 근거를 고려하여 판단하세요.';

// System prompt for Korean product & ingredient safety classification
export const INGREDIENT_CLASSIFICATION_SYSTEM_PROMPT =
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
  '설명, 마크다운, 생각 과정 금지.';

export function buildClassificationUserPrompt(ingredients: string[]): string {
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
    '{"productClassification":{"category":"moderate","reason":"당류, 나트륨, 합성 감미료, 발암 의심 물질(아질산나트륨) 포함으로 과다 섭취 시 주의 필요"},"ingredientClassifications":[\n' +
    '  {"name":"밀가루(밀, 글루텐)","category":"moderate","reason":"글루텐 함유, 밀 알레르기 주의"},\n' +
    '  {"name":"정제수","category":"safe","reason":"순수한 물, 무해"},\n' +
    '  {"name":"설탕","category":"moderate","reason":"당류, 과다 섭취 시 비만/당뇨 위험"},\n' +
    '  {"name":"대두유","category":"safe","reason":"식물성 기름, 필수지방산 공급원"},\n' +
    '  {"name":"수크랄로스(감미료)","category":"moderate","reason":"인공 감미료, 적정 섭취량 권장"},\n' +
    '  {"name":"아질산나트륨","category":"avoid","reason":"발암 의심 물질(니트로소아민 생성 가능), 가공육류 보존료"},\n' +
    '  {"name":"땅콩","category":"allergen","reason":"강한 알레르기 유발 물질, 알레르기 표시 대상"}\n' +
    ']}\n\n' +
    '위 원재료만 분석하여 {"productClassification":...,"ingredientClassifications":[...]} JSON으로만 응답하세요.'
  );
}

export function buildUserPrompt(
  ingredientOcrText: string,
  parsedIngredients: string[],
  uncertainIngredients: string[] = [],
): string {
  const uncertainSection =
    uncertainIngredients.length > 0
      ? `\n\n[중요] 1차 파싱에서 불확실로 분류된 항목들 (OCR 오인식으로 조각난 동일 원재료의 변형들 - 반드시 조합/복원하여 온전한 원재료명으로 재구성하세요):\n${uncertainIngredients.join(
          ', ',
        )}`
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

// Runtime config getter (can be extended to read from AsyncStorage, env, etc.)
let runtimeConfig: AIConfig | null = null;

function readProvider(value: string | undefined): AIProvider | undefined {
  const normalized = value?.trim().toLowerCase();
  return normalized === 'gemini' || normalized === 'mock'
    ? normalized
    : undefined;
}

function readPositiveInteger(
  value: string | undefined,
  fallback: number,
): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed > 0 ? parsed : fallback;
}

function readNonNegativeInteger(
  value: string | undefined,
  fallback: number,
): number {
  const parsed = Number(value);
  return Number.isInteger(parsed) && parsed >= 0 ? parsed : fallback;
}

// Initialize config with last successful model (call once at app startup)
export async function initializeAIConfig(): Promise<AIConfig> {
  if (runtimeConfig) return runtimeConfig;

  const globalConfig = globalThis as typeof globalThis & {
    __AI_PROVIDER__?: string;
    __AI_ENABLED__?: boolean | string;
    __AI_API_KEY__?: string;
  };
  const provider =
    readProvider(globalConfig.__AI_PROVIDER__ ?? AI_PROVIDER) ??
    defaultAIConfig.provider;
  const enabledValue = globalConfig.__AI_ENABLED__ ?? AI_ENABLED;
  const cacheDays = readPositiveInteger(AI_CACHE_TTL_DAYS, 7);

  // Model MUST come from AI_MODEL environment variable - no hardcoded defaults
  // This prevents invalid model names like "Gemini 4 Hydrogen" from being used
  const modelFromEnv = AI_MODEL?.trim();
  if (provider === 'gemini' && !modelFromEnv) {
    throw new Error(
      'AI_MODEL environment variable is required for Gemini provider. ' +
        'Set AI_MODEL in your .env file with a valid Gemini model ID ' +
        '(e.g., gemini-3.6-flash, gemini-3.8-flash). ' +
        'See https://ai.google.dev/gemini-api/docs/models/gemini',
    );
  }

  // Check for persisted last successful model and use it instead of default
  const lastSuccessfulModel = await getLastSuccessfulModel();
  const modelToUse =
    lastSuccessfulModel && FALLBACK_MODELS.includes(lastSuccessfulModel)
      ? lastSuccessfulModel
      : modelFromEnv ?? '';

  runtimeConfig = {
    ...defaultAIConfig,
    provider,
    model: modelToUse,
    geminiApiKey: (globalConfig.__AI_API_KEY__ ?? AI_API_KEY ?? '').trim(),
    timeoutMs: readPositiveInteger(AI_TIMEOUT_MS, defaultAIConfig.timeoutMs),
    maxRetries: readNonNegativeInteger(
      AI_MAX_RETRIES,
      defaultAIConfig.maxRetries,
    ),
    cacheTTLMs: cacheDays * 24 * 60 * 60 * 1000,
    maxCacheEntries: readPositiveInteger(
      AI_MAX_CACHE_ENTRIES,
      defaultAIConfig.maxCacheEntries,
    ),
    enabled: String(enabledValue ?? '').toLowerCase() === 'true',
  };

  if (lastSuccessfulModel && modelToUse !== modelFromEnv) {
    console.log('[AI Config] Using last successful model:', modelToUse);
  }

  return runtimeConfig;
}

// Synchronous getter for backward compatibility (uses cached runtimeConfig or env default)
// Note: For first call, prefer initializeAIConfig() to get persisted model
export function getAIConfig(): AIConfig {
  if (runtimeConfig) return runtimeConfig;

  // Fallback to env default if not initialized
  const globalConfig = globalThis as typeof globalThis & {
    __AI_PROVIDER__?: string;
    __AI_ENABLED__?: boolean | string;
    __AI_API_KEY__?: string;
  };
  const provider =
    readProvider(globalConfig.__AI_PROVIDER__ ?? AI_PROVIDER) ??
    defaultAIConfig.provider;
  const enabledValue = globalConfig.__AI_ENABLED__ ?? AI_ENABLED;
  const cacheDays = readPositiveInteger(AI_CACHE_TTL_DAYS, 7);

  const modelFromEnv = AI_MODEL?.trim();
  if (provider === 'gemini' && !modelFromEnv) {
    throw new Error(
      'AI_MODEL environment variable is required for Gemini provider. ' +
        'Set AI_MODEL in your .env file with a valid Gemini model ID ' +
        '(e.g., gemini-3.6-flash, gemini-3.8-flash). ' +
        'See https://ai.google.dev/gemini-api/docs/models/gemini',
    );
  }

  runtimeConfig = {
    ...defaultAIConfig,
    provider,
    model: modelFromEnv ?? '',
    geminiApiKey: (globalConfig.__AI_API_KEY__ ?? AI_API_KEY ?? '').trim(),
    timeoutMs: readPositiveInteger(AI_TIMEOUT_MS, defaultAIConfig.timeoutMs),
    maxRetries: readNonNegativeInteger(
      AI_MAX_RETRIES,
      defaultAIConfig.maxRetries,
    ),
    cacheTTLMs: cacheDays * 24 * 60 * 60 * 1000,
    maxCacheEntries: readPositiveInteger(
      AI_MAX_CACHE_ENTRIES,
      defaultAIConfig.maxCacheEntries,
    ),
    enabled: String(enabledValue ?? '').toLowerCase() === 'true',
  };

  return runtimeConfig;
}

export function setAIConfig(config: Partial<AIConfig>): void {
  runtimeConfig = { ...getAIConfig(), ...config };
}

export function isAIEnabled(): boolean {
  const config = getAIConfig();
  return (
    config.enabled &&
    (config.provider === 'mock' || Boolean(config.geminiApiKey))
  );
}
