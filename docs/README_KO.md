<div align="center">
  <img src="../assets/logo.svg" width="72" height="72" alt="Agy Powertools Logo" />
  <h1>Agy Powertools</h1>
  <p><strong>Antigravity 2.0용 로컬 확장 플러그인</strong></p>
  <p>13개 UI 언어, 컨텍스트 및 사용량 통계, 다중 계정 전환, 할당량 추정, 비-TUN 프록시, 멀티 기기 동기화, SSH 및 WSL2 지원, 서드파티 모델 서브에이전트</p>
  <!-- plugin-badges:start -->
  <p>
    <a href="https://github.com/WhiteBr1ck/agy-powertools/releases"><img src="https://img.shields.io/github/v/release/WhiteBr1ck/agy-powertools?label=Release&color=2563eb" height="20" alt="Release" /></a>
    <a href="https://github.com/WhiteBr1ck/agy-powertools/actions/workflows/ci.yml"><img src="https://img.shields.io/github/actions/workflow/status/WhiteBr1ck/agy-powertools/ci.yml?label=CI" height="20" alt="CI" /></a>
    <a href="../LICENSE"><img src="https://img.shields.io/github/license/WhiteBr1ck/agy-powertools?label=License&color=16a34a" height="20" alt="MIT License" /></a>
    <img src="https://img.shields.io/badge/Antigravity-2.33--2.38%2B-0f172a" height="20" alt="Antigravity 2.33-2.38+" />
    <img src="https://img.shields.io/badge/Node.js-%3E%3D22.13-339933" height="20" alt="Node.js >= 22.13" />
    <img src="https://img.shields.io/badge/Platform-Windows%20%7C%20macOS%20%7C%20Linux%20%7C%20WSL2-475569" height="20" alt="Platform" />
  </p>
  <!-- plugin-badges:end -->
  <p><a href="../README.md">简体中文</a> | <a href="README_ZH_TW.md">繁體中文</a> | <a href="../README_EN.md">English</a> | <a href="README_FR.md">Français</a> | <a href="README_JA.md">日本語</a> | <strong>한국어</strong> | <a href="README_DE.md">Deutsch</a> | <a href="README_ES.md">Español</a> | <a href="README_RU.md">Русский</a> | <a href="README_VI.md">Tiếng Việt</a> | <a href="README_PT_BR.md">Português (BR)</a> | <a href="README_TR.md">Türkçe</a> | <a href="README_TH.md">ไทย</a></p>
  <p>
    <a href="#스크린샷">스크린샷</a> |
    <a href="#주요-기능">주요 기능</a> |
    <a href="#안정-버전과-베타-버전">안정 버전과 베타 버전</a> |
    <a href="#설치">설치</a> |
    <a href="#설정">설정</a> |
    <a href="#변경-이력">변경 이력</a>
  </p>
</div>

<p align="center">
  <img src="./images/hero-workspace.png" alt="Agy Powertools 작업 공간" width="100%" />
</p>

> 로컬 디버깅 인터페이스를 통해 Antigravity 2.0에 연결하고, 로컬 세션 데이터베이스와 로그를 읽기 전용 모드로 읽어옵니다. 클라이언트 설치 파일을 수정하거나 외부 웹페이지를 열지 않습니다.

---

## 스크린샷

<table>
  <tr>
    <th width="50%">입력창 표시기, 이중 링 할당량 &amp; Git 바</th>
    <th width="50%">개요 진행률, 할당량 &amp; 서브에이전트</th>
  </tr>
  <tr>
    <td>
      <img src="./images/card-composer.png" alt="입력창 컨텍스트, 속도, 할당량 팝오버 및 Git 바" width="100%" />
      <p>입력창 옆에서 컨텍스트 세부 내역, 최근 속도 및 캐시 적중률 이중 곡선, 5시간 및 주간 할당량(Beta에서는 7일 페이스 기준선 포함)을 확인할 수 있으며, 입력창 상단에 선택형 Git 브랜치 트레이(Beta)를 표시할 수 있습니다.</p>
    </td>
    <td>
      <img src="./images/card-overview-panel.png" alt="개요 작업 진행률, 할당량 및 서브에이전트" width="100%" />
      <p>오른쪽 개요 패널에 실시간 단계 진행률 막대, 작업 체크리스트, 도구 호출 횟수, 활성 계정 할당량, 연결된 서브에이전트를 표시하며 좁은 창 고정 기능을 지원합니다.</p>
    </td>
  </tr>
  <tr>
    <th>사용량 개요 (라이트)</th>
    <th>사용량 개요 (다크)</th>
  </tr>
  <tr>
    <td>
      <img src="./images/card-dashboard-light.png" alt="라이트 테마 사용량 개요" width="100%" />
      <p>현재 주간 할당량 주기의 요청 수, 토큰, 캐시 적중률, 추정 비용, 활동 히트맵, 모델 상태를 요약하며 계정 및 출처별 필터링을 지원합니다.</p>
    </td>
    <td>
      <img src="./images/card-dashboard-dark.png" alt="다크 테마 사용량 개요" width="100%" />
      <p>클라이언트의 라이트 및 다크 테마를 자동으로 따르며, 모델별 토큰 비중, 비용 비중, 캐시 적중률, 첫 토큰 응답 시간(TTFT)을 비교합니다.</p>
    </td>
  </tr>
  <tr>
    <th>요청 기록 및 출처 필터</th>
    <th>다중 계정 전환, 카운트다운 및 소비 곡선 (기본 꺼짐)</th>
  </tr>
  <tr>
    <td>
      <img src="./images/card-requests.png" alt="요청 기록 및 출처 필터" width="100%" />
      <p>계정, 출처, 모델, 대화, 결과별로 개별 요청을 필터링하고, 단기 간격 캐시 하락, 컨텍스트 압축, 실제 응답 모델 라우팅(Beta)을 표시합니다.</p>
    </td>
    <td>
      <img src="./images/card-accounts.png" alt="다중 계정 전환 및 할당량 소비 곡선" width="100%" />
      <p>OS 키링을 통해 여러 Google 계정을 로컬에 저장하고 전환하며, 5시간 및 주간 할당량, 초기화 카운트다운, 로컬 소비 곡선(Beta)을 표시합니다.</p>
    </td>
  </tr>
  <tr>
    <th>분류별 설정, 13개 언어 및 사용자 지정 테마</th>
    <th>계정 옵션, 비-TUN 프록시 및 업데이트 제어</th>
  </tr>
  <tr>
    <td>
      <img src="./images/card-settings.png" alt="분류별 설정 및 사용자 지정 CSS 테마" width="100%" />
      <p>탭 통합 검색을 지원하는 6개 분류 탭에서 13개 UI 언어, 로컬 글꼴 및 굵기, 컴팩트 레이아웃, 사용자 말풍선 색상, 다중 테마 사용자 지정 CSS를 설정할 수 있습니다.</p>
    </td>
    <td>
      <img src="./images/card-proxy.png" alt="계정 토글 및 비-TUN 프록시 설정" width="100%" />
      <p>시스템 전체 TUN 없이 Antigravity를 HTTP 또는 SOCKS5 프록시로 라우팅하며, 로컬 프록시 자동 감지, 연결 테스트, Windows 직접 실행 바로가기를 제공합니다.</p>
    </td>
  </tr>
  <tr>
    <th>고급 AI 및 외부 서브에이전트 (Beta, 기본 꺼짐)</th>
    <th>멀티 기기 동기화, WebDAV 및 업데이트 채널</th>
  </tr>
  <tr>
    <td>
      <img src="./images/card-ai-assist.png" alt="고급 AI 기능 및 다중 열 모델 선택기" width="100%" />
      <p>사고 과정 번역, 자동 제목 번역, 입력창 의도 예측, 프롬프트 개선, 그리고 로컬 Codex, Claude Code CLI 또는 사용자 지정 모델 기반 MCP 서브에이전트를 포함합니다.</p>
    </td>
    <td>
      <img src="./images/card-channels.png" alt="시스템 동기화 및 업데이트 채널 전환" width="100%" />
      <p>공유 폴더나 SSH로 여러 기기의 사용량을 합산하고, WebDAV로 비민감 설정을 동기화(Beta)하며, 정보 섹션에서 안정 버전과 베타 버전 업데이트 채널을 전환할 수 있습니다.</p>
    </td>
  </tr>
</table>

---

## 주요 기능

- **13개 UI 언어**: 중국어 간체/번체, 영어, 프랑스어, 일본어, 한국어, 독일어, 스페인어, 러시아어, 베트남어, 브라질 포르투갈어, 튀르키예어, 태국어를 지원하며 대화 본문이나 코드 블록을 변경하지 않고 메뉴, 대화 상자, 설정, Swarm 패널을 현지화합니다. `custom-i18n.json` 핫 리로드를 지원합니다.
- **컨텍스트, 속도 및 할당량 표시기**: 입력창 옆에 컨텍스트 항목별 세부 내역, 캐시 재사용률, 압축 횟수를 표시하고, 처리량 및 캐시 적중률 이중 곡선, 첫 토큰 응답 시간(TTFT), 선택형 동심원 `5시간 + 주간` 할당량 링과 테두리 헤일로를 함께 제공합니다.
- **로컬 사용량 대시보드 및 멀티 기기 동기화**: 데스크톱과 `agy` CLI 사용량을 통합한 `Powertools` 사이드바 페이지(및 선택형 제목 표시줄 빠른 팝오버)를 추가합니다. 실시간 환율을 반영한 16개 표시 통화와 공유 폴더 또는 SSH를 통한 기기 간 사용량 합산을 지원합니다(대화 본문은 동기화되지 않습니다).
- **레이아웃, 전체 텍스트 검색 및 개요**: 컴팩트 여백, 사용자 메시지 말풍선 색상, 로컬 글꼴 제어, 사용자 지정 CSS를 제공합니다. 기본 검색을 메시지 본문, 코드 블록, 터미널 명령까지 확장하고, 개요 패널에 작업 진행률, 서브에이전트 상태, 할당량을 표시하며 백그라운드 대화가 완료되면 작업 표시줄 읽지 않음 수를 보여줍니다.
- **세션 작업 및 입력 도우미**: 모든 응답에서 새 대화로 분기, 보낸 메시지 제자리 편집, Markdown으로 대화 내보내기, **연결 프로그램 >**을 통한 외부 편집기 줄 번호 이동, 폴더 드래그로 프로젝트 생성, 20 MB 초과 로컬 파일의 네이티브 멘션 변환, 긴 붙여넣기 텍스트의 선택형 `.txt` 첨부 변환을 지원합니다.
- **다중 계정 전환 및 비-TUN 프록시 (기본 꺼짐)**: Windows 자격 증명 관리자, macOS 키체인 또는 Linux Secret Service로 여러 Google 계정을 격리 보관하며, 소진 시 자동 전환과 Gemini 전용 이중 창 보기를 지원합니다. 로컬 프록시 감지, 연결 확인, HTTP/1.1 강제를 포함한 HTTP 또는 SOCKS5 프록시로 Antigravity 통신을 라우팅합니다.
- **SSH 원격 및 WSL2 지원**: 서버에 아무것도 설치하지 않고 데스크톱 SSH 창에서 원격 세션과 사용량 텔레메트리를 읽어옵니다. Windows + WSL2 간 시스템 브리지, 자격 증명 격리 및 재시작을 처리합니다.
- **실험적 AI 기능 (기본 꺼짐)**: 사고 과정 번역(내장 무로그인 엔진 또는 사용자 지정 AI 모델), 새 대화 제목 자동 번역, 인라인 `Tab` 의도 예측, 4개 프로토콜 사용자 지정 공급자(OpenAI, OpenAI Responses, Anthropic, Gemini), 로컬 Codex 또는 사용자 지정 모델 기반 MCP 외부 서브에이전트를 제공합니다.

---

## 안정 버전과 베타 버전

Powertools는 동일한 로컬 설정과 사용량 데이터를 공유하는 **안정 버전 (Stable)**과 **베타 버전 (Beta)** 두 가지 릴리스 채널을 운영합니다.

| 항목 | 안정 버전 (Stable) | 베타 버전 (Beta) |
| --- | --- | --- |
| 버전 계열 | `v2.19.x` | `v2.20.0-beta.x` |
| 기본 채널 | 신규 설치 시 기본 적용 | 설정에서 선택적 전환 |
| 릴리스 주기 | 비교적 안정적이며 검증된 수정과 클라이언트 호환성 중심 | 더 자주 배포되며 새 기능을 다듬는 동안 우선 제공 |
| 권장 대상 | 예측 가능한 동작이 중요한 일상 작업 | 출시 예정 기능 테스트 및 피드백 공유 |

### 채널 전환 방법

1. **Powertools -> 설정**을 열고 아무 설정 탭(**시스템** 또는 **계정 및 프록시** 등)의 하단에 있는 **정보** 섹션으로 스크롤합니다.
2. **업데이트 채널**을 **베타 버전 (Beta)** 또는 **안정 버전 (Stable)**으로 변경한 뒤 **업데이트 확인**을 클릭해 설치합니다.
3. 베타 버전에서 안정 버전으로 돌아가도 **강제 다운그레이드되지 않습니다**. 더 높은 버전의 안정 버전이 출시될 때까지 현재 빌드를 유지합니다. 채널을 전환해도 설정, 저장된 계정 및 로컬 사용량 기록은 보존됩니다.

### 현재 v2.20 Beta 전용 기능

다음 기능은 현재 `v2.20.0-beta.x`에서 사용할 수 있으며 검증을 거쳐 안정 버전으로 순차 반영됩니다.

- **작업 공간 및 오프라인 미리보기**: 입력창 Git 상태 및 브랜치 전환 바(작업 공간 폴더 열기, 로컬 브랜치 검색 및 전환, Worktree 체크아웃 확인, 기본 꺼짐), `.xlsx`, `.csv`, `.tsv`, `.docx` 오프라인 Office 미리보기(기본 꺼짐), 내장 브라우저 로컬 HTML 미리보기(기본 꺼짐).
- **AI 도우미 및 외부 서브에이전트**: 외부 서브에이전트용 로컬 **Claude Code CLI** 백엔드, 통합 다중 열 공급자/모델/추론 강도 선택기, 입력창 프롬프트 개선(기본 `Alt+Shift+E`, 사용자 지정 단축키 녹화 및 원클릭 복원 지원, 기본 꺼짐), 별도 번역 대상 언어 및 사용자 지정 사이드바 제목 번역 프롬프트.
- **할당량 계획 및 추가 출처**: 로컬 7일 주간 할당량 페이스 기준선 및 일일 사용량 안내, 오프라인 할당량 스냅샷, 계정 메모 및 클릭해 여는 소비 곡선, 구성 가능한 추가 사용량 출처(`agy` CLI 합산 개별 전환, 로컬 T3 Code Antigravity ACP 세션 포함, 안전 사전 검사 모델 선택적 포함), 통계 및 요청 기록 전반의 실제 응답 모델 및 라우팅 변형 관찰.
- **테마, 동기화 및 UI 토글**: 다중 테마 사용자 지정 CSS 관리자(`pixel-mascots`를 포함한 4개 기본 프리셋, 테마별 `.css` 파일 및 프리셋 초기화), 비민감 설정/CSS 테마/사용자 지정 사전/계정 메모용 WebDAV 동기화, macOS 애니메이션 프레임률 상한(15~60 FPS), 사이드바 생성 날짜 접두사, 기본 대화 사고 블록 자동 펼치기, MCP 도구 카드 자동 접기, 로컬 감지 기능을 포함한 선별된 동반 확장 디렉터리.

---

## 쓸모는 없지만 멋진 기능

<p align="center">
  <img src="./images/card-border-beam.webp" alt="작업 중 입력창 테두리 빔 미리보기" width="100%" />
</p>

<p align="center">
  <img src="./images/card-sidebar-beam.webp" alt="사이드바 실행 중 테두리 빔 미리보기" width="100%" />
</p>

<p align="center">
  <img src="./images/card-progress-orb.webp" alt="3D 작업 진행 파티클 구체 미리보기" width="100%" />
</p>

- **작업 중 입력창 테두리 빔 (기본 꺼짐)**: 경량 WebGL 셰이더를 사용해 에이전트가 작업하는 동안 입력창 둘레에 애니메이션을 표시하고 유휴 상태가 되면 렌더링을 중지합니다. 6가지 색상 팔레트와 `0.25x - 2.0x` 속도 조절을 지원합니다.
- **사이드바 실행 중 테두리 빔 (기본 꺼짐)**: 사이드바에서 활성 상태인 대화를 **하단 스윕**, **내부 펄스** 또는 **외부 펄스** 스타일로 강조 표시하며, 승인 대기 중에는 호박색으로 전환됩니다.
- **3D 작업 진행 구체 (개별 전환 가능)**: 오른쪽 개요의 작업 진행 카드에 3D 파티클 구체를 렌더링해 5가지 실시간 상태(추론 중, 검색 중, 작업 중, 응답 작성 중, 연결 중)에 따라 형태가 변하며, 창이 포커스를 잃거나 숨겨지면 자동으로 일시 정지합니다. **설정 -> 통계 및 채팅**에서 개별적으로 꺼 체크리스트와 점 진행률 막대만 유지할 수 있습니다.

---

## 설치

> 요구 사항: Antigravity가 설치되어 최소 한 번 이상 실행된 상태여야 합니다. 로컬 Node.js `>= 22.13`을 사용하거나 Antigravity 내장 `agy-node`로 폴백합니다. `npm install`이나 관리자 권한은 필요하지 않습니다.

### 방법 1: 에이전트로 설치 (권장)

Antigravity 또는 다른 로컬 코딩 에이전트에 다음 프롬프트를 보내세요:

> https://github.com/WhiteBr1ck/agy-powertools 에서 Agy Powertools를 설치해 주세요. 먼저 README_EN.md와 docs/INSTALL_AGENT.md를 읽고, 로컬 Node.js 또는 Antigravity 내장 런타임으로 프로젝트에서 제공하는 통합 설치 스크립트를 실행해 주세요. 다른 플러그인, 계정 설정, 대화 기록은 모두 유지하고 실행 중인 클라이언트를 강제 종료하지 마세요. 설치 후 버전을 확인하고 클라이언트 재시작이 필요한지 알려주세요.

자세한 내용은 [에이전트 설치 가이드](INSTALL_AGENT.md)를 참고하세요.

### 방법 2: 명령줄 설치

[Releases](https://github.com/WhiteBr1ck/agy-powertools/releases)에서 최신 ZIP을 다운로드해 압축을 풀거나 이 저장소를 클론한 뒤 아래 명령을 실행하세요:

```powershell
# Windows (PowerShell)
powershell -NoProfile -ExecutionPolicy Bypass -File .\install.ps1
```

```sh
# macOS / Linux / WSL2
sh ./install.sh
```

다시 설치해도 저장된 설정이 유지되며 Antigravity를 강제 종료하지 않습니다. 현재 작업을 마친 뒤 Antigravity를 다시 시작하면 왼쪽 사이드바에 **Powertools**가 표시됩니다. macOS에서는 원본 앱을 열 때 필요 시 디버그 플래그를 붙여 자동으로 한 번 다시 시작하거나, 설정에서 `~/Applications/Antigravity (Powertools).app` 직접 실행 앱을 생성할 수 있습니다(Dock에 고정할 경우 macOS 번들 ID 매칭으로 인해 서명된 원본 앱이 별도 Dock 아이콘으로 열립니다. 런처는 **설정 -> 시스템**에서 제거하거나 휴지통으로 이동해 언제든 삭제할 수 있습니다).

### 업데이트 및 제거

- **앱 내 업데이트**: **Powertools -> 설정 -> 정보 -> 업데이트 확인**을 열고 **업데이트 설치**를 클릭합니다. 패키지는 SHA-256으로 검증되며 시작에 실패하면 자동으로 롤백됩니다.
- **제거**: `powershell -NoProfile -ExecutionPolicy Bypass -File .\uninstall.ps1`(Windows) 또는 `sh ./uninstall.sh`(macOS / Linux / WSL2)를 실행합니다. 설정을 유지하려면 `--keep-settings` 옵션을 추가하세요. 기본 대화 기록, 계정, 다른 플러그인은 건드리지 않습니다.

---

## 설정

모든 옵션은 **Powertools -> 설정**의 6개 분류 탭에서 즉시 적용되며, 탭 통합 검색, 섹션별 초기화, JSON 내보내기/가져오기 및 전체 초기화를 지원합니다.

<details>
<summary><strong>모든 설정, 환경 변수 및 경로 펼치기</strong></summary>

### 일반

| 설정 | 기본값 | 설명 |
| --- | --- | --- |
| Powertools 사용 | 켜짐 | 전체 스위치로, 저장된 설정을 유지한 채 UI 확장을 일시 중지합니다 |
| 언어 | 시스템 로케일 | 13개 인터페이스 언어 중 선택합니다 |
| 로컬 글꼴 및 굵기 | 클라이언트 기본값 | 로컬 글꼴을 검색해 UI/코드 글꼴과 굵기를 설정합니다(터미널은 기본값 유지) |
| 컴팩트 레이아웃 | 켜짐 | 클라이언트 글꼴 크기를 유지하면서 줄 간격, 블록 여백 및 도구 행 높이를 줄입니다 |
| 사용자 메시지 말풍선 색상 | 꺼짐 | 프리셋, 사용자 지정 색상 및 강도 조절로 사용자 메시지에 배경 색상과 테두리를 추가합니다 |
| 사용자 지정 CSS | 꺼짐 | 로컬 `custom.css`를 핫 리로드합니다. Beta는 4개 기본 프리셋이 포함된 다중 테마 관리자를 추가합니다 |
| 제목 표시줄 빠른 개요 | 꺼짐 | 활성 대화 위에서 Powertools 팝오버를 여는 우측 상단 버튼을 추가합니다 |

### 모션 및 사이드바

| 설정 | 기본값 | 설명 |
| --- | --- | --- |
| 애니메이션 프레임률 (Beta) | 디스플레이에 맞춤 | macOS에서 상태 표시기와 3D 구체 렌더링을 15, 24, 30, 45 또는 60 FPS로 제한합니다 |
| 작업 중 입력창 테두리 빔 | 꺼짐 | 6가지 팔레트와 속도 슬라이더를 지원하는 작업 중 테두리 빔 애니메이션입니다 |
| 입력창 할당량 헤일로 | 꺼짐 | 기간 및 톤 옵션을 지정해 입력창 테두리를 따라 잔여 할당량을 표시합니다 |
| 사이드바 실행 중 테두리 빔 | 꺼짐 | 활성 사이드바 대화에 스윕 또는 펄스 테두리를 표시합니다(승인 대기 시 호박색) |
| 사이드바 제목에 생성 날짜 표시 (Beta) | 꺼짐 | 저장된 제목을 바꾸지 않고 은은한 `MM-DD` 생성 날짜 접두사를 추가합니다 |
| 사이드바 실행 중 대화 그룹 | 꺼짐 | 활성 대화, 서브에이전트 및 승인 항목을 사이드바 상단에 고정 표시합니다 |
| 프로젝트당 표시 대화 수 | `기본값 (6)` | 프로젝트당 표시할 대화 수를 제어합니다(`기본값 (6)`, `1-10` 또는 `모두 표시`) |
| 작업 표시줄 읽지 않음 배지 | 켜짐 | 백그라운드 대화가 완료되면 창 제목에 `(N)` 읽지 않음 수를 표시합니다 |
| 목차 항상 표시 / 개요 유지 | 켜짐 | 턴 이동 레일을 항상 표시하고 대화를 전환해도 개요 패널 상태를 유지합니다 |
| 좁은 창에서도 개요 패널 고정 | 꺼짐 | 창이 좁을 때도 개요 패널을 고정 상태로 유지합니다(개요 고정 핀으로도 전환 가능) |
| 입력창 워크트리 및 브랜치 바 (Beta) | 꺼짐 | 입력창 위에 작업 공간 경로와 검색 가능한 로컬 Git 브랜치 전환 바를 표시합니다 |

### 통계 및 채팅

| 설정 | 기본값 | 설명 |
| --- | --- | --- |
| 추가 사용량 출처 합산 | CLI 켜짐 / 기타 꺼짐 | `agy` CLI 사용량을 합산합니다. Beta는 개별 CLI 토글, 로컬 T3 Code ACP 및 안전 사전 검사 모델을 추가합니다 |
| 비용 기준 / 토큰 단위 / 통화 | 표준 / `K/M/B` / `USD` | 표준/할인 요율, 축약/중국어 단위, 실시간 환율이 적용된 16개 통화를 선택합니다 |
| 컨텍스트 링 / 속도 및 통계 | 켜짐 | 시맨틱, 차분한 톤 또는 아이콘 전용 스타일로 컨텍스트 세부 내역과 속도 계기판을 표시합니다 |
| 입력창 할당량 표시기 | 꺼짐 | 컨텍스트 링 옆에 `자동`, `5시간`, `주간` 또는 동심원 `5시간 + 주간` 할당량을 표시합니다 |
| 작업 진행 / 개요에 할당량 표시 | 켜짐 / 꺼짐 | 3D 구체(개별 전환 가능), 20점 진행률 막대, 단계 목록 및 계정/Codex 할당량을 표시합니다 |
| 서브에이전트 통계 / 턴 소요 시간 / 하단 통계 | 켜짐 / 켜짐 / 꺼짐 | 서브에이전트별 사용량, 턴 소요 시간 헤더(클릭 시 도구 표시) 및 응답 하단 통계를 표시합니다 |
| 단계별 진행 보고 / 병렬 검색 및 읽기 | 꺼짐 / 꺼짐 | 완료 시 접히는 짧은 진행 보고와 파일 읽기를 일괄 처리하도록 유도하는 선택형 안내입니다 |
| 기본 대화 사고 블록 자동 펼치기 (Beta) | 꺼짐 | 수동 접기를 존중하면서 기본 대화의 사고 블록을 펼친 상태로 유지합니다 |
| 완료된 MCP 도구 카드 자동 접기 (Beta) | 꺼짐 | 실행 중, 대기 중 또는 실패한 카드는 숨기지 않고 완료된(또는 기본) MCP 도구 카드를 접습니다 |
| 기본 검색창 전체 텍스트 검색 | 켜짐 | 기본 검색창에서 메시지 본문, 코드 블록 및 터미널 명령을 검색합니다 |
| 분기 / 편집 / 내보내기 / 파일 메뉴 | 켜짐 | 대화 분기, 인라인 편집, Markdown 내보내기, **연결 프로그램 >** 및 `ssh` 붙여넣기 파싱을 제공합니다 |
| 긴 붙여넣기 텍스트 자동 첨부 | 꺼짐 | 임계값(`1K-8K`자)을 초과하는 일반 텍스트를 비공개 `.txt` 첨부 파일로 변환합니다 |
| Office 문서 미리보기 (Beta) | 꺼짐 | 검색, 시트 전환 및 개요를 지원하는 오프라인 `.xlsx`, `.csv`, `.tsv`, `.docx` 미리보기입니다 |
| 내장 브라우저에서 로컬 HTML 미리보기 (Beta) | 꺼짐 | 무작위 루프백 토큰을 통해 내장 브라우저에서 로컬 `.html` / `.htm` 파일을 엽니다 |
| 사이드바에 폴더 드롭 | 켜짐 | 로컬 폴더를 사이드바에 드래그해 프로젝트를 만들거나 엽니다 |

### 계정 및 프록시

| 설정 | 기본값 | 설명 |
| --- | --- | --- |
| 다중 계정 전환 사용 | 꺼짐 | 위험 안내 확인 후 활성화하며 사이드바 전환기, Claude/GPT 할당량 숨김 옵션 및 자동 전환을 지원합니다 |
| 앱 전용 프록시 (비-TUN) | 꺼짐 | 자동 감지, 연결 확인, HTTP/1.1 강제 및 직접 실행 바로가기를 지원하는 HTTP / SOCKS5 / HTTPS 프록시입니다 |

### 시스템

| 설정 | 기본값 | 설명 |
| --- | --- | --- |
| macOS 자동 재시작 / 직접 실행 앱 | 켜짐 / 선택 | 콜드 스타트 시 디버그 플래그를 붙여 한 번 자동 재시작하거나 `~/Applications` 런처를 생성합니다 |
| 컨텍스트 목표 (실험적) | `기본값` | `기본값`, `256K`, `500K`, `1M` 중 선택합니다(`기본값`은 클라이언트 동작을 변경하지 않습니다) |
| 멀티 기기 사용량 동기화 | 꺼짐 | 개인정보 보호 내보내기와 함께 공유 폴더 또는 SSH로 사용량을 합산합니다(대화 본문 제외) |
| WebDAV 동기화 (Beta) | 꺼짐 | 자격 증명을 업로드하지 않고 비민감 설정, CSS 테마, 사용자 지정 사전 및 계정 메모를 동기화합니다 |
| 설정 백업 및 초기화 | - | 비밀 정보를 제외한 이식용 JSON 설정을 내보내기/가져오기하거나 기본값으로 복원합니다 |
| 업데이트 채널 | `안정 버전 (Stable)` | 강제 다운그레이드 없이 정보 섹션에서 안정 버전과 베타 버전을 전환합니다 |

### 고급 (Beta)

| 설정 | 기본값 | 설명 |
| --- | --- | --- |
| 사고 과정 / 활동 요약 번역 | 꺼짐 | 내장 무료 엔진 또는 사용자 지정 AI 모델로 사고 블록과 단계 요약을 번역합니다. Beta는 별도 대상 언어를 추가합니다 |
| 새 대화 제목 자동 번역 | 꺼짐 | 자동 생성된 비대상 언어 제목을 제자리에서 번역합니다. Beta는 사용자 지정 프롬프트를 추가합니다 |
| 입력창 의도 예측 | 꺼짐 | 유휴 상태의 빈 입력창에서 인라인 `Tab` 후속 제안을 표시합니다 |
| 입력창 프롬프트 개선 (Beta) | 꺼짐 | 작업 공간 컨텍스트를 사용해 `Alt+Shift+E`(단축키 사용자 지정 가능)로 초안을 제자리에서 다듬고 원클릭으로 복원합니다 |
| 서브에이전트 (Powertools) | 꺼짐 | MCP를 통해 로컬 저장소 작업을 로컬 Codex, Claude Code CLI (Beta) 또는 사용자 지정 모델에 위임합니다 |
| 사용자 지정 공급자 및 모델 선택기 | - | 통합 다중 열 선택기로 OpenAI, OpenAI Responses, Anthropic 및 Gemini 공급자를 구성합니다 |

### 환경 변수 및 경로

| 이름 / 경로 | 설명 |
| --- | --- |
| `ANTIGRAVITY_USER_DATA_DIR` | 격리된 프로필을 위한 사용자 지정 Antigravity 사용자 데이터 디렉터리 |
| `ANTIGRAVITY_CLI_DATA_DIR` | 사용자 지정 `agy` CLI 데이터 디렉터리 (기본값: `~/.gemini/antigravity-cli`) |
| `ANTIGRAVITY_CDP_PORT_FILE` | `DevToolsActivePort`의 명시적 경로 (`AGY_BROWSER_ACTIVE_PORT_FILE`도 지원) |
| `~/.gemini/config/plugins/agy-powertools/` | 설치된 플러그인 파일 및 런타임 스크립트 |
| `~/.gemini/antigravity/plugin_data/agy-powertools/` | 저장된 설정, 계정 메타데이터, 할당량 기록 및 요금 캐시 |

</details>

---

## 커뮤니티 확장 기능

아래 확장 기능은 커뮤니티 작성자가 독립적으로 유지 관리하고 배포하며 Powertools 공식 릴리스에 번들되지 않습니다. 문서화된 경계에 따라 Powertools와 함께 실행되며, 설치, 호환성 및 이슈 보고는 각 프로젝트의 저장소에서 관리됩니다. 설치 전에 서드파티 코드를 검토하세요.

- **[agy-supplier-models](https://github.com/holoiallo/agy-supplier-models)** (작성자 [`@holoiallo`](https://github.com/holoiallo), [Releases](https://github.com/holoiallo/agy-supplier-models/releases)): Powertools 사용자 지정 공급자 설정을 재사용해 기본 대화 및 도구 호출용 네이티브 모델 선택기에 서드파티 모델을 노출합니다.
- **[agy-colab-panel](https://github.com/cyscjl/agy-colab-panel)** (작성자 [`@cyscjl`](https://github.com/cyscjl), [Releases](https://github.com/cyscjl/agy-colab-panel/releases)): Antigravity 내부에 Google Colab CU 잔액과 RAM/GPU 사용량을 표시하며 연결 유지 및 자동 대기열을 지원합니다.

**동반 확장 기능 만들기**: 자세한 내용은 [동반 플러그인 제작 가이드](COMPANION_PLUGINS.md)를 참고하세요. 새 확장 기능은 `agy-powertools-mods-<slug>` 디렉터리 및 ID 명명 규칙을 따르고, Powertools 파일을 수정하지 않고 `~/.gemini/config/plugins/` 아래에 나란히 설치하며, 주입한 DOM 루트에 `data-agy-ext-root` 마커를 표시하고 공유 테마 CSS 변수와 공급자 메타데이터를 읽기 전용 모드로 참조해야 합니다. 설정 디렉터리에 등록하려면 `plugins/registry.json`에 항목을 추가하는 Pull Request를 열어 주세요.

---

## 변경 이력

### v2.20.0-beta.21.3

- **Account-Switch File-Lock & External Conflict Detector (`rt-login v1.3.0`)**: Added a real-time conflict check shield button next to the privacy toggle and automatic on-open diagnostics in both the account switcher popover and the Accounts & Quotas page. Uses Windows Restart Manager (`rstrtmgr.dll`) + non-destructive `FILE_SHARE_DELETE` handle probing (`lsof` fallback on macOS/Linux) to pinpoint locks on `app_storage.json`, `credential-user-scope`, `state.vscdb`, `accounts.json`, and `oauth_creds.json`, detects foreign `language_server` processes spawned by VS Code / Cursor / Windsurf extensions, active `agy` / `gemini` CLI writers, elevated orphan processes, and three-way vault/storage/window drift, and parses `relaunch-ack.json` failure forensics.

### v2.20.0-beta.21.2

- **2.39 Scope Hardening & Companion Upgrades**: Hardened `native-scope` against DevTools breakpoint resume interference and timeout races; strengthened `00`/`21` cross-version retirement guards; upgraded `rt-login v1.2.1` (`[...]` JSON array & batch RT import auto-recognition, privacy-mode badge retention), `custom-ui v1.2.1` (async click interception for independent popover quota filters), and `greeting v1.0.3` (clean greeting text restoration on dispose).

### v2.20.0-beta.21.1

- **Antigravity 2.39.0 Compatibility**: Restored all 36 native bindings and 4 runtime closure hooks on Antigravity `2.39.0` via CDP closure scope bridge (`lib/native-scope.mjs`) and `cloudCodeService` quota fallback.

### v2.20.0-beta.21

**새 기능**
- **subagents** 백그라운드 외부 하위 에이전트 완료 시 Antigravity 공식 메시지 채널로 상위 대화를 자동 깨우는 무폴링 네이티브 자동 깨우기를 기본 내장했습니다. `PreToolUse` 소유자 검증, `external_wait_workers` 배치 집계, 중복 방지 및 종료 억제, 미지원 환경 자동 폴백을 지원합니다 (#437)
- **usage** 외부 Antigravity ACP 소스를 단일 스위치로 통합하여 로컬 클라이언트(T3 Code, Orca, Zed, OpenCode 등, 프로세스 탐지 및 접이식 사용자 지정 디렉터리 포함)를 자동 탐지하고, 소스별 체크박스와 오프라인 로그인 이메일 읽기를 통해 각 Google 계정 할당량 및 다중 기기 동기화에 반영합니다

**버그 수정 및 개선**
- **ui** 추가 사용량 소스 그룹을 3개의 상호 배타 스위치로 간소화하고 기존 T3 Code / Orca 설정을 자동 마이그레이션했으며, Antigravity 2.38.0 기본 SQLite FTS5 전문 검색과 중복되는 `sessionSearch` 기능을 제거했습니다

### v2.20.0-beta.20

**새 기능**
- **accounts** 사이드바, 계정 전환 팝오버, 자동 전환 배너/토스트 및 개요 화면의 이메일과 이름을 가리는 개인정보 마스킹 토글(**설정 -> 계정 및 할당량**)을 추가하고 Google AI Ultra 5x / 20x 등급 감지를 정교화했습니다 (PR #433)
- **subagents** 설정된 외부 서브에이전트 모델과 추론 강도를 기본 잠금으로 보호하고 **설정 -> 고급 -> 서브에이전트**에 덮어쓰기 허용 토글을 추가했으며, 모델 선택기의 `Codex CLI` / `Claude Code` 라벨을 간결하게 정리했습니다 (#422)
- **updates** Beta 업데이트 확인 시 GitHub API `403 / 429` 제한에 걸리면 토큰 없이 공개 `releases.atom`으로 자동 폴백하도록 개선했습니다 (#430)

**버그 수정 및 개선**
- **perf** `/state` 페이로드를 경량화하고 턴별 도구 상세를 지연 로드하며 (PR #425), capabilities 단일 순회와 활성 DB 캐시 보호 및 Boundary 자가 복구 (PR #429), 포털 i18n 스캔 생략과 compact decode V8 빠른 속성 유지 및 닫힌 QuickPopover 언마운트를 적용했습니다 (PR #423)
- **sidebar** `/btw` 하위 행이 읽음 유지 설정, 개별 삭제, 읽은 항목 지우기와 연동되도록 수정해 부모 대화 클릭 시 `/btw` 항목이 사라지지 않게 했습니다 (#442)
- **explorer** Windows, macOS, Linux 파일 위치 열기를 Electron 네이티브 `revealInFilePicker`로 전환해 PowerShell P/Invoke 오탐 위험을 제거했습니다 (#427)
- **macos** macOS 15.2 arm64 다중 계정 전환 및 재실행 실패를 호환 BSD `ps -axww`와 이중 포크 재실행으로 해결했습니다 (#432)
- **ui** `GeminiSparkleIcon` 조기 반환 뒤 `useId` 호출로 발생하는 React Error #310 (#436), `/onboarding` 드래그 영역의 플로팅 배너 클릭 차단 (#441), `antigravity-pulse` 등 확장과의 사이드바 공존 앵커 (#434), 프롬프트 개선 버튼의 기본 버튼 셸 분리 (PR #424)를 수정했습니다
- **conversations** `updateConversationAnnotations` 및 대화 삭제 RPC 위치 인자 불일치를 수정하고 (#440), 임시 요약 건너뛰기 확정 지연과 요약-제목 경합 처리로 유휴 재번역 루프를 방지했습니다 (#438 / PR #439)
- **subagents** Codex 로컬 도구 시간을 제외해 스트리밍 디코드 속도를 정확히 측정하고 (PR #428), Windows Direct API `edit_file`의 CRLF / LF 줄바꿈 유지를 수정했습니다 (#435)

### v2.20.0-beta.19

**새 기능**
- **context** **대화별 컨텍스트 상한 전환** 옵션을 추가했습니다(**설정 -> 시스템 및 업데이트 -> 컨텍스트(실험적)**, 기본 꺼짐). 활성화하면 입력창 컨텍스트 링 팝오버에서 `전역 / 256K / 500K / 1M`을 `cascadeId` 단위로 개별 지정할 수 있으며 백그라운드 Swarm에는 영향을 주지 않습니다(#417)
- **subagents** 동반 하위 에이전트 어댑터 프로토콜 v1(`subagent-adapter.json` 및 NDJSON stdio)을 추가해 커뮤니티 플러그인으로 Cursor CLI, Aider, OpenCode 등 로컬 에이전트를 하위 에이전트와 공식 MCP에 연결할 수 있습니다. **Powertools용 플러그인**에서 명시적으로 신뢰하기 전에는 탐색이나 실행을 수행하지 않습니다(`docs/COMPANION_PLUGINS.md` 참고, #406)
- **usage** 읽기 전용 Orca ACP 사용량 소스(**설정 -> 개요 및 사용량**, 기본 꺼짐)와 Protobuf field-7 워크스페이스 디코딩을 추가하고 고아 외부 아카이브 출처 귀속을 수정했습니다(PR #413)

**버그 수정 및 개선**
- **windows** Windows 앱 내 업데이터를 강화하여 검은 `cmd.exe` 창을 즉시 닫고 이중 분기 감독으로 Antigravity 2.38+ `taskkill /T` 강제 종료를 방지하며 Node >= 22.13 검사 및 후보 폴백을 보강했습니다(PR #418)
- **settings** 설정 섹션 초기화 버튼에 고정 크기 슬롯을 확보하여 토글 조작 시 레이아웃이 흔들리는 문제를 해결했습니다

### v2.20.0-beta.18

**버그 수정**
- **overview** `v2.20.0-beta.17` 콜드 스타트 시 개요 및 프로젝트 사용량에서 발생하는 React Hooks 순서 충돌(`#310` 빈 화면) 수정 (#412, PR #410, PR #419)
- **subagents** 400개 이상의 서브에이전트가 있는 긴 Swarm 대화에서 시그니처 캐시 자기 축출 루프 및 Sidecar 캐시 스래싱 수정 (PR #411)
- **accounts** 지연 계정 전환 후 다른 계정으로 로그인된 자격 증명 슬롯을 자동 격리하고, 외부 이메일과 JWT 충돌을 차단하며 재적용 문구를 **현재 계정 사용**으로 명확화 (#405)
- **progress** 재시작 후 이전 대화가 계속 진행 중으로 남는 문제 수정 및 완료된 블로킹 `notify_user` 턴을 디스크에서 완료 상태로 기록 (#389)
- **i18n** 중국어 환경에서도 `custom-i18n.json`이 기본 사전을 덮어쓸 수 있도록 수정하고 `Local Checkout` / `Worktree` / `Diff` 등 Git 용어 다듬기 (#409)

**UI 및 사용성 개선**
- **sidebar** 사이드바 읽지 않음 / 진행 중 그룹의 글꼴, 색상, 좌우 패딩, 우측 화살표 방향 및 테두리 없는 간격을 네이티브 사이드바와 일치 (#416)
- **progress** 체크리스트가 없는 경우에도 작업 진행 카드의 도구 호출 기록을 기본 접힘으로 통일하고 클릭 시 펼치기 지원 (PR #415)
- **composer** 입력창 상단 Git 바의 고정 잘림 너비를 제거하고 네이티브 `flex-wrap` 줄바꿈 레이아웃 적용 (PR #414)
- **events** 개요 및 요청 이벤트 출처 라벨을 `App` / `CLI` / `T3 Code` 그대로 유지해 오역 방지

### v2.20.0-beta.17

**새 기능**
- **overview** 모델 통계 표에 접을 수 있는 라우팅 변형 비교 하위 행을 추가하고 정확한 변형 필터로 요청 이벤트로 바로 이동할 수 있습니다 (#392, PR #402)
- **composer** 입력 의도 예측에 인라인 새로 고침 버튼을 추가해 제안이 보일 때는 Tab 옆에, 빈 대기 상태에서는 우측 상단에 은은하게 표시하며 입력을 시작하면 즉시 숨깁니다 (PR #404)
- **plugins** 동반 확장 디렉터리에 Antigravity Windows Tray를 추가했습니다 (PR #400)

**버그 수정 및 개선**
- **proxy** Windows에서 Antigravity v2.38로 업데이트한 후 TUN 없는 독립 프록시가 동작하지 않던 문제를 수정했습니다 (#399)
- **ssh** SSH 원격 대형 대화 스트리밍 중 트래픽이 과도하게 발생하던 문제와 원격 할당량 조회 기간이 누락되던 문제를 수정했습니다 (#398, PR #407)
- **dashboard** 대용량 기록에서 사용량 대시보드 전송 크기를 줄이고 요청 이벤트 필터링 속도를 개선했습니다 (#387, PR #401)
- **composer** 의도 예측 문맥을 자르기 전에 자격 증명을 가리고 엔드포인트와 API 키별로 캐시를 격리했습니다 (PR #404)

### v2.20.0-beta.16

**현지화 및 메뉴 구분**
- Antigravity v2.38 기본 분기 하위 메뉴 항목(`Fork in Current Folder`, `Fork in New Git Worktree` 및 툴팁)을 13개 전체 인터페이스 언어로 현지화했습니다.
- 기본 분기 항목과 구분되도록 사이드바 컨텍스트 메뉴와 응답 하단의 Powertools 자체 분기 작업을 **대화 분기 (Powertools)**와 **새 채팅으로 분기 (Powertools)**로 표기하고, 서브에이전트 세션 호환성과 자동 번호 매김 분기 제목 안내를 설정 설명에 반영했습니다.

**문서 및 앱 내 릴리스 노트**
- **설정 -> 정보**에 태국어(`docs/README_TH.md`) 현지화 릴리스 노트 지원을 추가하고, 13개 전체 언어 가이드의 실제 클라이언트 스크린샷을 새로 고쳤으며, 안정 버전과 베타 버전 안내 및 동반 플러그인 제작 가이드 링크를 추가했습니다.

<details>
<summary>이전 베타 릴리스 (v2.20.0-beta.1 - v2.20.0-beta.15)</summary>

- **v2.20.0-beta.15**: Windows 앱 내 업데이트의 정적 배치 실행기로 백신 오탐 완화(#382, #396), 폴더 잠금 제거 및 Electron 연결 프로그램 수정(#394), 제목 번역 유휴 CPU 절감(#388), 대용량 통계 분할 전송(#387), 좁은 창 개요 툴팁 복구(#390), 빠른 전환 카운트다운 및 Claude / GPT 할당량 숨기기(#393), 13개 언어 라우팅 변형 추적(PR #391) 추가.
- **v2.20.0-beta.14**: 신규 설치 시 단계 보고, 병렬 검색, 컨텍스트 상한을 기본 비활성화했습니다. 로컬 Claude Code CLI(PR #372), Git 브랜치 바(PR #380), T3 Code ACP(PR #335), 오프라인 할당량 스냅샷(#375), 동반 확장 디렉터리, Markdown 내보내기 및 v2.37/v2.38 13개 언어 번역을 추가했습니다(#336, PR #343, #367, #373).
- **v2.20.0-beta.13**: 비민감 설정, 테마, 사전 및 계정 메모용 1단계 WebDAV 동기화(PR #331), 통합 다중 열 모델 및 추론 선택기, 선택적 안전 사전 검사 추적(#332), 사용자 지정 제목 번역 프롬프트(PR #329), 13개 언어 홈 인사말(PR #333) 추가. Antigravity v2.38.0 사이드바 레이아웃에 대응하고 Sidecar 복구 버튼 추가 (#338, #341, #351, #360).
- **v2.20.0-beta.12**: 중단 시 자동 롤백을 포함해 Windows 핫 업데이트 프로세스 격리를 개선 (#319). Windows 자격 증명 조회를 메인 스레드에서 분리 (#318). 유휴 SSH 동기화 트래픽을 절감 (#324). 개요에 선택형 로컬 Codex 할당량 배지 추가 (#316). 사이드바 모니터링 그룹에 네이티브 크기, 읽음 유지 및 `/btw` 하위 행 적용 (#315, #317, #321). 기본 제공 `pixel-mascots` CSS 테마 프리셋 추가 (#322).
- **v2.20.0-beta.11**: 활성 계정 검증을 강화하고 macOS 계정 전환을 종료 시점으로 지연 (PR #300). 사이드바 모니터링 그룹을 네이티브 컨텍스트 메뉴에 연결 (PR #302). Codex 서브에이전트에 이미지 및 임시 실행 플래그 추가 (#307). 긴 대화 의도 예측(#306)과 제목 번역(#304) 개선.
- **v2.20.0-beta.10**: 기본 제공 CSS 테마의 다크 모드 스타일 불일치 수정 (#298). 다중 계정 보기를 실시간 로그인 이메일에 맞추고 불일치 경고 추가 (PR #296). 읽기 전용 스트림 정지 감지 및 90초 무응답 안내 추가 (#297). Linux X11 프레임리스 창 팝오버 잘림 수정 (PR #236).
- **v2.20.0-beta.9**: 로컬 7일 주간 할당량 페이스 기준선 추가 (#285). 원클릭 Markdown 세션 내보내기 추가 (#282). 프롬프트 개선용 사용자 지정 단축키 추가 (#292). Codex 속도 등급 추가 (PR #295). 좁은 창에서도 네이티브 대화 목차 유지 (#280).
- **v2.20.0-beta.8**: 접기 가능한 하위 항목, TTFT 백분위수 및 재시도 요약으로 입력창 컨텍스트 및 속도 팝오버 확장 (#264). 개요 교차 필터링, 드릴다운 링크 및 나란히 배치된 분포 카드 추가 (#275).
- **v2.20.0-beta.7**: 활동 요약 번역을 별도 토글로 분리 (#271). 번역 캐싱 및 호버 원문 보기 강화 (#266 - #270). 프록시 풀링, 대용량 클립보드 붙여넣기 처리(1-32 MiB, PR #265), 분석 캐시 쓰기 및 백그라운드 `/btw` 추적 개선.
- **v2.20.0-beta.6**: Office 미리보기, HTML 미리보기 및 프롬프트 개선에서 로컬 창이 원격 SSH로 오탐지되던 문제 수정 (PR #251). 자동 전환에 할당량 그룹 지정 추가 (#250). 입력창 할당량 헤일로에 전체 둘레 배경 트랙 추가 (#254).
- **v2.20.0-beta.5**: 대용량 스프레드시트와 문서에서 Office 미리보기 성능 개선 (#245). 증분 로그 파싱, TTFT 백분위수 및 멀티 기기 동기화용 선택형 공유 할당량 풀 토글 추가 (#234, #237, PR #239).
- **v2.20.0-beta.4**: 서브에이전트 모델 선택기를 3열 추론 선택기로 개편 (#228). 내장 브라우저 로컬 HTML 미리보기(#233), 캐시 적중률 스파크라인(PR #230), 별도 번역 대상 언어(PR #221) 및 macOS 애니메이션 FPS 상한(PR #226) 추가.
- **v2.20.0-beta.3**: 20 MB를 초과하는 붙여넣기 로컬 파일을 네이티브 멘션으로 자동 변환 (PR #211). 사고 블록 자동 펼치기, MCP 도구 카드 자동 접기(#218) 및 사이드바 생성 날짜 접두사(PR #216) 추가.
- **v2.20.0-beta.2**: `App`과 `CLI` 사용량 출처 태그 추가 (#208). 계정 로그인용 수동 OAuth 코드 폴백 추가 (#195). 입력창 프롬프트 개선(PR #196) 및 오프라인 Office 미리보기(PR #164) 추가.
- **v2.20.0-beta.1**: 기본, 따뜻한 종이, 모란디 미네랄 프리셋, 테마별 파일 및 프리셋 초기화를 지원하는 다중 테마 사용자 지정 CSS 관리자 도입.

</details>

<details>
<summary>이전 안정 릴리스 (v2.10.0 - v2.19.5)</summary>

- **v2.19.3 - v2.19.5**: 13번째 UI 언어로 태국어를 추가하고 실시간 환율 표시를 16개 글로벌 통화로 확대 (PR #232). 백그라운드 할당량 폴링 최적화 (#231). PowerShell ConstrainedLanguage 설치 및 Windows 업데이트 검증 수정 (#210, PR #213). 비동기 서브에이전트 실행 및 가격 미책정 모델 추적 개선 (#182, #183).
- **v2.19.0 - v2.19.2**: 안정/베타 채널 전환, 사용자 지정 CSS 편집기(#184), 자동 제목 번역(PR #175), 프로젝트별 사용량 분포, Linux SSH 다중 계정 지원(#170), 사이드바 실행 중 모니터링 그룹 및 Windows 직접 실행 바로가기(#168) 추가.
- **v2.18.0**: 도킹 패널과 전체 작업 공간을 제공하며 MCP를 통해 로컬 저장소 작업을 로컬 OpenAI Codex 또는 사용자 지정 공급자에 위임하는 외부 서브에이전트(Powertools) 출시.
- **v2.17.0 - v2.17.3**: 사고 과정 번역, 입력창 의도 예측, 4개 프로토콜 사용자 지정 공급자, 멀티 기기 사용량 동기화, 로컬 프록시 자동 감지, 긴 붙여넣기 `.txt` 첨부, 이중 링 할당량 표시기, 3D 진행 구체 및 압축 정산 추가.
- **v2.15.0 - v2.16.14**: 검색 가능한 탭으로 설정 재구성, `agy` CLI 사용량 통합, 입력창 및 사이드바 테두리 빔, 제목 표시줄 빠른 개요, 기본 검색창 전체 텍스트 검색, 동적 **연결 프로그램 >** 및 9개 추가 UI 언어 도입.
- **v2.10.0 - v2.14.3**: Antigravity 2.32 - 2.35 호환성, 다중 계정 전환, 비-TUN 프록시, SSH 원격 통계, WSL2 지원, 검증된 앱 내 업데이트, 대화 분기 및 인라인 메시지 편집 추가.

</details>

---

## 라이선스 및 링크

- **라이선스**: [MIT License](../LICENSE)
- **이슈 보고**: [GitHub Issues](https://github.com/WhiteBr1ck/agy-powertools/issues) (OS, Antigravity 버전, 플러그인 버전을 함께 기재해 주세요)
- **커뮤니티**: [LINUX DO](https://linux.do/)
