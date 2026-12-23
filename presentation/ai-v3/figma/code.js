// Only the two named template frames. Preserve their original layers, positions and footers.
const ink = '#112923', green = '#086B56', muted = '#47615A', rule = '#D2E2DD', red = '#A83D2A';
const text = (x, y, s, value, color = ink, bold = false) => ({x, y, s, value, color, bold});
const box = (x, y, w, h, color) => ({x, y, w, h, color});

const slides = [
  {
    id: '26:3714', name: '05 AI 일정 고도화 · 문제와 변경', footer: '06',
    marker: '실제 초기 문제',
    items: [
      text(80, 48, 22, 'AI 일정 생성 고도화', green, true),
      text(80, 84, 38, '거리·날씨·분위기·복합 조건을 함께 다루도록 구조를 고도화했습니다', ink, true),

      text(80, 162, 20, '기존 방식의 한계', muted, true),
      box(80, 198, 464, 360, '#F4F6F5'),
      text(108, 224, 19, '좌표만 전달해 동선이 꼬임', red, true),
      text(108, 254, 15, '장소 간 거리 정보 없이 LLM이 순서를 추측해 역주행 발생', muted),
      text(108, 304, 19, '날씨·실내외 분위기 미반영', red, true),
      text(108, 334, 15, '비 오는 날 야외 오름을 넣거나 장소 분위기 설명을 놓침', muted),
      text(108, 384, 19, '하루 방문 수·필수 조건 누락', red, true),
      text(108, 414, 15, '매일 카페, 일별 방문 상한, 선후 순서 등 복합 조건 일부 위반', muted),
      text(108, 464, 19, '서버는 형식과 장소 ID만 검증', red, true),
      text(108, 494, 15, '사용자 조건을 어긴 일정도 그대로 추천 결과로 반환됨', muted),

      text(580, 162, 20, '고도화 후 바뀐 점  (4단계 파이프라인)', green, true),
      box(580, 198, 620, 360, '#E3F3ED'),
      text(608, 224, 19, '1   거리·날씨·분위기 컨텍스트 보강', green, true),
      text(638, 254, 15, '인접 거리(km), 일별 날씨 예보, 실내/야외 속성, AI 분위기 요약을 도구로 제공', ink),
      text(608, 304, 19, '2   자연어 복합 조건 12종 구조화', green, true),
      text(638, 334, 15, '필수·제외 장소, 시작/종료·선후 순서, 일별 방문 수, 휴식일, 실내외 선호 추출', ink),
      text(608, 384, 19, '3   제약·날씨·최단동선 통합 최적화', green, true),
      text(638, 414, 15, '추출 조건을 지키면서 Haversine 최단 동선과 우천 실내 배치를 동시 탐색', ink),
      text(608, 464, 19, '4   서버 사후 검증 및 자동 보정', green, true),
      text(638, 494, 15, '최종 일정의 조건 충족 여부를 재검사하고 위반 시 최적 후보안으로 자동 보정', ink),

      box(80, 582, 1120, 1, rule),
      text(80, 602, 21, 'LLM의 맥락·분위기 추천과 서버의 거리·제약 최적화 연산을 결합해 실용적인 일정을 만듭니다.', ink, true)
    ]
  },
  {
    id: '26:3695', name: '06 AI 일정 검증', footer: '07', marker: '내용 채우기',
    items: [
      text(80, 48, 22, 'AI 일정 고도화 검증', green, true),
      text(80, 84, 38, '복합 조건 충족률 100% 달성과 함께 이동 거리를 30.9% 줄였습니다', ink, true),

      box(80, 156, 356, 118, '#E3F3ED'),
      text(104, 174, 15, '복합 조건 완전 충족률 (6개 시나리오)', muted, true),
      text(104, 200, 32, '66.7% → 100%', green, true),
      text(104, 244, 14, '세부 조건 35개 중 33개 → 35개 전원 충족', ink),

      box(462, 156, 356, 118, '#E3F3ED'),
      text(486, 174, 15, '우천·야외 대표 사례 이동 거리 (동일 9곳)', muted, true),
      text(486, 200, 32, '119.7 → 82.6km', green, true),
      text(486, 244, 14, '역주행 제거로 총 직선거리 30.9% 단축', ink),

      box(844, 156, 356, 118, '#E3F3ED'),
      text(868, 174, 15, '날씨 포함 3개 시나리오 이동 거리 합계', muted, true),
      text(868, 200, 32, '-31.5% 단축', green, true),
      text(868, 244, 14, '231.1km → 158.2km  ·  정상 반환률 100%', ink),

      text(80, 298, 16, '대표 실측 사례  ·  1일차 비(실내 카페·나비정원 마무리)  /  2일차 맑음(야외·감귤밭→가시오름)  /  3일차 휴식', muted, true),

      box(80, 330, 544, 236, '#F4F6F5'),
      text(106, 350, 20, '고도화 전 (기존 방식)', red, true),
      text(468, 350, 20, '총 119.66km', red, true),
      text(106, 394, 16, '1일차(비)   감따남 → 나비정원', ink, true),
      text(106, 420, 14, '               실내 카페 2곳만 배치 (날쌘카페는 맑은 날로 밀림)', muted),
      text(106, 456, 16, '2일차(맑음) 감귤밭 → 가문이오름 → 가세오름 → 풍력단지', ink, true),
      text(106, 482, 16, '               → 가시오름 → 날쌘카페(실내) → 각시바위오름', red, true),
      text(106, 524, 15, '맑은 날 실내 카페 혼재 + 서쪽→동남쪽 역주행으로 동선 증가', red),

      box(656, 330, 544, 236, '#E3F3ED'),
      text(682, 350, 20, '고도화 후 (개선 방식)', green, true),
      text(978, 350, 20, '총 82.64km (-30.9%)', green, true),
      text(682, 394, 16, '1일차(비)   감따남 → 날쌘카페 → 나비정원', ink, true),
      text(682, 420, 14, '               비 오는 첫날에 실내 카페 3곳을 100% 집중 배치', green),
      text(682, 456, 16, '2일차(맑음) 풍력단지 → 가세오름 → 가문이오름', ink, true),
      text(682, 482, 16, '               → 감귤밭 → 각시바위오름 → 가시오름', green, true),
      text(682, 524, 15, '날씨·분위기 맞춤 배치 + 동부→서남부 일직선 최단 동선 완성', green, true),

      box(80, 588, 1120, 1, rule),
      text(80, 606, 16, '동일 모델(gpt-6-luna)  ·  제주 3일 9곳  ·  거리·장소·개수·날씨 복합 요청 6건 실측 비교 (매일 카페·일별 상한 누락 2건 완전 해소)', muted)
    ]
  }
];

async function replaceTemplates() {
  const page = figma.currentPage;
  if (page.name !== 'PPT-초안') throw new Error('PPT-초안 페이지에서 실행해 주세요.');
  const frames = [];
  for (const slide of slides) {
    const node = await figma.getNodeByIdAsync(slide.id);
    if (!node || node.type !== 'FRAME' || node.parent !== page || node.name !== slide.name ||
        node.width !== 1280 || node.height !== 720 || node.layoutMode !== 'NONE' || node.locked)
      throw new Error('대상 프레임이나 크기가 달라 중단했습니다. ' + slide.name);
    if (node.children.some(n => n.name === 'AI 일정 · 복합 요청 실측')) throw new Error('이미 적용한 프레임입니다.');
    if (!node.findOne(n => n.type === 'TEXT' && n.characters.includes(slide.marker)))
      throw new Error('초안 문구가 바뀌어 중단했습니다. ' + slide.name);
    frames.push(node);
  }
  const fonts = await figma.listAvailableFontsAsync();
  const family = ['Pretendard', 'Noto Sans KR', 'Noto Sans CJK KR', 'Malgun Gothic'].find(f =>
    ['Regular','Bold'].every(style => fonts.some(a => a.fontName.family === f && a.fontName.style === style)));
  if (!family) throw new Error('Pretendard 또는 Noto Sans KR 서체가 필요합니다.');
  await Promise.all(['Regular', 'Bold'].map(style => figma.loadFontAsync({family, style})));
  const painted = [];
  try {
    for (let i = 0; i < slides.length; i++) {
      const root = figma.createFrame();
      painted.push(root);
      root.visible = false;
      frames[i].appendChild(root);
      root.name = 'AI 일정 · 복합 요청 실측';
      root.resize(1280, 650);
      root.x = 0;
      root.y = 0;
      root.fills = [{type: 'SOLID', color: {r:1,g:1,b:1}}];
      for (const item of slides[i].items) {
        const n = item.value ? figma.createText() : figma.createRectangle();
        root.appendChild(n);
        if (n.type === 'TEXT') {
          n.fontName = {family, style: item.bold ? 'Bold' : 'Regular'};
          n.fontSize = item.s;
          n.letterSpacing = {unit:'PERCENT',value:-3};
          n.lineHeight = {unit:'PERCENT',value:135};
          n.characters = item.value;
          const end = 1200;
          if (n.width > end - item.x) n.fontSize = Math.floor(item.s * (end - item.x) / n.width);
        } else {
          n.resize(item.w, item.h);
        }
        n.x = item.x;
        n.y = item.y;
        n.fills = [{type:'SOLID', color:figma.util.rgb(item.color)}];
      }
    }
    painted.forEach(n => n.visible = true);
    page.selection = frames;
    figma.viewport.scrollAndZoomIntoView(frames);
  } catch (err) {
    painted.forEach(n => n.remove());
    throw err;
  }
}
if (typeof figma !== 'undefined') {
  replaceTemplates().then(() => figma.closePlugin('두 프레임을 적용했습니다. 기존 본문은 새 레이어 아래 보존했습니다.'))
    .catch(err => figma.closePlugin(err.message));
} else if (typeof module !== 'undefined') {
  module.exports = slides;
}
