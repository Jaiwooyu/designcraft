# 풀싹 | 옥천신문 조판 지원

**지역신문의 기사·사진·광고 영역을 기존 지면 양식에 맞춰 배치하고, 편집자가 초안을 검수해 최종본을 만들 수 있도록 돕는 AI 조판 도구입니다.**

[설치 및 실행](#설치-및-실행-방법) · [첫 지면 만들기](#첫-지면-만들기) · [CLI 개발자 가이드](#지면-분석편집-cli-개발자-가이드) · [팀 소개](#팀-소개)

## 프로젝트 개요

### 풀고자 하는 사회 문제

풀뿌리 언론은 전국 단위 매체가 세밀하게 다루기 어려운 지역의 생활 정보와 주민의 목소리를 기록합니다. 소규모 편집국에서는 제한된 인력으로 취재와 원고 작성, 자료 정리, 조판까지 맡습니다. 발행 때마다 기사, 사진, 광고를 정해진 지면에 맞춰 배치하다 보면 취재와 기사에 쓸 시간이 줄어듭니다.

풀싹 팀은 옥천신문 현장 조사에서 제보가 주로 기자 개인 카카오톡, 네이버 밴드, 전화로 들어온다는 점을 확인했습니다. 옥천신문 편집국과의 인터뷰에서는 자료 정리와 조판에 드는 인력이 주요 과제로 드러났습니다. 이 결과를 바탕으로 편집국에서 반복되는 조판 작업을 우선 지원하기로 했습니다.

### 해결책과 특장점

풀싹은 오픈소스 조판 엔진 DesignCraft에 지역신문 편집 흐름을 더한 웹 편집실입니다.

| 특징 | 편집실에서 할 수 있는 일 |
| --- | --- |
| 기존 신문 양식 재사용 | 여러 호의 IDML에서 실제 면 번호가 같은 지면끼리 비교해 지면 크기, 단 구성, 여백, 글꼴, 사진·광고 배치 사례를 면별 가이드에 기록합니다. 새 지면은 기준 사례에서 추출한 빈 IDML 템플릿으로 시작합니다. |
| 기사와 사진을 고려한 배치 | 편집국이 정한 기사 우선순위, 본문 글자 수, 사진이 지면에서 차지하는 크기를 기준으로 초안을 만듭니다. 편집 모델을 연결하면 자동 배치 계획을 요청할 수 있으며, 직접 작성한 배치 계획 JSON도 제출할 수 있습니다. |
| 원고와 사진을 한 화면에서 관리 | TXT, DOCX, HWP 5.x, HWPX 원고와 JPG·PNG 사진을 ZIP으로 일괄 등록할 수 있습니다. 옥천신문 편집 작업자는 권한 설정 후 Synology NAS의 호수별 폴더에서 사진을 골라 원고에 연결할 수 있습니다. |
| PDF 검수와 최종본 채택 | 시도별 PDF에서 여백, 본문 넘침, 사진 배치, 글꼴 등을 확인하고 수정하거나 검수한 시도를 채택합니다. 최종 ZIP에는 IDML·PDF·PNG와 검수 기록이 포함됩니다. |
| 웹 게시용 자료 준비 | 채택한 지면에서 기사를 선택하고 웹에 사용할 사진의 순서를 정한 뒤, 기사 TXT와 원본 사진을 다운로드할 수 있습니다. |

같은 23면이라도 호마다 사진 크기나 광고 위치가 다를 수 있어, 공통 속성과 배치 변형을 가이드에 함께 보존합니다. 신문 전체에 적용할 편집 규칙과 면별 예외는 편집자가 작성합니다. 분석에서 관찰한 배치 사례는 가이드의 근거로 남습니다.

실제 옥천신문의 지면을 살펴 면별 양식을 정리했고, 기자들과 기사 배치 우선순위를 확인했습니다. 지면 초안은 황민호 대표의 피드백을 받아 다듬었습니다. 작업 결과물로 옥천신문 1867호 조판 PDF와 1면 미리보기를 제작했습니다.

### 기대 효과

- 자료 준비와 초안 조판에 드는 반복 작업을 줄여 편집국이 취재와 기사 검토에 더 많은 시간을 쓸 수 있도록 돕습니다.
- 편집국의 지면 양식과 배치 기준을 다음 호에도 재사용할 수 있게 하고, 수정 이력과 최종본 채택 근거를 남깁니다.
- 인쇄 지면에 사용한 기사와 사진을 웹 게시용으로 다시 정리하는 부담을 줄입니다.

다음 개발 과제는 기사 분량과 사진 크기에 따라 생기는 지면 공백을 줄이는 배치 개선, 이메일·네이버 밴드·옥천군 공식 홈페이지의 취재 자료 수집, 웹 게시 자동화입니다.

## 설치 및 실행 방법

### Docker로 실행

Git, Linux 컨테이너를 사용할 수 있는 Docker Engine 또는 Docker Desktop, Docker Compose 2.24.4 이상이 필요합니다.

```sh
git clone https://github.com/Jaiwooyu/designcraft.git
cd designcraft
docker compose config --quiet
docker compose up -d --build --wait
```

브라우저에서 [http://127.0.0.1:8080](http://127.0.0.1:8080)을 엽니다. 첫 실행에서는 의존성을 설치하고 Rust 렌더러를 빌드합니다. 한글 지면을 테스트할 때는 사용 권한이 있는 TTF·OTF 글꼴을 **편집실 → 공통 폰트 등록**에서 올립니다.

### 소스에서 실행

Docker 없이 실행할 때는 Rust/Cargo(로컬 확인본 기준 Rust 1.95 이상), Python 3.11 이상, `uv`, Poppler의 `pdftoppm`, Node.js 22.12 이상과 npm이 필요합니다. 다음은 Windows PowerShell 기준입니다.

저장소 루트에서 백엔드를 실행합니다.

```powershell
cargo build -p designcraft-cli -p idml-render
$env:UV_PROJECT_ENVIRONMENT = "$PWD/tmp/venvs/editorial-api"
$env:UV_CACHE_DIR = "$PWD/tmp/uv-cache"
uv sync --project backend --locked
$env:DESIGNCRAFT_CLI_BIN = "$PWD/target/debug/designcraft-cli.exe"
$env:IDML_RENDER_BIN = "$PWD/target/debug/idml-render.exe"
uv run --project backend --locked python -m render_api
```

별도 터미널을 열고 같은 저장소 루트에서 프론트엔드를 실행합니다.

```powershell
$env:npm_config_cache = "$PWD/tmp/npm-cache"
npm --prefix frontend ci
npm --prefix frontend run dev
```

브라우저에서 [편집실](http://127.0.0.1:5173/)을 엽니다. 백엔드 API 문서는 [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs)에서 확인할 수 있습니다. macOS·Linux에서는 실행 파일 경로에서 `.exe`를 빼고 환경 변수를 해당 셸 문법으로 설정합니다.

### 첫 지면 만들기

1. **편집실**에서 프로젝트를 만들고 기존 신문의 IDML 파일 또는 IDML이 포함된 InDesign 패키지 ZIP을 등록합니다. 참고 PDF는 지면 검토에 사용합니다.
2. **자료·템플릿**에서 사용할 면의 템플릿을 추출·등록하고 광고 자리를 확인합니다. **원고 보관함**에서 기사와 사진을 등록합니다.
3. **편집 규칙**에서 공통 규칙과 필요한 면별 예외를 입력합니다. **새 지면 만들기**에서 호수, 면, 사용할 원고·사진과 광고를 선택합니다.
4. **연결 설정 → 편집 모델**에서 OpenAI 또는 Anthropic API 키를 등록한 뒤 자동 편집을 시작합니다. 키 없이 사용하려면 **편집 자료 받기**에서 계획 스키마를 내려받아 배치 계획 JSON을 제출합니다.
5. 지면 초안을 PDF로 확인하고 검수 기록을 저장한 뒤 결과를 채택합니다. 최종 지면 ZIP이나 웹 게시용 기사·사진을 내려받습니다.

옥천신문 NAS를 사용하려면 HTTPS 배포 서버에서 작업자 접근 설정을 적용합니다. 작업자는 편집실에 로그인한 뒤 **원고 보관함 → 직접 입력 → 옥천신문 NAS에서 사진 가져오기**에서 사용 권한이 있는 NAS 계정으로 연결합니다. 서버 설정과 외부 폰트 연결 방법은 [배포 안내](https://github.com/Jaiwooyu/designcraft/blob/main/deploy/README.md)를 참고하세요.

## 연관 자료

- [풀싹 프로젝트 소스](https://github.com/Jaiwooyu/designcraft)
- [웹 편집실 개발 안내](https://github.com/Jaiwooyu/designcraft/blob/main/WEB.md) · [백엔드 API 안내](https://github.com/Jaiwooyu/designcraft/blob/main/backend/README.md)
- [DesignCraft 오픈소스 프로젝트](https://github.com/storytold/designcraft)
- [옥천신문 공식 사이트](https://www.okinews.com/)
- [테크포임팩트 캠퍼스 소개](https://www.kakaocorp.com/page/detail/10747)
- 최종 발표 자료 — 준비 중

## 팀 소개

테크포임팩트 **풀싹** 팀은 옥천신문 편집국과 함께 지역신문 조판 업무를 지원하는 도구를 개발했습니다.

| 팀원 | 역할 | 이메일 |
| --- | --- | --- |
| 이찬영 | 프로젝트 총괄·기획 | lcy020417@kaist.ac.kr |
| 권남윤 | UI·UX디자인·백엔드 | 준비 중 |
| 김민석 | 기획·백엔드 | 준비 중 |
| 김태정 | 기획·UI·UX 디자인 | 준비 중 |
| 유재우 | 프론트엔드·백엔드 | 준비 중 |
| 정세준 | 프론트엔드·백엔드 | 준비 중 |

**카카오 멘토**
- **김경태(simon)** · kakao
- **손지훈(david)** · kakao mobility
- **서민주(summer)** · kakao
- **소병욱(tan)** · kakao healthcare

**펠로우**
- **황민호 옥천신문 대표** · 현장 문제 정의와 지면 초안 피드백.



## 지면 분석·편집 CLI 개발자 가이드

웹 편집실은 `frontend/`의 React·TypeScript 화면과 `backend/`의 FastAPI로 구성됩니다. 아래 명령은 지면 분석·템플릿 생성·렌더링·MCP 편집을 저장소 루트에서 직접 실행할 때 사용합니다.

| 구성 요소 | 역할 |
| --- | --- |
| `idml-render` | IDML의 원본 서식과 배치를 분석하고 PNG·PDF로 렌더링합니다. |
| `scripts/build_editorial_library.py` | 호수별 원본을 분석하고 면별 가이드와 템플릿을 생성합니다. |
| `scripts/build_page_guides.py` | 기존 분석 JSON에서 지정한 실제 면의 가이드와 템플릿을 다시 생성합니다. |
| `scripts/editorial_policy.py` | 편집자가 작성한 전역 규칙과 면별 예외를 적용하고 편집 후 서식을 검사합니다. |
| `designcraft-cli` | IDML 편집·템플릿 추출·IDML/PDF/PNG 출력을 수행하며 MCP 서버로 실행할 수 있습니다. |

원본 분석은 호수·문서·내부 페이지별로 보존합니다. 예를 들어 23면을 편집할 때는 여러 호에서 확인한 23면의 가이드와 템플릿을 사용합니다. 분석 결과에는 사진 크기 사례와 구분선에서 프레임·조판된 글자 경계까지의 간격도 남습니다.

CLI와 공용 라이브러리는 루트 Cargo 워크스페이스를 공유합니다. IDML 분석과 렌더링은 Adobe InDesign 앱이나 GPU 없이 실행할 수 있습니다.

웹 편집실에 연결한 모델은 배치 계획을 생성합니다. CLI·MCP를 직접 사용하는 경우에는 작업자가 편집 에이전트에 면별 가이드와 사용자 규칙을 전달하고, CLI·MCP로 문서 조회·편집·출력을 수행합니다. 최종 지면은 출력 PDF로 확인합니다.

### CLI 빌드

다음 예시는 저장소 루트에서 실행하는 Windows CMD 명령입니다. Rust 1.95 이상과 Python 3.11 이상이 필요합니다. 아래 분석 스크립트는 Python 표준 라이브러리로 실행할 수 있습니다.

```cmd
cargo build --release -p idml-render -p designcraft-cli
```

실행 파일은 `target/release/idml-render.exe`와 `target/release/designcraft-cli.exe`에 생성됩니다. 개발 빌드는 `--release`를 생략합니다. 가이드 생성기는 기본적으로 debug·release 실행 파일 중 가장 최근에 빌드한 편집 CLI를 선택합니다.

### 기존 분석으로 면별 규칙과 템플릿 만들기

이미 있는 분석을 다시 활용하려면 이 명령부터 실행합니다.

```cmd
python -X utf8 scripts\build_page_guides.py --library ".\outputs\editorial-library" --output ".\outputs\page-guides"
```

- 입력: 이전 `library.json`과 원본별 `analyses/*.json`.
- 처리: 실제 면 번호 대응 → 같은 면의 여러 호 비교 → 공통 속성·모든 변형 보존 → 빈 IDML 템플릿 생성·다시 열기·렌더링.
- 결과 찾기: `./outputs/page-guides/README.md`, 기계용 색인은 `./outputs/page-guides/latest.json`.
- 관찰·규칙 계산에는 기존 분석 JSON을 사용할 수 있습니다. **IDML 템플릿 생성에는 원본 IDML과 편집 CLI가 필요합니다.**
- 기존 분석 JSON과 과거 통합 Markdown은 변경하지 않습니다.

신문 전체에 적용할 규칙은 별도의 [전역 규칙 계층](https://github.com/Jaiwooyu/designcraft/blob/main/docs/editorial-policy.md)에서 관리합니다.
사용자는 `corpus/editorial-rules.txt`에 “이미지의 비율을 유지한다”처럼 한 줄에 규칙 하나씩 적습니다.
Python CLI가 이 파일을 기본으로 읽고 편집 지침으로 전달합니다. 자연어 규칙은 에이전트가 실제 편집·시각 검토로 확인합니다.
전역 규칙은 사용자가 직접 추가하며 분석에서 후보·초안을 만들지 않습니다.
사용자가 승인한 전역 규칙에 면별 승인 예외를 속성별로 합성합니다. 입력 정책이 없으면 빈 상태를 유지합니다.
기존 전체 분석에도 `python -X utf8 scripts/editorial_policy.py build --library outputs/editorial-library --output outputs/editorial-policy`로
재분석 없이 추가할 수 있습니다. 새 빌더 실행에는 기본으로 포함되며 승인 정책은 `--editorial-policy`로 전달합니다.

캐시·중간 내보내기·검사 로그·실패한 실행은 저장소 루트 `tmp/`에 보관합니다.
완료된 분석 묶음만 출력 폴더로 옮기고, 최신 결과와 파일 내용이 같은 중복 실행은 `tmp/`에 남겨 둡니다.
시험 실행에는 `--output ".\tmp\작업명"`을 지정합니다. 광고 템플릿 작업본의 기본 위치는
`tmp/ad-templates/면번호/`이며 최종 기사 편집 결과는 `test/output/`에 둡니다.

23면만 생성하려면:

```cmd
python -X utf8 scripts\build_page_guides.py --library ".\outputs\editorial-library" --output ".\tmp\page-guides-23" --page 23
```

원본 IDML 없이 관찰·규칙·템플릿 설명만 만들려면:

```cmd
python -X utf8 scripts\build_page_guides.py --library ".\outputs\editorial-library" --output ".\tmp\page-rules-only" --no-idml-templates
```

편집 CLI를 직접 지정할 수도 있습니다.

```cmd
python -X utf8 scripts\build_page_guides.py --library ".\outputs\editorial-library" --output ".\outputs\page-guides" --template-cli ".\target\release\designcraft-cli.exe"
```

### 새 원본에서 전체 파이프라인 실행

한 실행에는 한 신문만 넣습니다. 첫 폴더는 호수, 파일·포장 폴더에는 실제 면 번호를 적습니다.

```text
corpus/newspapers/옥천신문/
  1230호/
    1면.idml
    22면,23면 폴더/
      22면,23면.idml
      Links/
      Document Fonts/
  1231호/
    1면.idml
    22면,23면 폴더/...
```

```cmd
python -X utf8 scripts\build_editorial_library.py --input ".\corpus\newspapers\옥천신문" --output ".\outputs\editorial-library" --newspaper "옥천신문"
```

매번 새 `run-...` 폴더를 만들고, 완료된 실행만 `latest.json`에 기록합니다.
새 실행의 `README.md`에서 면 번호를 선택하면 됩니다. 원본별 실패와 템플릿 생성 실패는 따로 기록합니다.
일부 작업이 실패하면 성공한 분석은 보존하고 종료 코드는 0이 아닙니다.

이미 분석한 JSON이 호수별 폴더에 있다면:

```cmd
python -X utf8 scripts\build_editorial_library.py --input ".\corpus\analysis-json" --output ".\outputs\editorial-library-from-json" --newspaper "옥천신문" --input-format json
```

JSON 입력만 있는 경우 IDML 템플릿은 `source_unavailable`로 표시하며 만들어진 척하지 않습니다.
가이드·규칙·원본별 관찰 파일은 사용할 수 있습니다.

대체 서체·렌더러·제한 시간을 지정하는 예:

```cmd
python -X utf8 scripts\build_editorial_library.py --input ".\corpus\newspapers\옥천신문" --output ".\outputs\editorial-library" --newspaper "옥천신문" --fallback-font "Malgun Gothic" --renderer ".\target\release\idml-render.exe" --template-cli ".\target\release\designcraft-cli.exe" --timeout 120
```

### 출력과 편집 에이전트 입력

기존 분석을 재사용하는 명령의 결과 구조입니다. 전체 파이프라인에서는 같은 묶음이 `run-.../page-guides/` 아래에 생깁니다.

```text
outputs/page-guides/
  README.md                       최신 면별 문서 링크
  latest.json                     완료된 실행과 면 번호별 경로
  run-.../
    index.json                    면 번호·원본·관찰·생성 상태 색인
    identity_review.json          번호 추정·충돌·보조 페이지 후보와 수정 형식
    global-rules.json             사용자 정책 스냅샷 (분석 기반 자동 추출 없음)
    global-guide.md               사용자 승인 규칙·적용 순서
    analyses/doc-....json          원본 분석 JSON 보관본
    structures/doc-....json        원본별 관계·연결·품질 관찰
    observations/doc-.../page-0003.json
    pages/0023/
      guide.md                    편집 에이전트가 먼저 읽을 23면 가이드
      rules.json                  공통 속성·모든 변형·빈도·각 근거
      effective-rules.json        승인된 전역 규칙과 해당 면 예외의 합성 결과
      examples.json               여러 호의 23면 사례 색인
      template.json               공통/변형 설명·기준 사례·실제 템플릿 ID 대응
      template.idml               새 원고용 빈 단일 지면 (생성 성공 시)
      template.png                다시 열고 렌더링한 미리보기
```

에이전트에는 **전역 규칙과 해당 면의 `effective-rules.json`, `guide.md`, `template.idml`, 새 기사·사진·캡션과 작업 지시**를 지정합니다.
`rules.json`, `template.json`, 해당 사례 분석은 필요한 부분만 추가로 읽게 합니다.
MCP는 이 가이드를 자동으로 읽지 않습니다. Codex가 자료를 읽고 판단하며 MCP는 조회·편집·출력을 수행합니다.

예시 지시:

> 23면 guide.md와 template.json을 읽고 template.idml을 열어 새 기사와 사진으로 편집해줘.
> 현재 문서의 프레임 ID를 다시 확인하고, 변형 후보를 무조건 공통 규칙으로 적용하지 마.
> 결과를 새 IDML·PDF·PNG로 저장하고 넘침·겹침을 확인해줘.

### 공통 규칙과 IDML 템플릿의 의미

- 파일 경로의 면 번호와 IDML 내부 페이지 순서를 구분합니다. `22면,23면.idml`의 세 번째 내부 페이지가 실제 23면일 수 있습니다.
- 페이지 수가 다르면 빈 요소/날짜 정보만 있는 보조 페이지 후보를 별도로 보존하고 나머지 페이지와 파일명 번호의 순서를 대응합니다. 추정 근거는 숨기지 않습니다.
- 상·하단 숫자 프레임이 번호와 일치하면 보강 근거로 기록합니다. 충돌·모호한 사례는 자동 집계에서 제외합니다.
- 같은 면 번호 안에서만 지면 크기·여백·단 설정, 스타일별 서체·크기·행간·자간, 반복 프레임 위치·잠금·감싸기 등을 비교합니다.
- 광고 후보/검토 결과와 지면 대비 점유율을 기록하며, 광고 위치·점유율이 다른 배치는 별도 조건으로 비교합니다.
  `--ad-map`으로 광고 프레임 전체 목록이나 광고 없음을 지정할 수 있습니다. 자세한 형식은 [광고 관찰](https://github.com/Jaiwooyu/designcraft/blob/main/docs/editorial-library.md#광고-유무점유율과-배치-조건)을 참조하세요.
- 공통 속성은 필드별로 보존하고 변형도 전부 유지합니다. 호마다 다른 값을 평균 낸 배치를 만들지 않습니다.
- 동일 원본 내용과 내부 페이지의 복사본은 빈도에서 한 번만 셉니다. 같은 호의 여러 문서만으로 호수 간 공통성을 주장하지 않습니다.
- `common`은 독립 사례 전체, `recurring`은 80% 이상에서 관찰된 후보입니다. 최소 두 호가 필요하며 승인된 필수 규정이나 검증된 신뢰도가 아닙니다.
- 여러 페이지에 걸치거나 일부 프레임의 위치가 관찰되지 않은 story의 서식은 보존하되 해당 면 전용 규칙으로 집계하지 않습니다.
- 템플릿은 기준 사례의 원본 구조를 복사해 만듭니다. 각 호의 다른 배치 전체를 하나의 공통 배치라고 주장하지 않습니다.
- 본문·제목·캡션 등 새 원고 영역은 비우고 사진은 빈 프레임으로 바꿉니다. 공통 고정 문구 후보와 원본 부모 페이지 요소는 보존합니다.
- 빈 story는 첫 문단/문자 서식과 원본 스타일 정의를 유지합니다. 과거 기사의 강조 구간 전체가 빈 틀에 보존되는 것은 아닙니다.
- IDML을 다시 열어 프레임 위치를 확인하고 미리보기를 만듭니다. 분리·왕복 과정에서 프레임이 없어지거나 위치가 바뀌면 `blocked`로 남깁니다.
- 원본의 미지원 IDML 기능을 완전히 보존하거나 실제 InDesign과 동일하게 조판한다고 보증하지 않습니다.

번호 대응을 직접 수정할 때는 `identity_review.json`의 형식대로 원본 ID·SHA-256·내부 페이지·실제 면 번호를 지정합니다.

```cmd
python -X utf8 scripts\build_page_guides.py --library ".\outputs\editorial-library" --output ".\outputs\page-guides-reviewed" --page-map ".\corpus\page-map.json"
```

### 단일 IDML·폴더 분석과 PNG·PDF

```cmd
cargo run --release -p idml-render -- --in ".\corpus\input.idml" --analysis ".\outputs\single\analysis.json"
.\target\release\idml-render.exe --in ".\corpus\input.idml" --analysis ".\outputs\single\analysis.json"
cargo run --release -p idml-render -- --in-dir ".\corpus\idml" --analysis-dir ".\outputs\analyses"
cargo run --release -p idml-render -- --in ".\corpus\input.idml" --png-dir ".\outputs\preview" --scale 2
cargo run --release -p idml-render -- --in ".\corpus\input.idml" --pdf ".\outputs\single\layout.pdf"
cargo run --release -p idml-render -- --in ".\corpus\input.idml" --analysis ".\outputs\single\analysis.json" --png-dir ".\outputs\single\pages" --pdf ".\outputs\single\layout.pdf"
```

네이티브 폴더 분석은 바로 아래 IDML만 처리합니다. 호수별 하위 폴더 탐색에는 라이브러리 스크립트를 사용합니다.
입력 IDML과 연결 파일은 각각 최대 256MiB입니다. 사진은 IDML 옆이나 `Links`의 하위 폴더에서 찾고,
문서 폰트는 옆 `Document Fonts`에서 읽습니다. 심볼릭 링크를 해석한 뒤 패키지 밖의 파일은 읽지 않습니다.

설치 없이 여러 문서에서 공유할 폰트는 `test/fonts/` 같은 외부 폴더에 넣고 `--font-dir`로 지정합니다.
`.otf`, `.ttf`, `.ttc`, `.otc` 파일을 폴더 바로 아래에 놓습니다. 하위 폴더는 탐색하지 않습니다.
`test/`는 Git에서 제외되며 폰트 파일은 저장소에 추가하지 않습니다.

```cmd
.\target\debug\designcraft-cli.exe run --font-dir ".\test\fonts" --in ".\test\template.idml" --cmd font.list
.\target\debug\designcraft-cli.exe script edit.dcs --font-dir ".\test\fonts" --in ".\test\template.idml" --export edited.idml
.\target\debug\idml-render.exe --font-dir ".\test\fonts" --in edited.idml --analysis analysis.json --pdf edited.pdf
```

`build_editorial_library.py`와 `build_page_guides.py`도 같은 `--font-dir` 옵션을 지원합니다.
지정한 폴더는 문서를 열기 전에 읽으며 문서 옆 `Document Fonts`가 같은 서체/굵기보다 우선합니다.
없는 폴더·손상된 폰트·폴더 밖을 가리키는 폰트 링크는 오류로 보고합니다. 로컬 `run`/`script`에서 지원하며 `script --connect`에는 사용할 수 없습니다.

편집 프롬프트에는 다음 지시를 포함합니다:

> 모든 CLI 편집·분석·렌더링 명령에 `--font-dir "test/fonts"`를 지정한다. 시작 전에 원본의 `font.list`로
> `missing=false`, `styleMissing=false`를 확인한다. 누락 시 서체나 크기·행간을 임의로 바꾸지 말고 필요한
> 서체/굵기를 보고한다. 지면 가이드의 원본 서식을 유지하고 최종 결과에서도 대조한다.

원본 폰트가 없을 때 자동 한글 대체 순서는 Apple SD Gothic Neo, Malgun Gothic,
Noto Sans CJK KR, Noto Sans KR, Source Han Sans K입니다. 설치된 서체를 직접 지정할 수 있습니다.

```cmd
cargo run --release -p idml-render -- --in ".\corpus\input.idml" --png-dir ".\outputs\preview" --fallback-font "Malgun Gothic"
```

대체 폰트는 줄바꿈과 넘침을 바꿉니다. 원본 서식과 대체 후 측정치를 구분하며 기준 PDF의 결과로 단정하지 않습니다.
새 폰트 파일은 저장소에 추가하지 않습니다. 선택적 빌드 폰트는 `storytold/craft-fonts`의 외부 입력입니다.

### CLI·MCP로 편집

```cmd
cargo run -p designcraft-cli -- --help
cargo run -p designcraft-cli -- commands
cargo run -p designcraft-cli -- describe story.setText
cargo run -p designcraft-cli -- describe file.exportTemplate
```

UTF-8 스크립트 `./outputs/edit.dcs`의 예:

```text
document.inspect
story.setText {"story":"$0.stories.0.id","text":"교체할 기사 본문"}
```

실제 작업에서는 inspect 결과로 대상 story를 먼저 확인합니다.

```cmd
cargo run -p designcraft-cli -- script ".\outputs\edit.dcs" --in ".\corpus\input.idml" --export ".\outputs\edited.idml" --export ".\outputs\edited.pdf" --export ".\outputs\edited.png"
cargo run -p designcraft-cli -- mcp --automation-read-root ".\corpus" --automation-read-root ".\outputs" --automation-write-root ".\outputs"
```

`--save`는 DesignCraft 고유 형식 저장용이고 IDML은 `--export`를 사용합니다.
`render_page`는 0부터 세는 내부 페이지 번호, `file.exportPdf`의 pages는 1부터 세는 내부 위치를 받습니다.
둘 다 신문의 실제 면 번호와 구분합니다. 분석 프레임 좌표는 페이지 로컬이고 편집 명령은 spread 좌표입니다.
옛 보고서에 페이지 원점 정보가 없으면 `document.inspect`로 현재 페이지 원점을 확인해야 합니다.

### 이전 통합 Markdown 방식

기존 `editing_context.md`는 과거 결과로 보존합니다. 새 기본 전달물은 면별 가이드·IDML 템플릿입니다.
이전 전체 집계와 통합 문서도 필요할 때만 `--legacy-context`를 명시합니다.

```cmd
python -X utf8 scripts\build_editorial_library.py --input ".\corpus\newspapers\옥천신문" --output ".\outputs\editorial-library-legacy" --newspaper "옥천신문" --legacy-context --top-k 3
python -X utf8 scripts\build_editing_context.py --library ".\outputs\editorial-library-legacy"
python -X utf8 scripts\build_editing_context.py --library ".\outputs\editorial-library-legacy" --page-id "PAGE_ID" --output ".\outputs\editing_context_target.md"
python -X utf8 scripts\build_editing_context.py --library ".\outputs\editorial-library-legacy" --output ".\outputs\editing_context_large.md" --max-kib 1024
```

`PAGE_ID`는 이전 library.json의 실제 식별자로 바꿉니다. 새 “23면” 선택에는 `build_page_guides.py --page 23`을 사용합니다.

### 제한·검사·문서

입력은 최대 1,000파일, 전체 1,000페이지·50,000요소·50,000서식 레코드입니다.
원본 JSON은 최대 32MiB, 개별 면 가이드는 128KiB입니다. 초과 시 조용히 자르지 않고 실패합니다.
프레임 대응 비교는 면 번호 그룹당 200,000회로 제한하고 잘린 경우 명시합니다.
기사·사진·캡션 관계와 크롭 의도는 여전히 후보입니다. 상세한 동작·제한은 [면별 라이브러리](https://github.com/Jaiwooyu/designcraft/blob/main/docs/editorial-library.md)를 참고하세요.
`corpus/`, `outputs/`, `test/`, `tmp/`는 Git에서 제외합니다. 원본 신문·사진·문서 폰트를 커밋하지 않습니다.

```cmd
python -X utf8 -X pycache_prefix=tmp/pycache -m unittest discover -s scripts/tests -v
cargo test -p idml-render
cargo xtask ci
rustup target add wasm32-unknown-unknown
python -X utf8 scripts\build_page_guides.py --help
python -X utf8 scripts\build_editorial_library.py --help
.\target\release\idml-render.exe --help
```

WASM 타깃이 없으면 먼저 설치합니다. `cargo xtask ci`는 포맷·PDF 의존성·Clippy·전체 Rust 테스트·에셋 출처·계층·WASM을 검사합니다.
Python 테스트는 별도로 실행합니다. 편집 품질은 출력 PDF와 편집국의 검수 기준으로 확인합니다.

- [분석 JSON 스키마](https://github.com/Jaiwooyu/designcraft/blob/main/docs/editorial-analysis.md)
- [면별 가이드와 템플릿](https://github.com/Jaiwooyu/designcraft/blob/main/docs/editorial-library.md)
- [웹 편집 화면과 API](https://github.com/Jaiwooyu/designcraft/blob/main/WEB.md) · [Docker + Caddy 실행](https://github.com/Jaiwooyu/designcraft/blob/main/deploy/README.md)
- [알려진 한계](https://github.com/Jaiwooyu/designcraft/blob/main/docs/gaps.md) · [진행 상황](https://github.com/Jaiwooyu/designcraft/blob/main/ROADMAP.md)
- [에셋 출처](https://github.com/Jaiwooyu/designcraft/blob/main/ASSETS.md) · [법적 고지](https://github.com/Jaiwooyu/designcraft/blob/main/NOTICE) · [MIT](https://github.com/Jaiwooyu/designcraft/blob/main/LICENSE-MIT) / [Apache-2.0](https://github.com/Jaiwooyu/designcraft/blob/main/LICENSE-APACHE)

폰트·이미지·프로필·브랜드 자료의 별도 조건과 원본 자료의 권리를 존중하고 법적 고지를 유지합니다.
