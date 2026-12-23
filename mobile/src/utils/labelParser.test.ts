import { extractIngredientSection } from '@/utils/ingredientSection';
import {
  mergeAdditionalReadings,
  mergeReadings,
  parseLabel,
  type ParsedLabel,
} from '@/utils/labelParser';

const parsed = (ingredients: string[], allergens: string[] = []): ParsedLabel => ({
  ingredients,
  allergens,
  score: ingredients.length,
});

describe('ingredient section extraction', () => {
  it('stops at allergy and product information below the ingredient list', () => {
    const raw = [
      '제품명: 단백질쉐이크',
      '원재료명 및 함량: 분리유청단백(미국산), 코코아분말(코코아, 설탕), 레시틴',
      '알레르기: 대두, 우유, 호두 함유',
      '40 g을 동봉된 스푼으로 섭취하세요.',
      '이력추적관리번호: 123456',
    ].join('\n');

    expect(extractIngredientSection(raw)).toBe(
      '분리유청단백(미국산), 코코아분말(코코아, 설탕), 레시틴',
    );
    expect(extractIngredientSection('재료명 및 함량: 정제수, 설탕\n주의사항: 보관'))
      .toBe('정제수, 설탕');
    expect(parseLabel(raw).ingredients).toEqual([
      '분리유청단백(미국산)',
      '코코아분말(코코아, 설탕)',
      '레시틴',
    ]);
  });

  it('cuts off garbled serving and tracking details', () => {
    const ingredients = '분리유청단백, 정제수';

    expect(extractIngredientSection([
      `원재료명 및 함량: ${ingredients}`,
      '회 40 g을 동봉된스100을 아',
    ].join('\n'))).toBe(ingredients);
    expect(extractIngredientSection([
      `원재료명 및 함량: ${ingredients}`,
      'S 이력주적등국번호(11',
    ].join('\n'))).toBe(ingredients);
  });

  it('keeps parsing comma-separated text when the heading is not visible', () => {
    const label = parseLabel('밀가루, 설탕, 정제수\n섭취방법: 물과 함께 드세요.');

    expect(extractIngredientSection('밀가루, 설탕, 정제수')).toBeNull();
    expect(label.ingredients).toEqual(['밀가루', '설탕', '정제수']);
  });
});

describe('scan aggregation', () => {
  it('combines all unique ingredients from multiple readings (deduplicated by similarity)', () => {
    const merged = mergeReadings([
      parsed(['분리대두단백', '레시틴', '정제소금', '볶은귀리']),
      parsed(['분리대두단백', '레시틴', '정제소금']),
      parsed(['분리대두단백', '레시틴', '정제소금']),
    ]);

    // All unique ingredients included, OCR variants merged, uncertain is empty
    expect(merged.ingredients).toEqual([
      '분리대두단백',
      '레시틴',
      '정제소금',
      '볶은귀리',
    ]);
    expect(merged.uncertain).toEqual([]);
  });

  it('combines all unique ingredients from additional scan readings', () => {
    const merged = mergeReadings(
      [
        parsed(['분리대두단백', '레시틴', '정제소금', '볶은귀리']),
        parsed(['분리대두단백', '레시틴', '정제소금', '덱스트린']),
        parsed(['분리대두단백', '레시틴', '정제소금']),
      ],
      { includeUnconfirmed: true },
    );

    // All unique ingredients included, uncertain is empty
    expect(merged.ingredients).toEqual([
      '분리대두단백',
      '레시틴',
      '정제소금',
      '볶은귀리',
      '덱스트린',
    ]);
    expect(merged.uncertain).toEqual([]);
  });

  it('appends new ingredients without replacing existing results or duplicating OCR variants', () => {
    const existing: ParsedLabel = {
      ingredients: ['분리대두단백', '레시틴'],
      allergens: ['대두'],
      score: 5,
    };
    const merged = mergeAdditionalReadings(
      existing,
      parsed(['분리대두단백질', '볶은귀리'], ['우유']),
    );

    expect(merged.ingredients).toEqual([
      '분리대두단백',
      '레시틴',
      '볶은귀리',
    ]);
    expect(merged.allergens).toEqual(['대두', '우유']);
  });

  it('adds only ingredients accepted by AI review', () => {
    const existing: ParsedLabel = {
      ingredients: ['분리대두단백', '레시틴'],
      allergens: ['대두'],
      score: 5,
    };
    const additions = mergeReadings(
      [parsed(['분리대두단백', '볶은귀리', '덱스트린'])],
      { includeUnconfirmed: true },
    );
    const aiRefined = parsed(['볶은귀리']);

    const merged = mergeAdditionalReadings(
      existing,
      aiRefined,
      additions.uncertain ?? [],
    );

    expect(merged.ingredients).toEqual([
      '분리대두단백',
      '레시틴',
      '볶은귀리',
    ]);
    expect(merged.ingredients).not.toContain('덱스트린');
    expect(merged.uncertain).toEqual([]);
  });

  it('clears previously uncertain candidates after AI review', () => {
    const existing: ParsedLabel = {
      ingredients: ['분리대두단백', '볶은귀리', '덱스트린'],
      uncertain: ['볶은귀리', '덱스트린'],
      allergens: [],
      score: 6,
    };

    const merged = mergeAdditionalReadings(
      existing,
      parsed(['볶은귀리']),
      ['볶은귀리'],
    );

    expect(merged.uncertain).toEqual(['덱스트린']);
  });
});
