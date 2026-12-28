import { API_BASE_URL } from '@/config/env';

export interface ClassifiedIngredient {
  name: string;
  category: 'safe' | 'moderate' | 'avoid' | 'allergen';
  reason?: string;
}

export interface ProductClassification {
  category: 'safe' | 'moderate' | 'avoid';
  reason: string;
}

export interface SafetyClassification {
  safe: ClassifiedIngredient[];
  moderate: ClassifiedIngredient[];
  avoid: ClassifiedIngredient[];
  allergen: ClassifiedIngredient[];
}

export interface ScanResult {
  ingredients: string[];
  safetyClassification: SafetyClassification;
  productSafetyClassification: ProductClassification;
}

export interface ScanResponse {
  status: 'ok';
  data: ScanResult;
}

export interface RefineTextRequest {
  rawOcrText: string;
  parsedIngredients: string[];
  uncertainIngredients?: string[];
}

export interface RefineTextResponse {
  status: 'ok';
  data: ScanResult;
}

export interface CompareRequest {
  products: {
    productName: string;
    ingredients: string[];
  }[];
}

export interface CompareResult {
  products: {
    name: string;
    safe: number;
    moderate: number;
    avoid: number;
    score: number;
  }[];
  recommendation: {
    productName: string;
    reason: string;
  };
}

export interface CompareResponse {
  status: 'ok';
  data: CompareResult;
}

/**
 * Send image to backend for analysis
 * Backend performs OCR + AI analysis and returns refined result
 */
export async function scanImage(imageUri: string): Promise<ScanResult> {
  type ReactNativeFile = {
    uri: string;
    name: string;
    type: string;
  };

  type ReactNativeFormData = FormData & {
    append(name: string, value: ReactNativeFile): void;
  };

  const formData = new FormData() as ReactNativeFormData;

  const filename = imageUri.split('/').pop() || 'image.jpg';
  const mimeType = filename.endsWith('.png') ? 'image/png' : 'image/jpeg';

  const file: ReactNativeFile = {
    uri: imageUri,
    name: filename,
    type: mimeType,
  };

  formData.append('file', file);

  console.log('[Scan API] Sending image to backend:', {
    uri: imageUri,
    filename,
    mimeType,
  });

  const response = await fetch(`${API_BASE_URL}/scan`, {
    method: 'POST',
    body: formData as any, // React Native FormData works at runtime but types differ from web
    headers: {
      // Don't set Content-Type - let fetch set it with boundary for FormData
      Accept: 'application/json',
    },
  });

  console.log('[Scan API] Response status:', response.status);

  if (!response.ok) {
    const errorText = await response.text();
    console.error('[Scan API] Error response:', errorText);
    throw new Error(`분석 실패: ${response.status} - ${errorText}`);
  }

  const result: ScanResponse = await response.json();
  console.log('[Scan API] Success:', result);

  if (result.status !== 'ok') {
    throw new Error('분석 결과가 올바르지 않습니다.');
  }

  return result.data;
}

/**
 * Send OCR text + parsed ingredients to backend for AI refinement
 * Used by camera scan flow (real-time OCR on frontend, AI refinement on backend)
 */
export async function refineFromText(
  request: RefineTextRequest,
): Promise<ScanResult> {
  console.log('[Scan API] Sending text for refinement:', {
    textLength: request.rawOcrText.length,
    parsedCount: request.parsedIngredients.length,
    uncertainCount: request.uncertainIngredients?.length ?? 0,
  });

  const response = await fetch(`${API_BASE_URL}/scan/refine`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(request),
  });

  console.log('[Scan API] Refine response status:', response.status);

  if (!response.ok) {
    const errorText = await response.text();
    console.error('[Scan API] Refine error response:', errorText);
    throw new Error(`정제 실패: ${response.status} - ${errorText}`);
  }

  const result: RefineTextResponse = await response.json();
  console.log('[Scan API] Refine success');

  if (result.status !== 'ok') {
    throw new Error('정제 결과가 올바르지 않습니다.');
  }

  return result.data;
}

/**
 * Compare multiple products using backend AI
 */
export async function compareProducts(
  request: CompareRequest,
): Promise<CompareResult> {
  const response = await fetch(`${API_BASE_URL}/scan/compare`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      Accept: 'application/json',
    },
    body: JSON.stringify(request),
  });

  if (!response.ok) {
    const errorText = await response.text();
    throw new Error(`제품 비교 실패: ${response.status} - ${errorText}`);
  }

  const result: CompareResponse = await response.json();

  if (result.status !== 'ok') {
    throw new Error('제품 비교 결과가 올바르지 않습니다.');
  }

  return result.data;
}
