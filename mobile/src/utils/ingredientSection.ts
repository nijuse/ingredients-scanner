// 더 엄격한 원재료 헤더 패턴: "원재료명", "원료명", "재료명", "원재료명 및 함량" 등만 매치
// 임의의 "로명", "명및" 같은 조합은 제외
const INGREDIENT_HEADER = /(?:원\s*)?(?:재\s*)?료\s*명\s*(?:및\s*함\s*량)?\s*[:：|]?/i;
const NEXT_SECTION = /(?:알레르기|알러지|영양\s*(?:성분|정보)|주의\s*사항|섭취\s*(?:방법|량|시)|보관\s*(?:방법|상태|시)|내용\s*량|소비\s*기한|유통\s*기한|품질\s*유지\s*기한|제조\s*원|판매\s*원|유통\s*전문|식품\s*유형|기타\s*가공품|(?:품목|이력).{0,8}번호|포장\s*재질|고객\s*센터|교환\s*및\s*반품|원산지|상호|업체|법인|주소|도로명|지번|전화|연락처|대표|사업자|등록\s*번호|우편|\d+\s*(?:g|mg|ml|회|스푼)|함유)/i;
const ALLERGEN_WORDS = [
  '메밀', '땅콩', '대두', '우유', '고등어', '새우', '돼지고기', '복숭아',
  '토마토', '닭고기', '쇠고기', '오징어', '조개', '호두', '아황산', '게',
  '알류',
];

function isAllergenWarning(line: string): boolean {
  const count = ALLERGEN_WORDS.filter(word => line.includes(word)).length;
  return count >= 3;
}

/** 원재료명 머리말 이후부터 다음 정보 구역 전까지의 OCR 텍스트 */
export function extractIngredientSection(raw: string): string | null {
  const lines = raw.split('\n');

  for (let i = 0; i < lines.length; i++) {
    const match = INGREDIENT_HEADER.exec(lines[i]);
    if (!match || match.index === undefined) continue;

    const section: string[] = [];
    const firstLine = lines[i].slice(match.index + match[0].length);
    const candidates = [firstLine, ...lines.slice(i + 1)];

    for (const candidate of candidates) {
      if (isAllergenWarning(candidate)) break;

      const boundary = NEXT_SECTION.exec(candidate);
      const content = boundary?.index === undefined
        ? candidate
        : candidate.slice(0, boundary.index);
      const shortFragment = boundary && !/[가-힣A-Za-z0-9]{2,}/.test(content.trim());
      if (content.trim() && !shortFragment) section.push(content.trim());
      if (boundary) break;
    }

    return section.join('\n').trim();
  }

  return null;
}
