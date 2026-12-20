# HTML 발표 도구

Academic Navy와 Warm Charcoal 테마를 적용한 오프라인 16:9 발표 도구. 표지, 발표 본문, 표, 그림과 손글씨 주석을 재사용할 수 있다.

## 다음 발표 준비

1. `example/` 폴더를 복사하고 새 폴더의 `deck.html`에서 제목, 본문, 그림, 발표자 메모를 교체한다.
2. 원고 첫 슬라이드의 `data-deck`에 새 발표 이름을 입력한다. 각 슬라이드의 `id`는 같은 발표 안에서 고유하게 지정한다.
3. 저장소 폴더에서 아래 명령을 실행한 뒤, 생성된 HTML을 브라우저에서 연다.

```sh
python3 build.py example/deck.html dist/presentation.html
```

새 발표에는 명령의 첫 번째 경로를 새 원고로 바꾼다. Python 3 외에 설치할 패키지는 없다. 발표할 때는 생성된 HTML 한 파일만 옮기면 된다. 글꼴과 상대 경로의 래스터 이미지(PNG, JPEG, GIF, WebP, BMP)는 결과 파일에 내장된다. 원고에 붙인 인용 링크는 해당 사이트를 여는 데 인터넷이 필요하다.

## 발표 중 조작

| 조작 | 키 또는 버튼 |
| --- | --- |
| 다음 항목, 탭 또는 슬라이드 | 본문 클릭, 오른쪽 화살표, Page Down, Space |
| 이전 | 왼쪽 화살표, Page Up, Shift + Space |
| 처음과 마지막 | Home, End |
| 목차 및 순서 편집 | O 또는 **목차** |
| 밝은색과 차콜 | T 또는 **Mode A/B** |
| 메모 | N 또는 **메모** |
| 전체 화면 | F 또는 **전체 화면** |
| 화면 여백 색상 | M |
| 하단 조작 바 숨김 또는 표시 | H |

목차에서 제목을 클릭하면 해당 슬라이드로 이동한다. 위아래 버튼으로 바꾼 순서는 열린 브라우저에 저장된다. 다른 컴퓨터에서도 그 순서로 시작하려면 원고에서 `<article>` 배치를 바꿔 다시 빌드한다. 메모는 같은 발표 화면에 표시된다.

**PDF** 버튼을 눌러 브라우저의 PDF 저장 기능을 사용한다. 슬라이드 안의 탭은 각각 한 페이지씩 출력된다. 클릭으로 순서대로 공개한 항목은 해당 페이지에 모두 표시된다. 페이지 머리글 또는 바닥글이 브라우저에서 켜져 있으면 저장 대화상자에서 끈다.

## 원고와 디자인 수정

- 원고에서 `<article class="slide" id="…">` 하나가 슬라이드 한 장이다. 표지는 `cover` 클래스를 추가한다.
- 본문은 `slide-body`, 두 열은 `columns`, 표는 `slide-table`, 그림 설명은 `figure` 안의 `figcaption`을 사용한다. `annotation`으로 손글씨 주석을 표시한다.
- `data-reveal="1"`, `data-reveal="2"` 순서로 항목을 공개한다. 같은 번호를 쓰면 함께 표시된다.
- `slide-states`의 직계 자식에 `data-state="탭 이름"`을 지정하면 해당 보기를 누르거나 발표 순서대로 넘길 수 있다.
- `<template data-notes>`에 발표자 메모를 넣는다. 그림을 클릭해 확대하려면 `img`를 `button[data-zoom]`으로 감싼다.
- 원고는 신뢰하는 로컬 HTML로 작성한다. 발표에 필요한 추가 코드는 원고에 직접 넣을 수 있다. `data-interactive` 요소의 클릭과 키보드 입력은 발표 이동으로 처리되지 않는다. `presentation:change` 이벤트로 현재 슬라이드와 상태를 확인할 수 있다. 조작형 그림에 PDF용 대체 그림을 추가하려면 화면용 요소에 `data-print-hide`, 인쇄용 요소에 `data-print-only hidden`을 쓴다.
- `src/theme.css`에서 색상과 레이아웃을 수정한다. 내장 글꼴의 저작권과 배포 문구는 `src/fonts.css`에 있다. [Nanum Pen Script 원본 및 라이선스](https://github.com/google/fonts/tree/main/ofl/nanumpenscript)
