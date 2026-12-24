import { extractIngredientSection } from '@/utils/ingredientSection';

/** 원재료 안전도 분류 타입 (allergen 포함) */
export type IngredientSafetyCategory = 'safe' | 'moderate' | 'avoid' | 'allergen';

/** 제품 안전도 분류 타입 (allergen 제외 - 제품 전체는 알레르기 카테고리가 될 수 없음) */
export type ProductSafetyCategory = 'safe' | 'moderate' | 'avoid';

/** 분류된 원재료 (상세 설명 포함) */
export type CategorizedIngredient = {
  name: string;
  category: IngredientSafetyCategory;
  reason?: string;
};

/** 원재료 안전도 분류 결과 */
export type IngredientSafetyClassification = {
  safe: CategorizedIngredient[];
  moderate: CategorizedIngredient[];
  avoid: CategorizedIngredient[];
  allergen: CategorizedIngredient[];
};

/** 제품 안전도 분류 결과 */
export type ProductSafetyClassification = {
  category: ProductSafetyCategory;
  reason: string;
};

export type ParsedLabel = {
  ingredients: string[];
  /** AI 검토가 필요한 항목 (uncertain 구분 없음 - 모든 항목이 검토 대상) */
  uncertain?: string[];
  allergens: string[];
  score: number;
  /** AI 기반 제품 안전도 분류 결과 */
  productSafetyClassification?: ProductSafetyClassification;
  /** AI 기반 원재료 안전도 분류 결과 (상세) */
  safetyClassification?: IngredientSafetyClassification;
};

/** 원재료/제품명이 아닌 줄을 걸러내는 키워드 */
const NOISE =
  /제품명|제\s*명|품명|내명|품목보고|보고번호|식품유형|기타가공품|소비기한|제조원|조원|판매원|유통전문|유통\s*전문|업체|법인|상호|주소|도로명|지번|시\s*[군구]|[군구]\s*[시군]|로\s*\d+|길\s*\d+|번지|전화|연락처|대표|사업자|등록번호|우편|고객센터|상담|경기도|서울|특별시|광역시|도\s*[시군]|공항대로|수레로|섭취|보관|직사광선|습한|특이체질|알러지|알레르기|알류|가금류|고객상담|구입처|교환처|포장재질|HDPE|용기|라벨|혼합하여|스푼|내용량|제조시|제품과|사용한|려방법|랑법|량법|주의사항/;

/** 알레르기 경고문에 나열되는 단어들. 한 줄에 3개 이상 나오면 경고문으로 판단 */
const ALLERGEN_WORDS = [
  '메밀',
  '밀',
  '땅콩',
  '대두',
  '우유',
  '고등어',
  '새우',
  '돼지고기',
  '복숭아',
  '토마토',
  '닭고기',
  '쇠고기',
  '오징어',
  '조개',
  '호두',
  '아황산',
  '게',
  '알류',
];

/** 원재료명 및 함량 머리말 (OCR 오인식 변형 포함) */
const ANCHOR = /(?:원|재)?\s*[재]?\s*[료로]\s*명?\s*및\s*함\s*량\s*[|1lI]?/g;

function countAllergenWords(line: string): number {
  return ALLERGEN_WORDS.filter(w => line.includes(w)).length;
}

/** 괄호 밖의 쉼표/마침표로 나누기. 괄호가 안 맞으면 단순 분할 */
function splitTopLevel(text: string): string[] {
  const open = (text.match(/\(|\[/g) || []).length;
  const close = (text.match(/\)|\]/g) || []).length;
  // Split on commas and periods (Korean ingredient lists often use periods)
  const separators = /[,，、.。]/;
  if (open !== close) {
    return text.split(separators);
  }
  const out: string[] = [];
  let depth = 0;
  let cur = '';
  for (const ch of text) {
    if (ch === '(' || ch === '[') depth++;
    if (ch === ')' || ch === ']') depth = Math.max(0, depth - 1);
    if (separators.test(ch) && depth === 0) {
      out.push(cur);
      cur = '';
    } else {
      cur += ch;
    }
  }
  out.push(cur);
  return out;
}

function cleanToken(t: string): string {
  return t
    .replace(/^[\s|:：;.·\-\\/]+|[\s|:：;.·\-\\/]+$/g, '')
    .replace(/^\d(?=[가-힣])/, '') // "0아미노산" 같은 앞 숫자 잡음
    .replace(/\s+/g, ' ')
    .trim();
}

export function parseLabel(raw: string): ParsedLabel {
  const lines = raw
    .split('\n')
    .map(l => l.trim())
    .filter(Boolean);

  // 제품명은 OCR에서 추출하지 않음 (모달에서만 입력받음)
  const ingredientSection = extractIngredientSection(raw);
  const ingredientLines =
    ingredientSection === null
      ? lines
      : ingredientSection
          .split('\n')
          .map(line => line.trim())
          .filter(Boolean);

  // 알레르기 "함유/향" 표시는 전체 OCR에서 찾는다 (전체 알레르기 단어 리스트 기준)
  // 형식 예: "밀/토마토/우유/대두 함유", "대두 함유", "알레르기: 밀, 대두, 우유 함유"
  const allergens: string[] = [];
  for (const line of lines) {
    // 알레르기 표시가 있는 줄인지 확인 (함유, 향, 알레르기 키워드)
    if (!/함유|향|알레르기/.test(line)) continue;

    // 해당 줄에서 ALLERGEN_WORDS에 있는 모든 알레르기 단어 찾기
    // 알레르기 단어 뒤에 괄호가 있는 경우(예: "알류(계란)") 전체를 추출
    for (const allergen of ALLERGEN_WORDS) {
      const escapedAllergen = allergen.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      // 패턴: 알레르기단어 + 선택적 괄호 내용 (예: "알류(계란)")
      const pattern = new RegExp(`${escapedAllergen}(?:\\([^)]+\\))?`);
      const match = line.match(pattern);
      if (match) {
        allergens.push(match[0]);
      }
    }
  }

  const kept: string[] = [];
  for (let line of ingredientLines) {
    // 알레르기 경고문 라인 건너뛰기 (예: "우유, 밀, 알류(계란) 함유")
    // 함유/향 키워드가 있고 알레르기 단어가 1개 이상 포함된 경우
    if (/함유|향/.test(line) && countAllergenWords(line) >= 1) {
      continue;
    }
    // 알레르기 표시(함유/향) 제거 - 모든 알레르기 단어 대상
    for (const allergen of ALLERGEN_WORDS) {
      const escaped = allergen.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
      line = line.replace(new RegExp(`${escaped}\\s*[함향]\\s*유?`, 'g'), ' ');
    }
    if (NOISE.test(line)) continue;
    if (countAllergenWords(line) >= 3) continue;
    // 원재료 줄은 거의 항상 쉼표/퍼센트/괄호/마침표가 있다
    if (!/[,，%()[\].。]/.test(line)) continue;
    kept.push(line);
  }

  const seen = new Set<string>();
  let ingredients: string[] = [];
  const pieces = kept.flatMap(line => splitTopLevel(line.replace(ANCHOR, ' ')));
  for (const piece of pieces) {
    // '|'는 표 테두리라서 그 기준으로 다시 나눈다
    for (const sub of piece.split('|')) {
      const tok = cleanToken(sub);
      if (tok.length < 2) continue;
      if (!/[가-힣A-Za-z]/.test(tok)) continue; // 숫자/기호만 있는 조각 제거
      const key = tok.replace(/\s/g, '');
      if (seen.has(key)) continue;
      seen.add(key);
      ingredients.push(tok);
    }
  }
  // 알레르기 경고문에서 새어 들어온 단어("돼지고기", "복숭아" ...)가 2개 이상이면 제거
  const allergenOnly = ingredients.filter(t => ALLERGEN_WORDS.includes(t));
  if (allergenOnly.length >= 2) {
    ingredients = ingredients.filter(t => !ALLERGEN_WORDS.includes(t));
  }

  return {
    ingredients,
    allergens: Array.from(new Set(allergens)),
    score: ingredients.length,
  };
}
export const norm = (t: string) => t.replace(/\s/g, '');

export function levenshtein(a: string, b: string): number {
  const dp: number[][] = Array.from({ length: a.length + 1 }, (_, i) => {
    const row = new Array<number>(b.length + 1).fill(0);
    row[0] = i;
    return row;
  });
  for (let j = 1; j <= b.length; j++) dp[0][j] = j;

  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      dp[i][j] = Math.min(
        dp[i - 1][j] + 1,
        dp[i][j - 1] + 1,
        dp[i - 1][j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1),
      );
    }
  }
  return dp[a.length][b.length];
}

/** OCR 오인식으로 한두 글자만 다른 같은 원재료인지 판단 (한글 글자 차이만 허용) */
export function similarToken(a: string, b: string): boolean {
  if (a === b) return true;
  const min = Math.min(a.length, b.length);
  if (min < 4) return false;
  // 숫자/영문이 다르면 다른 항목 (비타민B6 vs 비타민B1)
  if (a.replace(/[가-힣]/g, '') !== b.replace(/[가-힣]/g, '')) return false;
  return levenshtein(a, b) <= (min >= 8 ? 2 : 1);
}

/** 두 제품명이 같은 제품으로 볼 수 있는지 (OCR 오차 허용) */
export function isSameProduct(a: string, b: string): boolean {
  const na = norm(a).toLowerCase();
  const nb = norm(b).toLowerCase();
  if (na === nb) return true;
  const min = Math.min(na.length, nb.length);
  if (min >= 3 && (na.includes(nb) || nb.includes(na))) return true;
  return levenshtein(na, nb) <= Math.max(1, Math.floor(min * 0.25));
}

type Cluster = {
  variants: Map<string, number>; // 표기 -> 등장 횟수
  n: number; // 이 항목이 나온 판독 수
  key: string; // 비교용 대표 키
};

function representative(c: Cluster): string {
  return [...c.variants.entries()].sort((a, b) => b[1] - a[1])[0][0];
}

/**
 * 여러 번 읽은 결과를 합친다.
 * - 원재료: 서로 다른 2회 이상의 판독에서 나온 항목 (한두 글자 다른 OCR 변형은 같은 항목으로 묶고,
 *   가장 많이 읽힌 표기를 채택해서 오인식을 보정한다)
 *   공통 항목이 3개 미만이면 점수가 가장 높은 판독 1개를 그대로 쓴다.
 * - 한 번만 나온 항목은 AI 검토 후보로 uncertain에 남긴다.
 * - includeUnconfirmed 옵션으로 단독 판독 후보도 결과에 포함한다.
 * - 순서: 점수가 가장 높은 판독의 순서를 따른다 (함량 순 표기 유지)
 */
export function mergeReadings(
  readings: ParsedLabel[],
  options: { includeUnconfirmed?: boolean } = {},
): ParsedLabel {
  if (readings.length === 0) {
    return { ingredients: [], uncertain: [], allergens: [], score: 0 };
  }
  const best = readings.reduce((a, b) => (b.score > a.score ? b : a));

  // 원재료를 비슷한 표기끼리 묶는다
  const clusters: Cluster[] = [];
  readings.forEach(r => {
    const countedIn = new Set<Cluster>(); // 한 판독은 한 항목에 1번만 기여
    r.ingredients.forEach(tok => {
      const key = norm(tok);
      let cluster = clusters.find(c => similarToken(c.key, key));
      if (!cluster) {
        cluster = { variants: new Map(), n: 0, key };
        clusters.push(cluster);
      }
      cluster.variants.set(tok, (cluster.variants.get(tok) || 0) + 1);
      if (!countedIn.has(cluster)) {
        countedIn.add(cluster);
        cluster.n += 1;
      }
    });
  });

  const bestKeys = best.ingredients.map(norm);
  const position = (c: Cluster) => {
    const idx = bestKeys.findIndex(k => similarToken(k, c.key));
    return idx === -1 ? 1e6 : idx;
  };

  const consensusClusters = clusters
    .filter(c => c.n >= 2)
    .sort((a, b) => position(a) - position(b) || b.n - a.n);

  const allergens = Array.from(new Set(readings.flatMap(r => r.allergens)));
  const useConsensus = consensusClusters.length >= 3;
  const includeUnconfirmed = options.includeUnconfirmed ?? false;
  const allClusters = includeUnconfirmed
    ? [...clusters].sort((a, b) => position(a) - position(b) || b.n - a.n)
    : consensusClusters;
  const ingredients = includeUnconfirmed
    ? allClusters.map(representative)
    : useConsensus
    ? consensusClusters.map(representative)
    : best.ingredients;

  const uncertain = clusters
    .filter(c => c.n === 1)
    .sort((a, b) => position(a) - position(b))
    .map(representative);

  return {
    ingredients,
    uncertain,
    allergens,
    score: ingredients.length,
  };
}

/** Append newly scanned ingredients while preserving the current result. */
export function mergeAdditionalReadings(
  existing: ParsedLabel,
  additions: ParsedLabel,
  reviewedUncertain: string[] = [],
): ParsedLabel {
  const ingredients = [...existing.ingredients];

  for (const ingredient of additions.ingredients) {
    if (
      !ingredients.some(current =>
        similarToken(norm(current), norm(ingredient)),
      )
    ) {
      ingredients.push(ingredient);
    }
  }

  const uncertainCandidates = [
    ...(existing.uncertain ?? []),
    ...(additions.uncertain ?? []),
  ].filter(
    candidate =>
      !reviewedUncertain.some(reviewed =>
        similarToken(norm(reviewed), norm(candidate)),
      ),
  );
  const uncertain = uncertainCandidates
    .map(
      candidate =>
        ingredients.find(current =>
          similarToken(norm(current), norm(candidate)),
        ) ?? candidate,
    )
    .filter(
      (candidate, index, all) =>
        all.findIndex(other => similarToken(norm(other), norm(candidate))) ===
        index,
    );

  return {
    ingredients,
    uncertain,
    allergens: Array.from(
      new Set([...existing.allergens, ...additions.allergens]),
    ),
    score: ingredients.length,
    // Preserve AI classifications from existing result
    safetyClassification: existing.safetyClassification,
    productSafetyClassification: existing.productSafetyClassification,
  };
}

// AI Refinement Integration
// Import dynamically to avoid circular dependencies
let refineParsedLabelFn:
  | typeof import('@/utils/aiIngredientParser').refineParsedLabel
  | null = null;

async function getRefineFn() {
  if (!refineParsedLabelFn) {
    const mod = await import('@/utils/aiIngredientParser');
    refineParsedLabelFn = mod.refineParsedLabel;
  }
  return refineParsedLabelFn;
}

/**
 * Refine a ParsedLabel using AI (async)
 * Keeps name and allergens from rule-based parser, only refines ingredients
 * Falls back to original parsed result if AI fails or is disabled
 */
export async function refineWithAI(
  rawText: string,
  parsed: ParsedLabel,
  scanRevision?: number,
  options?: { bypassCache?: boolean },
): Promise<ParsedLabel> {
  try {
    const refineFn = await getRefineFn();
    return await refineFn(rawText, parsed, scanRevision, options);
  } catch (error) {
    console.warn(
      '[labelParser] AI refinement failed, using rule-based result:',
      error,
    );
    return parsed;
  }
}

/**
 * Synchronous version - returns original parsed result immediately
 * Use this when you need synchronous behavior (AI runs in background)
 */
export function refineWithAISync(
  _rawText: string,
  parsed: ParsedLabel,
  _scanRevision?: number,
): ParsedLabel {
  return parsed;
}
