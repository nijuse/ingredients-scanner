import { z } from 'zod';

// Security: reasonable limits to prevent DoS
const MAX_STRING_LENGTH = 10000;
const MAX_ARRAY_LENGTH = 100;
const MAX_PRODUCTS = 10;

export const refineTextSchema = z.object({
  rawOcrText: z.string().min(1, 'OCR 텍스트가 필요합니다.').max(MAX_STRING_LENGTH, 'OCR 텍스트가 너무 깁니다.'),
  parsedIngredients: z.array(z.string().min(1).max(MAX_STRING_LENGTH)).max(MAX_ARRAY_LENGTH).optional().default([]),
  uncertainIngredients: z.array(z.string().min(1).max(MAX_STRING_LENGTH)).max(MAX_ARRAY_LENGTH).optional().default([]),
});

export type RefineTextRequest = z.infer<typeof refineTextSchema>;

export const compareProductSchema = z.object({
  productName: z.string().min(1, '제품명이 필요합니다.').max(200, '제품명이 너무 깁니다.'),
  ingredients: z.array(z.string().min(1).max(MAX_STRING_LENGTH)).min(1, '최소 1개의 원재료가 필요합니다.').max(MAX_ARRAY_LENGTH, '원재료가 너무 많습니다.'),
});

export const compareProductsSchema = z.object({
  products: z.array(compareProductSchema).min(2, '2개 이상의 제품이 필요합니다.').max(MAX_PRODUCTS, '최대 10개 제품까지 비교 가능합니다.'),
});

export type CompareProductsRequest = z.infer<typeof compareProductsSchema>;

export const ocrResponseSchema = z.object({
  status: z.literal('ok'),
  data: z.object({
    text: z.string(),
  }),
});

export type OcrResponse = z.infer<typeof ocrResponseSchema>;

export const scanResponseSchema = z.object({
  status: z.literal('ok'),
  data: z.object({
    ingredients: z.array(z.string()),
    safetyClassification: z.object({
      safe: z.array(z.object({ name: z.string(), category: z.literal('safe'), reason: z.string().optional() })),
      moderate: z.array(z.object({ name: z.string(), category: z.literal('moderate'), reason: z.string().optional() })),
      avoid: z.array(z.object({ name: z.string(), category: z.literal('avoid'), reason: z.string().optional() })),
      allergen: z.array(z.object({ name: z.string(), category: z.literal('allergen'), reason: z.string().optional() })),
    }),
    productSafetyClassification: z.object({
      category: z.enum(['safe', 'moderate', 'avoid']),
      reason: z.string(),
    }),
  }),
});

export type ScanResponse = z.infer<typeof scanResponseSchema>;

export const compareProductsResponseSchema = z.object({
  status: z.literal('ok'),
  data: z.object({
    products: z.array(
      z.object({
        name: z.string(),
        safe: z.number(),
        moderate: z.number(),
        avoid: z.number(),
        score: z.number(),
      }),
    ),
    recommendation: z.object({
      productName: z.string(),
      reason: z.string(),
    }),
  }),
});

export type CompareProductsResponse = z.infer<typeof compareProductsResponseSchema>;