/**
 * AI-powered ingredient extraction and refinement
 * Uses @google/genai with Gemini
 */

import AsyncStorage from '@react-native-async-storage/async-storage';
import { GoogleGenAI } from '@google/genai';
import { AIConfig, getAIConfig, initializeAIConfig, setLastSuccessfulModel, INGREDIENT_EXTRACTION_SYSTEM_PROMPT, buildUserPrompt, isAIEnabled, INGREDIENT_CLASSIFICATION_SYSTEM_PROMPT, buildClassificationUserPrompt, FALLBACK_MODELS } from '@/config/ai';
import { extractIngredientSection } from '@/utils/ingredientSection';
import type { ParsedLabel } from '@/utils/labelParser';

// Create configured Google GenAI client (reuse for efficiency)
function getGeminiClient(config: AIConfig) {
  return new GoogleGenAI({
    apiKey: config.geminiApiKey,
  });
}

// Types
export interface AIRefineResult {
  ingredients: string[];
  fromCache: boolean;
  latencyMs: number;
  error?: string;
}

interface CacheEntry {
  ingredients: string[];
  timestamp: number;
}

// In-memory LRU cache
class LRUCache<K, V> {
  private cache = new Map<K, V>();
  private maxSize: number;

  constructor(maxSize: number) {
    this.maxSize = maxSize;
  }

  get(key: K): V | undefined {
    const value = this.cache.get(key);
    if (value !== undefined) {
      // Move to end (most recently used)
      this.cache.delete(key);
      this.cache.set(key, value);
    }
    return value;
  }

  set(key: K, value: V): void {
    if (this.cache.has(key)) {
      this.cache.delete(key);
    } else if (this.cache.size >= this.maxSize) {
      // Remove least recently used (first entry)
      const firstKey = this.cache.keys().next().value;
      if (firstKey !== undefined) {
        this.cache.delete(firstKey);
      }
    }
    this.cache.set(key, value);
  }

  clear(): void {
    this.cache.clear();
  }

  get size(): number {
    return this.cache.size;
  }
}

// Cache instances
const memoryCache = new LRUCache<string, CacheEntry>(100);
const CACHE_STORAGE_KEY = '@ingredientsScanner:aiCache';

// Generate cache key from OCR text and parsed ingredients
function generateCacheKey(
  config: AIConfig,
  rawOcrText: string,
  parsedIngredients: string[],
  uncertainIngredients: string[],
  scanRevision?: number,
): string {
  const revisionPart = scanRevision !== undefined ? `|rev:${scanRevision}` : '';
  const combined = `${config.provider}:${config.model}|${rawOcrText}|${[...parsedIngredients].sort().join(',')}|uncertain:${[...uncertainIngredients].sort().join(',')}${revisionPart}`;
  // Use a simple polynomial rolling hash with modulo to prevent overflow
  // Avoids bitwise operations for lint compliance
  const MOD = 1000000007; // Large prime
  const BASE = 31;
  let hash = 0;
  for (let i = 0; i < combined.length; i++) {
    hash = (hash * BASE + combined.charCodeAt(i)) % MOD;
  }
  // Add a suffix from the end of the string for uniqueness
  const suffix = combined.slice(-6).replace(/[^a-zA-Z0-9]/g, '');
  return `ai_${hash.toString(36)}${suffix}`;
}

// Load persistent cache from AsyncStorage
async function loadPersistentCache(): Promise<Map<string, CacheEntry>> {
  try {
    const stored = await AsyncStorage.getItem(CACHE_STORAGE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored) as Record<string, CacheEntry>;
      const map = new Map<string, CacheEntry>();
      const now = Date.now();
      const config = getAIConfig();

      for (const [key, entry] of Object.entries(parsed)) {
        // Check TTL
        if (now - entry.timestamp < config.cacheTTLMs) {
          map.set(key, entry);
        }
      }
      return map;
    }
  } catch (e) {
    console.warn('[AI Parser] Failed to load persistent cache:', e);
  }
  return new Map();
}

// Save persistent cache to AsyncStorage
async function savePersistentCache(cache: Map<string, CacheEntry>): Promise<void> {
  try {
    const obj = Object.fromEntries(cache);
    await AsyncStorage.setItem(CACHE_STORAGE_KEY, JSON.stringify(obj));
  } catch (e) {
    console.warn('[AI Parser] Failed to save persistent cache:', e);
  }
}

// Persistent cache (loaded on first use)
let persistentCache: Map<string, CacheEntry> | null = null;

async function getPersistentCache(): Promise<Map<string, CacheEntry>> {
  if (!persistentCache) {
    persistentCache = await loadPersistentCache();
  }
  return persistentCache;
}

// Call the Gemini API via Google GenAI SDK with proper timeout
async function callGemini(
  config: AIConfig,
  systemPrompt: string,
  userPrompt: string,
  signal: AbortSignal,
): Promise<string> {
  const client = getGeminiClient(config);

  console.log('[AI Parser] Calling Gemini API...', { model: config.model, promptLength: userPrompt.length });

  // Create abort promise that rejects when signal fires
  const abortPromise = new Promise<never>((_, reject) => {
    const handler = () => {
      console.log('[AI Parser] Abort signal received');
      reject(new Error('AI request aborted'));
      signal.removeEventListener('abort', handler);
    };
    signal.addEventListener('abort', handler);
  });

  // Make the API call
  const apiPromise = client.models.generateContent({
    model: config.model,
    contents: userPrompt,
    config: {
      systemInstruction: systemPrompt,
      maxOutputTokens: config.maxTokens,
      temperature: config.temperature,
      thinkingConfig: { thinkingBudget: 0 },
    },
  });

  try {
    // Race the API call against abort signal
    // Note: @google/genai SDK doesn't natively support AbortSignal cancellation,
    // so this only handles timeout at the promise level. The HTTP request may
    // continue in background but we stop waiting for it.
    const response = await Promise.race([apiPromise, abortPromise]);
    console.log('[AI Parser] Gemini API response received');
    return response.text ?? '';
  } catch (error) {
    // If aborted, we still need to handle the case where the API call
    // eventually resolves/rejects to avoid unhandled rejection warnings
    if (error instanceof Error && error.message === 'AI request aborted') {
      // Attach a noop catch to the apiPromise to suppress unhandled rejection
      apiPromise.catch(() => {});
      throw error;
    }
    console.error('[AI Parser] Gemini API error:', error);
    throw error;
  }
}

// Mock provider for testing/development
async function callMock(
  _config: AIConfig,
  _systemPrompt: string,
  userPrompt: string
): Promise<string> {
  // Simulate API delay
  await new Promise<void>(resolve => setTimeout(resolve, 500));

  // Simulate accepting candidates after review
  const lines = userPrompt.split('\n');
  const ingredientLines = lines.filter(l =>
    l.startsWith('1차 파싱 결과') || l.startsWith('불확실 후보'),
  );
  const ingredients = ingredientLines.flatMap(line =>
    line
      .replace(/^1차 파싱 결과 \(확인용\):|^불확실 후보 \([^)]*\):/, '')
      .split(',')
      .map(s => s.trim())
      .filter(Boolean),
  );

  // Return slightly "improved" version (normalize spacing but preserve parentheses content)
  return JSON.stringify(Array.from(new Set(ingredients.map(i => i.replace(/\s+/g, ' ').trim()))));
}

// Main AI call with retry logic and model fallback
// Tries each model ONCE, then immediately falls back to the next model on ANY error
async function callAIWithRetry(
  config: AIConfig,
  systemPrompt: string,
  userPrompt: string,
  fallbackModels: readonly string[] = FALLBACK_MODELS
): Promise<{ result: string; model: string }> {
  let lastError: Error | null = null;

  // Build model list: start with configured model, then fallback models (excluding duplicates)
  const configuredModel = config.model;
  const modelList = [configuredModel, ...fallbackModels.filter(m => m !== configuredModel)];

  for (let modelIndex = 0; modelIndex < modelList.length; modelIndex++) {
    const currentModel = modelList[modelIndex];
    const isFallback = modelIndex > 0;

    if (isFallback) {
      console.log(`[AI Parser] Switching to fallback model: ${currentModel}`);
    }

    // Create a config with the current model
    const modelConfig: AIConfig = { ...config, model: currentModel };

    // Single attempt per model (maxRetries is 0)
    // IMPORTANT: Fallback models may need more time (cold start, larger model)
    // Give fallback models 2x the timeout
    const modelTimeoutMs = isFallback ? config.timeoutMs * 2 : config.timeoutMs;

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), modelTimeoutMs);

    try {
      console.log(`[AI Parser] Attempt 1/1 for ${modelConfig.provider} (model: ${currentModel}, timeout: ${modelTimeoutMs}ms)`);
      let result: string;
      switch (modelConfig.provider) {
        case 'gemini':
          result = await callGemini(modelConfig, systemPrompt, userPrompt, controller.signal);
          break;
        case 'mock':
          result = await callMock(modelConfig, systemPrompt, userPrompt);
          break;
        default:
          throw new Error(`Unknown provider: ${modelConfig.provider}`);
      }

      console.log(`[AI Parser] Attempt 1 succeeded with model: ${currentModel}`);
      return { result, model: currentModel };
    } catch (error) {
      lastError = error as Error;
      const errorMsg = error instanceof Error ? error.message : String(error);
      console.warn(`[AI Parser] Attempt 1 failed for model ${currentModel}:`, errorMsg);

      // On ANY error, if we have more fallback models, try the next one immediately
      if (modelIndex < modelList.length - 1) {
        console.log(`[AI Parser] Error detected for ${currentModel}, trying next fallback model...`);
        // Continue to next model in the outer loop
      }
    } finally {
      clearTimeout(timeoutId);
    }
  }

  console.error('[AI Parser] All models exhausted');
  throw lastError || new Error('AI call failed after all models');
}

function stripMarkdownCodeFence(response: string): string {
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

// Recover complete string items when the model truncates its JSON response.
function extractCompleteIngredientsFromJsonArray(text: string): string[] {
  const arrayStart = text.match(/"ingredients"\s*:\s*\[/);
  if (!arrayStart || arrayStart.index === undefined) return [];

  let index = arrayStart.index + arrayStart[0].length;
  const ingredients: string[] = [];

  while (index < text.length) {
    while (/\s/.test(text[index] ?? '')) index++;
    if (text[index] !== '"') break;

    const itemStart = index++;
    let escaped = false;
    let closed = false;

    while (index < text.length) {
      const char = text[index++];
      if (escaped) {
        escaped = false;
      } else if (char === '\\\\') {
        escaped = true;
      } else if (char === '"') {
        closed = true;
        break;
      }
    }

    if (!closed) break;

    try {
      const item: unknown = JSON.parse(text.slice(itemStart, index));
      if (typeof item === 'string') {
        const trimmed = item.trim();
        if (trimmed.length >= 2 && /[가-힣A-Za-z]/.test(trimmed)) {
          ingredients.push(trimmed);
        }
      }
    } catch {
      break;
    }

    while (/\s/.test(text[index] ?? '')) index++;
    if (text[index] !== ',') break;
    index++;
  }

  return ingredients;
}

// Parse and validate AI response
function parseAIResponse(response: string): string[] {
  const cleaned = stripMarkdownCodeFence(response);

  try {
    // Try parsing as JSON first
    const parsed = JSON.parse(cleaned);

    // Handle both formats: {"ingredients": [...]} or [...]
    let ingredients: unknown[];
    if (Array.isArray(parsed)) {
      ingredients = parsed;
    } else if (parsed && typeof parsed === 'object' && Array.isArray((parsed as { ingredients?: unknown[] }).ingredients)) {
      ingredients = (parsed as { ingredients: unknown[] }).ingredients;
    } else {
      console.warn('[AI Parser] Unexpected response format:', parsed);
      return [];
    }

    return ingredients
      .map(item => String(item).trim())
      .filter(item => item.length >= 2 && /[가-힣A-Za-z]/.test(item));
  } catch (e) {
    // JSON parsing failed - first recover complete items from a truncated JSON array.
    console.warn('[AI Parser] JSON parse failed, trying text extraction:', e);
    const recovered = extractCompleteIngredientsFromJsonArray(cleaned);
    return recovered.length > 0 ? recovered : extractIngredientsFromText(response);
  }
}

// Fallback: extract ingredients from plain text numbered list (e.g., "1. 재료명 2. 재료명")
function extractIngredientsFromText(text: string): string[] {
  const ingredients: string[] = [];

  // Match numbered items like "1. `볶은현미분말`" or "1. 볶은현미분말" or "1) 볶은현미분말"
  const numberedMatches = text.matchAll(/^\s*\d+[.)]\s*[`"']?([^`"'\n]+)[`"']?/gm);
  for (const match of numberedMatches) {
    const item = match[1].trim();
    if (item.length >= 2 && /[가-힣A-Za-z]/.test(item)) {
      ingredients.push(item);
    }
  }

  // Also match bullet points like "- 볶은현미분말" or "• 볶은현미분말"
  const bulletMatches = text.matchAll(/^\s*[-•]\s*[`"']?([^`"'\n]+)[`"']?/gm);
  for (const match of bulletMatches) {
    const item = match[1].trim();
    if (item.length >= 2 && /[가-힣A-Za-z]/.test(item)) {
      ingredients.push(item);
    }
  }

  if (ingredients.length > 0) {
    console.log('[AI Parser] Extracted ingredients from text:', ingredients);
    return ingredients;
  }

  // Last resort: extract ingredient-like words from backticks in any text
  // e.g., "Let's re-parse: `대두단백`, `분리대두단백`" -> ["대두단백", "분리대두단백"]
  const backtickMatches = text.matchAll(/`([^`\n]{2,})`/g);
  for (const match of backtickMatches) {
    const item = match[1].trim();
    // Filter for Korean ingredient-like words (at least 2 chars, mostly Korean)
    if (item.length >= 2 && /[가-힣]/.test(item) && !/^(line|줄|단계|분석|과정|이유|원인|결과)$/i.test(item)) {
      if (!ingredients.includes(item)) {
        ingredients.push(item);
      }
    }
  }

  if (ingredients.length > 0) {
    console.log('[AI Parser] Extracted ingredients from backticks:', ingredients);
    return ingredients;
  }

  console.warn('[AI Parser] Failed to extract ingredients from text:', text);
  return [];
}

/**
 * Main function to refine ingredients using AI
 * @param rawOcrText - Raw OCR text from camera
 * @param parsedIngredients - Ingredients from rule-based parser
 * @param uncertainIngredients - Uncertain ingredients for review
 * @param scanRevision - Scan revision number (for cache bypass on additional scans)
 * @param options - Optional settings
 * @param options.bypassCache - Skip cache and force fresh AI call (for debugging)
 * @returns Refined ingredient list
 */
export async function refineIngredients(
  rawOcrText: string,
  parsedIngredients: string[],
  uncertainIngredients: string[] = [],
  scanRevision?: number,
  options?: { bypassCache?: boolean },
): Promise<AIRefineResult> {
  const startTime = Date.now();
  const config = await initializeAIConfig();
  const bypassCache = options?.bypassCache ?? false;

  // Check if AI is enabled
  if (!isAIEnabled()) {
    return {
      ingredients: parsedIngredients,
      fromCache: false,
      latencyMs: 0,
      error: 'AI disabled or not configured',
    };
  }

  // Validate inputs
  if (
    !rawOcrText.trim() ||
    (parsedIngredients.length === 0 && uncertainIngredients.length === 0)
  ) {
    return {
      ingredients: parsedIngredients,
      fromCache: false,
      latencyMs: Date.now() - startTime,
      error: 'Empty input',
    };
  }

  // Check memory cache first (unless bypassing)
  const cacheKey = generateCacheKey(
    config,
    rawOcrText,
    parsedIngredients,
    uncertainIngredients,
    scanRevision,
  );

  if (!bypassCache) {
    const memCached = memoryCache.get(cacheKey);
    if (memCached) {
      console.log('[AI Parser] Cache HIT (memory):', cacheKey);
      return {
        ingredients: memCached.ingredients,
        fromCache: true,
        latencyMs: Date.now() - startTime,
      };
    }

    // Check persistent cache
    const persCache = await getPersistentCache();
    const persCached = persCache.get(cacheKey);
    if (persCached) {
      // Promote to memory cache
      memoryCache.set(cacheKey, persCached);
      console.log('[AI Parser] Cache HIT (persistent):', cacheKey);
      return {
        ingredients: persCached.ingredients,
        fromCache: true,
        latencyMs: Date.now() - startTime,
      };
    }
  } else {
    console.log('[AI Parser] Cache BYPASSED for:', cacheKey);
  }

  // Call AI
  try {
    const systemPrompt = INGREDIENT_EXTRACTION_SYSTEM_PROMPT;
    const ingredientText =
      extractIngredientSection(rawOcrText) ??
      [...parsedIngredients, ...uncertainIngredients].join(', ');
    const userPrompt = buildUserPrompt(
      ingredientText,
      parsedIngredients,
      uncertainIngredients,
    );

    console.log('[AI Parser] Calling AI for ingredient refinement...');
    const { result: response, model: successfulModel } = await callAIWithRetry(config, systemPrompt, userPrompt, FALLBACK_MODELS);

    // Save the successful model for future requests
    await setLastSuccessfulModel(successfulModel);
    console.log('[AI Parser] Saved successful model:', successfulModel);

    console.log('[AI Parser] Raw AI response:', response);
    const refined = parseAIResponse(response);

    if (refined.length === 0) {
      console.warn('[AI Parser] AI returned empty result, falling back to rule-based');
      return {
        ingredients: parsedIngredients,
        fromCache: false,
        latencyMs: Date.now() - startTime,
        error: 'Empty AI result',
      };
    }

    // Cache the result (only if not bypassing)
    if (!bypassCache) {
      const entry: CacheEntry = {
        ingredients: refined,
        timestamp: Date.now(),
      };
      memoryCache.set(cacheKey, entry);

      // Update persistent cache (async, don't await)
      const persCache = await getPersistentCache();
      const updatedCache = new Map(persCache);
      updatedCache.set(cacheKey, entry);
      // Trim if over max entries
      if (updatedCache.size > config.maxCacheEntries) {
        const keysToDelete = Array.from(updatedCache.keys()).slice(0, updatedCache.size - config.maxCacheEntries);
        keysToDelete.forEach(k => updatedCache.delete(k));
      }
      savePersistentCache(updatedCache).catch(e => console.warn('[AI Parser] Cache save failed:', e));
    }

    console.log('[AI Parser] Refined ingredients:', refined);
    return {
      ingredients: refined,
      fromCache: false,
      latencyMs: Date.now() - startTime,
    };
  } catch (error) {
    console.error('[AI Parser] AI refinement failed:', error);
    return {
      ingredients: parsedIngredients,
      fromCache: false,
      latencyMs: Date.now() - startTime,
      error: String(error),
    };
  }
}

// ==================== Classification Types & Function ====================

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
  fromCache: boolean;
  latencyMs: number;
  error?: string;
}

interface ClassificationCacheEntry {
  productClassification: ProductClassification;
  ingredientClassifications: ClassifiedIngredient[];
  timestamp: number;
}

const classificationCache = new LRUCache<string, ClassificationCacheEntry>(100);
const CLASSIFICATION_CACHE_STORAGE_KEY = '@ingredientsScanner:classificationCache';

function generateClassificationCacheKey(config: AIConfig, ingredients: string[]): string {
  const combined = `${config.provider}:${config.model}|classify|${[...ingredients].sort().join(',')}`;
  let hash = 5381;
  for (let i = 0; i < combined.length; i++) {
    const char = combined.charCodeAt(i);
    hash = (hash * 33) + char;
  }
  return `classify_${Math.abs(hash).toString(36)}`;
}

async function loadClassificationCache(): Promise<Map<string, ClassificationCacheEntry>> {
  try {
    const stored = await AsyncStorage.getItem(CLASSIFICATION_CACHE_STORAGE_KEY);
    if (stored) {
      const parsed = JSON.parse(stored) as Record<string, ClassificationCacheEntry>;
      const map = new Map<string, ClassificationCacheEntry>();
      const now = Date.now();
      const cfg = getAIConfig();
      for (const [key, entry] of Object.entries(parsed)) {
        if (now - entry.timestamp < cfg.cacheTTLMs) {
          map.set(key, entry);
        }
      }
      return map;
    }
  } catch (e) {
    console.warn('[AI Parser] Failed to load classification cache:', e);
  }
  return new Map();
}

async function saveClassificationCache(cache: Map<string, ClassificationCacheEntry>): Promise<void> {
  try {
    const obj = Object.fromEntries(cache);
    await AsyncStorage.setItem(CLASSIFICATION_CACHE_STORAGE_KEY, JSON.stringify(obj));
  } catch (e) {
    console.warn('[AI Parser] Failed to save classification cache:', e);
  }
}

let persistentClassificationCache: Map<string, ClassificationCacheEntry> | null = null;

async function getPersistentClassificationCache(): Promise<Map<string, ClassificationCacheEntry>> {
  if (!persistentClassificationCache) {
    persistentClassificationCache = await loadClassificationCache();
  }
  return persistentClassificationCache;
}

function parseClassificationResponse(response: string): { productClassification: ProductClassification; ingredientClassifications: ClassifiedIngredient[] } {
  const cleaned = stripMarkdownCodeFence(response);

  try {
    const parsed = JSON.parse(cleaned);
    if (parsed && typeof parsed === 'object') {
      // Parse product classification
      let productClassification: ProductClassification = { category: 'moderate', reason: '분류 실패' };
      if (parsed.productClassification && typeof parsed.productClassification === 'object') {
        const pc = parsed.productClassification as Record<string, unknown>;
        if (typeof pc.category === 'string' && typeof pc.reason === 'string') {
          productClassification = {
            category: pc.category as 'safe' | 'moderate' | 'avoid',
            reason: pc.reason.trim(),
          };
        }
      }

      // Parse ingredient classifications
      let ingredientClassifications: ClassifiedIngredient[] = [];
      if (Array.isArray(parsed.ingredientClassifications)) {
        ingredientClassifications = parsed.ingredientClassifications
          .map((item: unknown) => {
            if (typeof item === 'object' && item !== null) {
              const obj = item as Record<string, unknown>;
              if (typeof obj.name === 'string' && typeof obj.category === 'string') {
                return {
                  name: obj.name.trim(),
                  category: obj.category as 'safe' | 'moderate' | 'avoid' | 'allergen',
                  reason: typeof obj.reason === 'string' ? obj.reason.trim() : undefined,
                };
              }
            }
            return null;
          })
          .filter((item: ClassifiedIngredient | null): item is ClassifiedIngredient => item !== null);
      }

      return { productClassification, ingredientClassifications };
    }
    console.warn('[AI Parser] Unexpected classification response format:', parsed);
    return { productClassification: { category: 'moderate', reason: '분류 실패' }, ingredientClassifications: [] };
  } catch (e) {
    console.warn('[AI Parser] Classification JSON parse failed:', e);
    return { productClassification: { category: 'moderate', reason: '분류 실패' }, ingredientClassifications: [] };
  }
}

/**
 * Classify ingredients into safety categories using AI
 * @param ingredients - List of ingredients to classify
 * @param options - Optional settings
 * @param options.bypassCache - Skip cache and force fresh AI call
 * @returns Classification result with product and ingredient classifications
 */
export async function classifyIngredients(
  ingredients: string[],
  options?: { bypassCache?: boolean },
): Promise<ClassificationResult> {
  const startTime = Date.now();
  const config = await initializeAIConfig();
  const bypassCache = options?.bypassCache ?? false;

  if (!isAIEnabled()) {
    return {
      productClassification: { category: 'moderate', reason: 'AI 비활성화' },
      ingredientClassifications: [],
      fromCache: false,
      latencyMs: 0,
      error: 'AI disabled or not configured',
    };
  }

  if (ingredients.length === 0) {
    return {
      productClassification: { category: 'moderate', reason: '원재료 없음' },
      ingredientClassifications: [],
      fromCache: false,
      latencyMs: Date.now() - startTime,
      error: 'Empty input',
    };
  }

  // Deduplicate ingredients before classification
  const uniqueIngredients = [...new Set(ingredients.map(i => i.trim()).filter(Boolean))];

  // Check memory cache first (unless bypassing)
  const cacheKey = generateClassificationCacheKey(config, uniqueIngredients);

  if (!bypassCache) {
    const memCached = classificationCache.get(cacheKey);
    if (memCached) {
      console.log('[AI Parser] Classification Cache HIT (memory):', cacheKey);
      return {
        productClassification: memCached.productClassification,
        ingredientClassifications: memCached.ingredientClassifications,
        fromCache: true,
        latencyMs: Date.now() - startTime,
      };
    }

    // Check persistent cache
    const persCache = await getPersistentClassificationCache();
    const persCached = persCache.get(cacheKey);
    if (persCached) {
      classificationCache.set(cacheKey, persCached);
      console.log('[AI Parser] Classification Cache HIT (persistent):', cacheKey);
      return {
        productClassification: persCached.productClassification,
        ingredientClassifications: persCached.ingredientClassifications,
        fromCache: true,
        latencyMs: Date.now() - startTime,
      };
    }
  } else {
    console.log('[AI Parser] Classification Cache BYPASSED for:', cacheKey);
  }

  // Call AI for classification
  try {
    const systemPrompt = INGREDIENT_CLASSIFICATION_SYSTEM_PROMPT;
    const userPrompt = buildClassificationUserPrompt(uniqueIngredients);

    console.log('[AI Parser] Calling AI for product & ingredient classification...');
    const { result: response, model: successfulModel } = await callAIWithRetry(config, systemPrompt, userPrompt, FALLBACK_MODELS);

    // Save the successful model for future requests
    await setLastSuccessfulModel(successfulModel);
    console.log('[AI Parser] Saved successful model:', successfulModel);

    console.log('[AI Parser] Raw classification response:', response);
    const { productClassification, ingredientClassifications } = parseClassificationResponse(response);

    if (ingredientClassifications.length === 0) {
      console.warn('[AI Parser] AI returned empty ingredient classification result');
      return {
        productClassification,
        ingredientClassifications: [],
        fromCache: false,
        latencyMs: Date.now() - startTime,
        error: 'Empty AI classification result',
      };
    }

    // Cache the result (only if not bypassing)
    if (!bypassCache) {
      const entry: ClassificationCacheEntry = {
        productClassification,
        ingredientClassifications,
        timestamp: Date.now(),
      };
      classificationCache.set(cacheKey, entry);

      // Update persistent cache (async, don't await)
      const persCache = await getPersistentClassificationCache();
      const updatedCache = new Map(persCache);
      updatedCache.set(cacheKey, entry);
      if (updatedCache.size > config.maxCacheEntries) {
        const keysToDelete = Array.from(updatedCache.keys()).slice(0, updatedCache.size - config.maxCacheEntries);
        keysToDelete.forEach(k => updatedCache.delete(k));
      }
      saveClassificationCache(updatedCache).catch(e => console.warn('[AI Parser] Classification cache save failed:', e));
    }

    console.log('[AI Parser] Product classification:', productClassification);
    console.log('[AI Parser] Ingredient classifications:', ingredientClassifications);
    return {
      productClassification,
      ingredientClassifications,
      fromCache: false,
      latencyMs: Date.now() - startTime,
    };
  } catch (error) {
    console.error('[AI Parser] AI classification failed:', error);
    return {
      productClassification: { category: 'moderate', reason: '분류 실패' },
      ingredientClassifications: [],
      fromCache: false,
      latencyMs: Date.now() - startTime,
      error: String(error),
    };
  }
}

/**
 * Refine a ParsedLabel using AI
 * Keeps name and allergens from rule-based parser, only refines ingredients
 */
export async function refineParsedLabel(
  rawOcrText: string,
  parsed: ParsedLabel,
  scanRevision?: number,
  options?: { bypassCache?: boolean },
): Promise<ParsedLabel> {
  const uncertainIngredients = parsed.uncertain ?? [];
  const uncertainKeys = new Set(
    uncertainIngredients.map(ingredient => ingredient.replace(/\s/g, '').toLowerCase()),
  );
  const confirmedIngredients = parsed.ingredients.filter(
    ingredient =>
      !uncertainKeys.has(ingredient.replace(/\s/g, '').toLowerCase()),
  );

  console.log('[AI Parser] === refineParsedLabel 시작 ===');
  console.log('[AI Parser] 입력 - 확정 재료:', confirmedIngredients);
  console.log('[AI Parser] 입력 - 불확실 재료:', uncertainIngredients);

  const result = await refineIngredients(
    rawOcrText,
    confirmedIngredients,
    uncertainIngredients,
    scanRevision,
    options,
  );

  console.log('[AI Parser] refineIngredients 결과:', {
    ingredients: result.ingredients,
    fromCache: result.fromCache,
    latencyMs: result.latencyMs,
    error: result.error,
  });

  if (result.error) {
    // Preserve the original rule-based score when AI fails
    return {
      ...parsed,
      score: parsed.score,
    };
  }

  // Post-process 1: restore parentheses content from original parsed ingredients
  // The rule-based parser preserves parentheses, but AI may strip them.
  // Match AI ingredients to original parsed ingredients by base name and restore parentheses.
  const restoredIngredients = restoreParenthesesFromOriginal(
    result.ingredients,
    parsed.ingredients,
  );

  console.log('[AI Parser] 괄호 복원 후:', restoredIngredients);

  // Post-process 2: filter out non-ingredient garbage (addresses, manufacturer info, OCR fragments)
  const validatedIngredients = filterNonIngredients(restoredIngredients);

  console.log('[AI Parser] 최종 검증된 재료:', validatedIngredients);

  // Classify the validated ingredients (both product and ingredient level)
  const classificationResult = await classifyIngredients(validatedIngredients, options);

  console.log('[AI Parser] 제품 분류:', classificationResult.productClassification);
  console.log('[AI Parser] 원재료 분류:', classificationResult.ingredientClassifications);

  // Convert classification result to safetyClassification format
  const safetyClassification = {
    safe: classificationResult.ingredientClassifications
      .filter(c => c.category === 'safe')
      .map(c => ({ name: c.name, category: c.category, reason: c.reason })),
    moderate: classificationResult.ingredientClassifications
      .filter(c => c.category === 'moderate')
      .map(c => ({ name: c.name, category: c.category, reason: c.reason })),
    avoid: classificationResult.ingredientClassifications
      .filter(c => c.category === 'avoid')
      .map(c => ({ name: c.name, category: c.category, reason: c.reason })),
    allergen: classificationResult.ingredientClassifications
      .filter(c => c.category === 'allergen')
      .map(c => ({ name: c.name, category: c.category, reason: c.reason })),
  };

  return {
    ...parsed,
    ingredients: validatedIngredients,
    uncertain: [],
    score: validatedIngredients.length,
    safetyClassification,
    productSafetyClassification: classificationResult.productClassification,
  };
}

/**
 * Extract base name without parentheses content for matching
 * e.g., "분리대두단백1(분리대두단백, 레시틴)(미국산)" → "분리대두단백1"
 * e.g., "효소처리스테비아(감미료)" → "효소처리스테비아"
 */
function extractBaseName(ingredient: string): string {
  // Remove everything in parentheses (including nested)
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
 * Normalize for comparison: remove spaces, lowercase
 */
function normalizeForMatch(s: string): string {
  return s.replace(/\s/g, '').toLowerCase();
}

/**
 * Check if two ingredient names are similar (OCR typo tolerant)
 * Based on labelParser.similarToken logic
 */
function similarIngredient(a: string, b: string): boolean {
  if (a === b) return true;
  const min = Math.min(a.length, b.length);
  if (min < 3) return false;
  // Numbers must match exactly (e.g., 비타민B6 vs 비타민B1)
  const aNums = a.replace(/[가-힣]/g, '');
  const bNums = b.replace(/[가-힣]/g, '');
  if (aNums !== bNums) return false;
  // Levenshtein distance for Korean characters only
  const aKorean = a.replace(/[^가-힣]/g, '');
  const bKorean = b.replace(/[^가-힣]/g, '');
  if (aKorean.length < 3 || bKorean.length < 3) return false;

  // Simple Levenshtein
  const dp: number[][] = Array.from({ length: aKorean.length + 1 }, (_, i) => {
    const row = new Array<number>(bKorean.length + 1).fill(0);
    row[0] = i;
    return row;
  });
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
  return dist <= (min >= 8 ? 2 : 1);
}

/**
 * Restore parentheses only for ingredients selected by AI.
 * Never re-add unmatched parser candidates: AI is responsible for deciding which
 * OCR candidates are actual ingredients.
 *
 * IMPORTANT: Only use original's parentheses if AI version is missing them.
 * If AI has MORE complete content (e.g., nested brackets), prefer AI version.
 */
function restoreParenthesesFromOriginal(
  aiIngredients: string[],
  originalIngredients: string[],
): string[] {
  // Build a map from normalized base name to the full original ingredient (with parentheses)
  const originalMap = new Map<string, string>();
  for (const orig of originalIngredients) {
    const base = normalizeForMatch(extractBaseName(orig));
    if (!base) continue;

    // Keep the longest/most complete version (with most parentheses)
    const existing = originalMap.get(base);
    if (!existing || orig.length > existing.length) {
      originalMap.set(base, orig);
    }
  }

  const restored: string[] = [];
  const usedOriginalKeys = new Set<string>();

  for (const aiIng of aiIngredients) {
    const aiBase = normalizeForMatch(extractBaseName(aiIng));

    // Try exact base name match first
    let matchedOriginal = originalMap.get(aiBase);

    // If no exact match, try fuzzy match using similarIngredient
    if (!matchedOriginal) {
      for (const [origBase, origFull] of originalMap.entries()) {
        if (aiBase && similarIngredient(aiBase, origBase)) {
          matchedOriginal = origFull;
          break;
        }
      }
    }

    // If still no match, try substring containment (original logic)
    if (!matchedOriginal) {
      for (const [origBase, origFull] of originalMap.entries()) {
        if (aiBase && (aiBase.includes(origBase) || origBase.includes(aiBase))) {
          matchedOriginal = origFull;
          break;
        }
      }
    }

    if (matchedOriginal && !usedOriginalKeys.has(matchedOriginal)) {
      // Only restore parentheses from original if AI version is SHORTER/LESS COMPLETE.
      // This prevents replacing AI's better nested-bracket content with original's truncated version.
      const aiParenContent = extractParenthesesContent(aiIng);
      const origParenContent = extractParenthesesContent(matchedOriginal);

      // Use original only if it has MORE parenthetical content than AI
      // (meaning AI stripped something that original preserved)
      if (origParenContent.length > aiParenContent.length) {
        restored.push(matchedOriginal);
      } else {
        // AI has equal or more complete content - keep AI version
        restored.push(aiIng);
      }
      usedOriginalKeys.add(matchedOriginal);
    } else {
      // No match found, use AI version as-is
      restored.push(aiIng);
    }
  }

  return restored;
}

/**
 * Extract all content inside parentheses/brackets for comparison.
 * Returns concatenated content of all parenthetical groups.
 */
function extractParenthesesContent(ingredient: string): string {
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

/**
 * Attempt to fix common bracket issues in OCR/ingredient text.
 * Returns the fixed string or null if it can't be reasonably fixed.
 */
function fixBrackets(ingredient: string): string | null {
  const trimmed = ingredient.trim();
  if (!trimmed) return null;

  // Count brackets
  const openParen = (trimmed.match(/\(/g) || []).length;
  const closeParen = (trimmed.match(/\)/g) || []).length;
  const openBracket = (trimmed.match(/\[/g) || []).length;
  const closeBracket = (trimmed.match(/\]/g) || []).length;

  // If balanced, return as-is
  if (openParen === closeParen && openBracket === closeBracket) {
    return trimmed;
  }

  let fixed = trimmed;

  // Fix unclosed parentheses: "수크랄로스(감미 시만!" -> "수크랄로스(감미료)"
  // Common OCR errors inside parentheses: "시만!" -> "료", "김미료" -> "감미료", etc.
  if (openParen > closeParen) {
    // Find the last opening parenthesis and fix content after it
    const lastOpenParen = fixed.lastIndexOf('(');
    if (lastOpenParen >= 0) {
      const beforeParen = fixed.slice(0, lastOpenParen + 1); // includes '('
      let afterParen = fixed.slice(lastOpenParen + 1);

      // Fix common OCR garbled endings inside parentheses
      // Pattern: Korean chars followed by ! ~ _ or end of string
      afterParen = afterParen
        .replace(/\s*시만[!~!_]*$/, '료')
        .replace(/\s*김미료[!~!_]*$/, '감미료')
        .replace(/감미\s*시만[!~!_]*$/, '감미료')
        .replace(/[가-힣\s]+[!~!_]+$/, '감미료'); // fallback for any garbled ending

      // Ensure closing parenthesis
      if (!afterParen.endsWith(')')) {
        afterParen = afterParen + ')';
      }

      fixed = beforeParen + afterParen;
    } else if (fixed.endsWith(')') === false) {
      // No opening paren found but we expected one - just close
      fixed = fixed + ')';
    }
  }

  // Fix unclosed brackets
  if (openBracket > closeBracket) {
    if (fixed.endsWith(']') === false) {
      fixed = fixed + ']';
    }
  }

  // Fix extra closing brackets (less common)
  if (closeParen > openParen) {
    fixed = fixed.replace(/^\)+/, '');
  }
  if (closeBracket > openBracket) {
    fixed = fixed.replace(/^\]+/, '');
  }

  // Verify the fix resulted in balanced brackets
  const newOpenParen = (fixed.match(/\(/g) || []).length;
  const newCloseParen = (fixed.match(/\)/g) || []).length;
  const newOpenBracket = (fixed.match(/\[/g) || []).length;
  const newCloseBracket = (fixed.match(/\]/g) || []).length;

  if (newOpenParen === newCloseParen && newOpenBracket === newCloseBracket) {
    return fixed;
  }

  // If still unbalanced, try a more aggressive fix: remove unmatched brackets
  let balanced = '';
  let depth = 0;
  for (const ch of fixed) {
    if (ch === '(' || ch === '[') {
      depth++;
      balanced += ch;
    } else if (ch === ')' || ch === ']') {
      if (depth > 0) {
        depth--;
        balanced += ch;
      }
      // Skip unmatched closing brackets
    } else {
      balanced += ch;
    }
  }
  // Remove any remaining unclosed opening brackets content
  if (depth > 0) {
    // Find the last balanced position
    let balDepth = 0;
    let lastBalanced = -1;
    for (let i = 0; i < balanced.length; i++) {
      if (balanced[i] === '(' || balanced[i] === '[') balDepth++;
      else if (balanced[i] === ')' || balanced[i] === ']') balDepth = Math.max(0, balDepth - 1);
      if (balDepth === 0) lastBalanced = i;
    }
    if (lastBalanced >= 0) {
      balanced = balanced.slice(0, lastBalanced + 1);
    }
  }

  // Final check
  const finalOpenParen = (balanced.match(/\(/g) || []).length;
  const finalCloseParen = (balanced.match(/\)/g) || []).length;
  const finalOpenBracket = (balanced.match(/\[/g) || []).length;
  const finalCloseBracket = (balanced.match(/\]/g) || []).length;

  if (finalOpenParen === finalCloseParen && finalOpenBracket === finalCloseBracket && balanced.length >= 2) {
    return balanced;
  }

  return null; // Can't fix
}

/**
 * Filter out obvious non-ingredient garbage from AI output.
 * Only catches clear non-food text (addresses, manufacturer info, lot numbers, etc.)
 * The AI should handle intelligent reconstruction of ingredients from OCR fragments.
 */
function filterNonIngredients(ingredients: string[]): string[] {
  // Only the most obvious non-ingredient patterns
  const nonIngredientPatterns = [
    // Addresses/locations
    /^\d+호\s*\(?[가-힣]+동\)?$/,
    /^\d+호$/,
    /\d+\s*호.*(?:동|읍|면|리|구|시|군|로|길)/,
    /^(서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주)(특별시|광역시|도)?$/,
    /(시|군|구)\s*(로|길)\s*\d+/,
    /도로명|지번/,

    // Manufacturer/seller info
    /제조원|판매원|유통전문|유통\s*전문|업체|법인|상호|주식회사|\(주\)/,

    // Packaging/container/label info
    /포장재질|HDPE|용기|라벨|동봉된/,

    // Lot/serial/barcode numbers
    /^(제조|로트|LOT|바코드|일련)?\s*\d{4,}$/,
    /^\d{4,}\s*(년|월|일)?$/,

    // Nutrition facts only
    /^[\d\s.%]+$/,
    /^(열량|단백질|지방|탄수화물|나트륨|당류|콜레스테롤|트랜스지방|포화지방)\s*[\d.]+\s*(kcal|g|mg|%)?$/,

    // Consumption/storage/warning phrases
    /^(섭취|보관|직사광선|습한|주의|알레르기|알류|가금류|고객|상담|센터|전화|연락처)$/,

    // Very short fragments (1-2 chars) or no Korean
    /^[ㄱ-ㅎㅏ-ㅣA-Za-z0-9\s]{1,2}$/,
    /^[^가-힣]*$/,
  ];

  const compiledPatterns = nonIngredientPatterns.map(p => new RegExp(p));
  const seen = new Set<string>();

  // 필터링 전/후 상세 로깅
  console.log('[AI Parser] === 필터링 전 재료 목록 ===');
  ingredients.forEach((ing, idx) => console.log(`  [${idx}] ${ing}`));

  const filtered = ingredients.filter(ing => {
    const trimmed = ing.trim();
    if (trimmed.length === 0) {
      console.log('[AI Parser] Filtered out (empty):', ing);
      return false;
    }

    // Attempt to fix bracket issues instead of rejecting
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
      // Try to fix the brackets
      const fixed = fixBrackets(trimmed);
      if (fixed) {
        console.log('[AI Parser] Fixed brackets:', trimmed, '->', fixed);
        processed = fixed;
      } else {
        console.log('[AI Parser] Filtered out (unfixable brackets):', trimmed);
        return false;
      }
    }

    const key = normalizeForMatch(processed);
    if (seen.has(key)) {
      console.log('[AI Parser] Filtered out (duplicate):', processed);
      return false;
    }
    seen.add(key);

    for (const pattern of compiledPatterns) {
      if (pattern.test(processed)) {
        console.log('[AI Parser] Filtered out (non-ingredient pattern):', processed);
        return false;
      }
    }

    // Must have at least 1 Korean character
    if (!/[가-힣]/.test(processed)) {
      console.log('[AI Parser] Filtered out (no Korean):', processed);
      return false;
    }

    // Keep the processed (potentially fixed) version
    return true;
  }).map(ing => {
    // Apply the same fix to all returned ingredients for consistency
    const trimmed = ing.trim();
    const fixed = fixBrackets(trimmed);
    return fixed || trimmed;
  });

  console.log('[AI Parser] === 필터링 후 재료 목록 ===');
  filtered.forEach((ing, idx) => console.log(`  [${idx}] ${ing}`));
  console.log('[AI Parser] 필터링 요약:', { before: ingredients.length, after: filtered.length, removed: ingredients.length - filtered.length });

  return filtered;
}

// Cache management functions
export async function clearAICache(): Promise<void> {
  memoryCache.clear();
  persistentCache = null;
  await AsyncStorage.removeItem(CACHE_STORAGE_KEY);
}

export async function getAICacheStats(): Promise<{ memory: number; persistent: number }> {
  const pers = await getPersistentCache();
  return {
    memory: memoryCache.size,
    persistent: pers.size,
  };
}