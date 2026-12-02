# Docker + Caddy 실행

저장소 루트에서 실행합니다. Docker Engine/Desktop의 Linux 컨테이너와 Docker Compose
2.24.4 이상이 필요합니다. 서버 배포나 DNS 변경은 자동 수행하지 않습니다.

```powershell
docker compose config --quiet
docker compose up -d --build --wait
```

`http://127.0.0.1:8080`을 엽니다.
다른 로컬 포트가 필요하면 `.env.example`을 `.env`로 복사하고 `HTTP_PORT`를 변경합니다.

첫 빌드는 의존성을 다운로드하고 네이티브 CLI와 렌더러를 컴파일하므로 시간이 필요합니다.
이미지에 원본 신문, 사진, 외부 폰트, 사용자 규칙을 넣지 않습니다. 기본 이미지는 기존에 귀속 정보가
등록된 Latin 폰트만 포함하므로 한글 문서는 별도 폰트를 연결해야 합니다. 자동 편집 모델은 별도
어댑터가 필요하며, 모델 연결 전에는 구조화된 편집 계획을 제출합니다.

## 구성과 보관 위치

- Caddy: 프론트 정적 파일, SPA 경로, 같은 origin의 API 프록시. `/api`, `/renders`,
  `/healthz`, `/docs`, `/redoc`, `/openapi.json` 경로를 보존합니다. API 오류를 HTML로 바꾸지 않습니다.
- 백엔드: 호스트에 포트를 공개하지 않는 단일 Uvicorn 프로세스. 비 root 사용자로 실행하며
  루트 파일시스템은 읽기 전용입니다.
- `work` 볼륨: `/app/tmp`의 SQLite, 업로드, 분석·편집 중간 결과와 작업 기록.
- `finals` 볼륨: `/app/test/output`의 채택한 최종 편집 결과.
- `caddy_data`, `caddy_config` 볼륨: 인증서와 Caddy 상태. 컨테이너 재생성 후에도 유지합니다.

```powershell
docker compose ps
docker compose logs --tail 100 backend caddy
docker compose stop
docker compose up -d --wait
```

`docker compose down`도 볼륨을 보존합니다. **`down -v`는 작업·최종 결과·인증서를 삭제하므로
보관할 데이터가 있으면 사용하지 않습니다.** 백업 시 작업을 멈추고 `work`와 `finals` 볼륨을 함께
복사합니다. Windows 호스트의 `test/output`과 컨테이너의 볼륨은 별개입니다. 결과는 화면에서
다운로드하거나 `docker compose cp backend:/app/test/output/web-editorial ./tmp/docker-export`로 꺼냅니다.

기본 런타임 한도는 백엔드 4 GiB/2 CPU/128 PID, Caddy 256 MiB이며 렌더러 제한은 별도로
적용됩니다. 큰 지면에서 메모리 부족 종료가 발생하면 실제 사용량을 확인하고 Compose 한도를 조정합니다.
같은 `work` 볼륨에 백엔드를 여러 개 띄우지 않습니다. 업로드·최종 결과의 보관 기한 및 볼륨 총량은
운영자가 관리해야 합니다. 사용자별 인증·권한 체계와 악성 문서용 독립 샌드박스는 없습니다.

업로드 기본 한도는 파일당 **2 GiB**, 패키지 압축 해제 총 **8 GiB**, 압축 해제 파일당
**2 GiB**이며 전송 제한 시간은 **900초**입니다. `.env.example`의
`IDML_API_MAX_UPLOAD_BYTES`, `IDML_API_MAX_UNPACKED_BYTES`,
`IDML_API_MAX_UNPACKED_FILE_BYTES`, `IDML_API_UPLOAD_TIMEOUT`으로 조정하고
`docker compose up -d --build --wait`로 적용합니다. 크기는 양의 정수 바이트 단위이고
시간은 최대 3600초입니다. Caddy는 백엔드의 크기 제한을 따릅니다. multipart 임시 파일은
작은 `/tmp` tmpfs 대신 `work` 볼륨의 `/app/tmp`에 저장합니다. 요청 임시 파일·업로드 원본·
압축 해제 사본이 함께 존재할 수 있으므로 볼륨 여유 공간을 확보해야 합니다.

### 대용량 업로드의 502 확인

이 저장소의 Caddy는 백엔드 응답 헤더를 기본 1200초까지 기다립니다.
`IDML_PROXY_RESPONSE_TIMEOUT`으로 조정할 수 있으며, 변경 후 Caddy 컨테이너를
다시 만들어 적용합니다. 이 제한은 업로드 전송 제한과 별도입니다.

운영 환경에서 별도 OAuth2 Proxy가 모든 요청을 프록시한다면 그 설정도 확인해야 합니다.
이 저장소의 Compose에는 OAuth2 Proxy가 없으므로 여기의 Caddy 설정만 바꿔서는
외부 프록시 설정이 변경되지 않습니다. 예를 들어 운영 중인 OAuth2 Proxy의 설정 방식에
맞춰 `--upstream-timeout=1200s` 또는 `OAUTH2_PROXY_UPSTREAM_TIMEOUT=1200s`를 지정하고
해당 프록시를 재시작합니다. 적용 전 실행 중인 버전과 기존 설정을 확인하세요. 다른
로드밸런서가 있다면 그 제한도 함께 확인합니다. 502의 원인은 시간 초과 외에도 백엔드
종료·메모리 부족·디스크 부족일 수 있으므로, 발생 시각의 프록시와 백엔드 로그 및
컨테이너 종료 상태를 확인해야 합니다. [OAuth2 Proxy 설정](https://oauth2-proxy.github.io/oauth2-proxy/configuration/overview/)

## 외부 폰트와 사용자 전역 규칙

기존 폰트 폴더와 **사용자가 직접 작성한** 규칙 파일을 읽기 전용으로 연결하려면 `.env`에
`FONT_DIR`, `EDITORIAL_RULES_FILE`의 절대 경로를 지정합니다. Windows는 `D:/external/fonts`처럼 씁니다.
두 경로 모두 실제 존재해야 하며 Linux에서는 컨테이너 UID 10001이 읽을 수 있어야 합니다.

```powershell
docker compose -f compose.yaml -f deploy/compose.inputs.yaml config --quiet
docker compose -f compose.yaml -f deploy/compose.inputs.yaml up -d --build --wait
```

이 override는 두 입력을 함께 연결합니다. 하나만 필요하면 필요한 mount와 환경 변수만 포함하는
별도 override를 사용합니다. 원본 `corpus/` 전체를 연결하지 않습니다. 기본 구성에서는 전역 규칙이
비어 있으며 분석으로 규칙을 생성하지 않습니다. 규칙은 기사 작업 생성 시 스냅샷으로 남습니다.

## 도메인과 HTTPS 연결

`.env`의 `CADDY_DOMAIN`을 실제 도메인으로 바꾸고 DNS를 서버에 연결합니다. 서버의 TCP 80/443,
HTTP/3을 사용할 경우 UDP 443이 열려 있어야 합니다. 다음 명령은 실제 외부 포트를 공개하므로 서버에서
배포할 때 사용합니다. `!override`는 기본 로컬 8080 매핑을 제거합니다.

```powershell
docker compose -f compose.yaml -f deploy/compose.https.yaml config --quiet
docker compose -f compose.yaml -f deploy/compose.https.yaml up -d --build --wait
```

외부 입력도 연결하려면 `-f deploy/compose.inputs.yaml`을 추가합니다. 이후 관리 명령에도 같은
`-f` 조합을 사용합니다. 도메인이 주어지면 Caddy가 인증서 발급·갱신과 HTTP→HTTPS 리다이렉트를
처리합니다. 인증서 발급에는 DNS, 외부 연결 및 CA 조건이 필요합니다.
[Caddy Automatic HTTPS](https://caddyserver.com/docs/automatic-https)를 참고합니다.

## 작업자 로그인과 옥천신문 NAS

옥천신문 NAS는 별도 DesignCraft 계정 설정 없이 **원고 보관함 → 직접 입력 → 옥천신문 NAS에서
사진 가져오기**에서 사용할 수 있습니다. NAS 인증에 성공하면 계정의 비공개 프로젝트가 열립니다.
사진과 그 사진을 사용하는 원고·편집 결과는 해당 프로젝트에 보관되며, 같은 NAS 계정으로 다시
연결해야 접근할 수 있습니다. NAS 연결은 최대 15분간 유효하며 비밀번호는 저장되지 않습니다.

### 사이트 전체에 작업자 로그인 적용

HTTPS 배포에서 서버에만 있는 `.env`에 `DESIGNCRAFT_ACCESS_USER`와
`DESIGNCRAFT_ACCESS_PASSWORD`를 지정하고 백엔드와 프런트 컨테이너를 재생성합니다.
작업자 비밀번호는 16자 이상의 ASCII 문자열을 사용하며, 배포 입력 파일은 작업 계정만
읽을 수 있게 관리합니다. NAS 계정이나 비밀번호를 이 파일에 넣을 필요는 없습니다.

작업 볼륨에서 작업자 로그인을 켜면 접근 보호가 필요한 볼륨으로 표시됩니다. 이후 접근 자격
증명을 지운 상태에서는 해당 볼륨으로 백엔드를 시작할 수 없습니다. 증명을 변경하려면
새 값을 지정해 컨테이너를 재생성합니다.

## 업데이트

소스 업데이트 후 `docker compose up -d --build --wait`로 재빌드합니다. 먼저 볼륨을 백업하고,
실행 중인 편집 작업이 끝난 뒤 교체합니다. 이미지 레지스트리 게시나 서버 배포는 수행하지 않습니다.

## 확인한 동작

2026-11-24에 Linux Docker 이미지 두 개의 빌드, Caddy HTTP/도메인 HTTPS 설정 문법,
HTTPS 포트 override와 로컬 전용 기본값을 검증했습니다. 합성 문서로 실제 CLI 편집·수정,
PDF·PNG 생성, 분석·템플릿 추출, 실패 이력·이전 시도 채택과 최종 ZIP 다운로드를 Caddy 경유로
확인했습니다. 인증·정적 파일 캐시·API 404, 컨테이너 재생성 후 프로젝트와 최종 ZIP 보존,
외부 입력의 읽기 전용 mount도 확인했습니다. 공개 도메인의 인증서 발급은 수행하지 않았습니다.
