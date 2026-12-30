# Ingredients Scanner

AI 기반 식품 원재료 분석 및 안전성 평가 애플리케이션입니다. 모바일 카메라로 식품 포장지를 촬영하면 OCR로 텍스트를 추출하고, Google Gemini AI를 통해 원재료를 분석하여 안전성을 분류합니다.

## 🏗️ 아키텍처 개요

```
┌─────────────────┐     HTTPS      ┌─────────────────┐
│   Mobile App    │ ─────────────► │   Backend API   │
│  (React Native) │                │    (NestJS)     │
└─────────────────┘                └────────┬────────┘
                                            │
                                            ▼
                                   ┌─────────────────┐
                                   │  Google Gemini  │
                                   │      AI         │
                                   └─────────────────┘
```

### 데이터 플로우

```
Camera → OCR → Rule-based Parser → AI Refinement → Safety Classification → Results
```

1. **카메라 촬영**: `react-native-vision-camera`로 고화질 이미지 캡처
2. **OCR 텍스트 추출**: Gemini Vision으로 이미지에서 텍스트 인식
3. **원재료 파싱**: 규칙 기반 1차 파싱으로 원재료 후보 추출
4. **AI 정제**: Gemini로 OCR 오류 보정, 괄호 내용 보존하며 원재료 재구성
5. **안전성 분류**: 각 원재료를 `safe` | `moderate` | `avoid` | `allergen` 4단계로 분류
6. **결과 표시**: 제품 전체 안전도 및 원재료별 상세 정보 제공

---

## 📦 프로젝트 구조

```
ingredients-scanner/
├── backend/                    # NestJS 백엔드 API
│   ├── src/
│   │   ├── config/            # 환경 설정 검증 (Zod)
│   │   ├── common/            # 공통 필터, 파이프, 가드
│   │   ├── modules/
│   │   │   ├── health/        # 헬스체크 (/health, /ready)
│   │   │   └── scan/          # 스캔 모듈 (핵심 비즈니스 로직)
│   │   │       ├── scan.controller.ts   # REST 엔드포인트
│   │   │       ├── scan.service.ts      # 비즈니스 로직
│   │   │       ├── ai.service.ts        # Gemini AI 연동
│   │   │       └── scan.schemas.ts      # Zod 검증 스키마
│   │   ├── app.module.ts      # 루트 모듈
│   │   └── main.ts            # 부트스트랩 (Swagger, CORS, Throttling)
│   ├── test/                  # E2E 테스트 (Vitest + Supertest)
│   └── package.json
│
├── mobile/                     # React Native 모바일 앱
│   ├── src/
│   │   ├── components/        # 재사용 UI 컴포넌트
│   │   ├── screens/           # 화면 (Scanner, Results, History, Compare)
│   │   ├── navigation/        # React Navigation 설정
│   │   ├── store/             # Zustand 상태 관리
│   │   ├── utils/             # 유틸리티 (AI 파서, 캐시, OCR)
│   │   └── App.tsx
│   └── package.json
│
└── README.md                   # 이 파일
```

---

## 🚀 주요 기능

### 백엔드 API 엔드포인트

| 엔드포인트 | 메서드 | 설명 | 제한 |
|-----------|--------|------|------|
| `/api/scan` | POST | 이미지 업로드 → 전체 분석 (OCR + 분류) | 20 req/min |
| `/api/scan/ocr` | POST | 이미지 → OCR 텍스트만 추출 | 10 req/sec |
| `/api/scan/refine` | POST | OCR 텍스트 → 원재료 정제 및 분류 | 30 req/sec |
| `/api/scan/compare` | POST | 여러 제품 원재료 비교 및 추천 | 30 req/min |
| `/health` | GET | Liveness probe (로드밸런서용) | - |
| `/ready` | GET | Readiness probe (트래픽 수신 준비) | - |
| `/docs` | GET | Swagger UI (개발 환경) | - |

### 안전성 분류 기준

| 분류 | 설명 | 예시 |
|------|------|------|
| **safe** (먹어도 돼요) | 일반적인 섭취 조건에서 안전 | 곡류, 채소, 과일, 비타민, 미네랄 |
| **moderate** (쏘쏘) | 섭취량/빈도/개인 특성에 따라 주의 | 당류, 나트륨, 합성보존료, 감미료, 착색료 |
| **avoid** (먹지 말아요) | 구체적 근거에 따라 섭취 회피 권장 | 법적 기준 위반 성분, 유해 물질 혼입 |
| **allergen** (알레르기 주의) | 특정인에게 알레르기 위험 | 땅콩, 새우, 밀, 대두, 우유, 계란 등 |

### 모바일 앱 주요 기능

- **실시간 카메라 스캔**: Vision Camera로 고성능 프레임 처리
- **OCR 텍스트 인식**: 온디바이스 OCR + 서버 AI 하이브리드
- **히스토리 관리**: AsyncStorage로 스캔 기록 영구 보관
- **제품 비교**: 여러 제품 동시 비교 및 추천 제품 표시
- **다크 모드 지원**: 시스템 테마 자동 추종

---

## 🛠️ 기술 스택

### Backend
- **Framework**: NestJS 12 (ESM, TypeScript 6)
- **AI**: Google GenAI SDK (`@google/genai`) - Gemini 3.8 Flash
- **Validation**: Zod 4 + `StandardSchemaValidationPipe`
- **Rate Limiting**: `@nestjs/throttler` (다중 버킷: default/scan/refine/ocr)
- **Config**: `@nestjs/config` (Zod 스키마 검증)
- **Docs**: `@nestjs/swagger` (OpenAPI 3.0)
- **Health**: `@nestjs/terminus` (liveness/readiness)
- **Testing**: Vitest 5 + Supertest (E2E)

### Mobile
- **Framework**: React Native 0.87 + React 19
- **Navigation**: React Navigation 7 (Native Stack + Bottom Tabs)
- **Camera**: `react-native-vision-camera` 5.2 + Worklets
- **OCR**: `react-native-vision-camera-ocr-plus` 2.0
- **State**: Zustand 5
- **Storage**: `@react-native-async-storage/async-storage` 2
- **Animations**: Reanimated 4 + Gesture Handler 3

---

## ⚙️ 환경 설정

### 백엔드 필수 환경 변수

```env
# .env (backend/)
PORT=3000
NODE_ENV=development

# Google Gemini API (필수)
GEMINI_API_KEY=your_gemini_api_key_here
GEMINI_MODEL=gemini-3.8-flash

# CORS (프로덕션 필수)
CORS_ORIGIN=https://your-app-domain.com

# Swagger (프로덕션에서 선택적 활성화)
SWAGGER_ENABLED=false
```

### 모바일 환경 변수

```env
# .env (mobile/)
API_BASE_URL=http://localhost:3000/api
```

> **보안 주의**: 모바일 앱에 API 키를 직접 포함하지 마세요. 모든 AI 요청은 백엔드 프록시를 통해야 합니다.

---

## 🏃‍♂️ 로컬 개발 실행

### 사전 요구사항

- Node.js ≥ 22.11.0
- pnpm ≥ 9.0.0
- iOS: Xcode 15+, CocoaPods
- Android: Android Studio, JDK 17

### 백엔드 실행

```bash
cd backend

# 의존성 설치
pnpm install

# 개발 서버 (Watch 모드)
pnpm run start:dev

# 프로덕션 빌드
pnpm run build
pnpm run start:prod

# 테스트
pnpm run test          # 단위 테스트
pnpm run test:e2e      # E2E 테스트
pnpm run test:cov      # 커버리지 리포트
```

서버 실행 후: `http://localhost:3000/docs`에서 Swagger UI 확인

### 모바일 실행

```bash
cd mobile

# 의존성 설치
pnpm install  # 또는 bun install

# iOS (최초 1회 pod install 필요)
cd ios && bundle exec pod install && cd ..
pnpm run ios

# Android
pnpm run android

# Metro 번들러만 실행
pnpm run start
```

---

## 📚 API 사용 예시

### 이미지 분석 (전체 파이프라인)

```bash
curl -X POST http://localhost:3000/api/scan \
  -F "file=@/path/to/food-package.jpg"
```

**응답 예시:**
```json
{
  "status": "ok",
  "data": {
    "ingredients": [
      "밀가루(밀, 글루텐)",
      "정제수",
      "설탕",
      "대두유",
      "수크랄로스(감미료)"
    ],
    "safetyClassification": {
      "safe": [
        {"name": "정제수", "category": "safe", "reason": "일반적인 식품 원료인 물"},
        {"name": "대두유", "category": "safe", "reason": "일반적인 식용유지"}
      ],
      "moderate": [
        {"name": "설탕", "category": "moderate", "reason": "당류로 과다 섭취 시 섭취량 관리 필요"},
        {"name": "수크랄로스(감미료)", "category": "moderate", "reason": "식품 첨가물로 사용량과 섭취 빈도를 고려할 필요가 있음"}
      ],
      "avoid": [],
      "allergen": [
        {"name": "밀가루(밀, 글루텐)", "category": "allergen", "reason": "밀을 포함한 원재료로 밀 알레르기가 있는 사람은 주의 필요"},
        {"name": "대두유", "category": "allergen", "reason": "대두 유래 원료로 대두 알레르기가 있는 사람은 주의 필요"}
      ]
    },
    "productSafetyClassification": {
      "category": "moderate",
      "reason": "당류와 알레르기 유발 원재료가 포함되어 있어 개인별 주의 필요"
    }
  }
}
```

### 제품 비교

```bash
curl -X POST http://localhost:3000/api/scan/compare \
  -H "Content-Type: application/json" \
  -d '{
    "products": [
      {
        "productName": "제품 A",
        "ingredients": ["밀가루", "설탕", "대두유", "소금"]
      },
      {
        "productName": "제품 B",
        "ingredients": ["현미가루", "올리고당", "코코넛오일", "천일염"]
      }
    ]
  }'
```

**응답 예시:**
```json
{
  "status": "ok",
  "data": {
    "products": [
      {"name": "제품 A", "safe": 1, "moderate": 2, "avoid": 0, "score": -1.5},
      {"name": "제품 B", "safe": 2, "moderate": 1, "avoid": 0, "score": 3.5}
    ],
    "recommendation": {
      "productName": "제품 B",
      "reason": "제품 B은(는) 2개의 좋은 원재료가 있고, 피해야 할 원재료가 0개로 가장 적습니다."
    }
  }
}
```

---

## 🧪 테스트

### 백엔드

```bash
cd backend

# 단위 테스트
pnpm run test

# E2E 테스트 (실제 HTTP 요청)
pnpm run test:e2e

# 커버리지
pnpm run test:cov
```

### 모바일

```bash
cd mobile

pnpm run test
```

---

## 🚢 프로덕션 배포

### 백엔드 체크리스트

- [ ] `NODE_ENV=production` 설정
- [ ] `CORS_ORIGIN` 구체적 도메인으로 제한 (와일드카드 금지)
- [ ] `GEMINI_API_KEY` 안전하게 주입 (Secret Manager 등)
- [ ] `SWAGGER_ENABLED=false` (또는 인증 뒤 배치)
- [ ] 헬스체크 엔드포인트(`/health`, `/ready`) 로드밸런서 연동
- [ ] `trust proxy` 활성화 (로드밸런서 뒤 구성 시)
- [ ] Graceful shutdown 훅 검증 (`SIGTERM` 처리)

### 모바일 빌드

```bash
cd mobile

# iOS (Xcode에서 Archive → TestFlight/App Store)
pnpm run ios --configuration Release

# Android (AAB 생성)
cd android && ./gradlew bundleRelease && cd ..
```

---

## 🔒 보안 고려사항

1. **API 키 관리**: Gemini API 키는 백엔드 서버에만 저장, 모바일 앱에 노출 금지
2. **파일 업로드 검증**: Magic bytes 검증 + MIME 타입 + 크기 제한 (5MB)
3. **Rate Limiting**: 엔드포인트별 차등 제한으로 DoS 방지
4. **CORS**: 프로덕션에서 구체적 도메인만 허용
5. **입력 검증**: Zod 스키마로 모든 요청 바디/파라미터 검증
6. **에러 메시지**: 스택 트레이스 등 내부 정보 클라이언트 노출 금지

---

## 📝 주요 구현 특징

### AI 프롬프트 엔지니어링
- **OCR 프롬프트**: 원문 그대로 추출, 해석 금지
- **원재료 추출**: 괄호 내용 보존, OCR 오타 적극 보정, 불확실 항목 재구성
- **안전성 분류**: 4단계 카테고리, 과학적 근거 기반, 알레르기 별도 분류

### 폴백 전략
- Gemini 모델 실패 시 자동 폴백 (`gemini-3.8-flash` → `gemini-3.6-flash` → `gemini-3.1-flash-lite`)
- Rate limit/quota/timeout 감지 시 재시도
- 성공한 모델을 동일 요청 내 재사용 (`context.preferredModel`)

### 파일 시그니처 검증
```typescript
// Magic bytes로 실제 파일 타입 검증
const FILE_SIGNATURES = {
  'image/jpeg': [[0xff, 0xd8, 0xff]],
  'image/png': [[0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]],
  'image/webp': [[0x52, 0x49, 0x46, 0x46]], // RIFF + "WEBP" at offset 8
};
```

---

## 🤝 기여 가이드

1. 이슈 생성 후 브랜치 생성 (`feature/`, `fix/`, `refactor/`)
2. 커밋 메시지: `타입: 설명` (예: `feat: 제품 비교 API 추가`)
3. PR 전 테스트 통과 확인 (`pnpm run test` / `pnpm run test:e2e`)
4. 린트/포맷: `pnpm run lint` / `pnpm run format`

---

## 📄 라이선스

UNLICENSED - Private Project

---

## 📞 지원 및 문의

- 백엔드 이슈: [Backend Issues](../../issues)
- 모바일 이슈: [Mobile Issues](../../issues)
- 아키텍처 논의: [Discussions](../../discussions)