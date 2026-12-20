/*
 * 이삿날 (Moving Day) — rule base
 *
 * Every rule carries the statute or official guidance it was derived from and
 * a link to the official page. Deadlines are computed in code, never by an LLM.
 *
 * Works as a browser global (window.MovingDayRules) and as a CommonJS module
 * (for the Node test suite).
 */
(function (root, factory) {
  var api = factory();
  if (typeof module === 'object' && module.exports) {
    module.exports = api;
  }
  root.MovingDayRules = api;
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  var DAY = 24 * 60 * 60 * 1000;

  var CATEGORY_LABEL = {
    required: '필수',
    lease: '임대차',
    life: '생활',
    optional: '선택'
  };

  // region groups that require the housing lease report (주택임대차 신고)
  var LEASE_REPORT_REGIONS = ['seoul', 'gyeonggi', 'incheon', 'busan', 'daegu', 'gwangju', 'daejeon', 'ulsan', 'sejong', 'jeju'];

  var REGION_LABEL = {
    seoul: '서울특별시',
    gyeonggi: '경기도',
    incheon: '인천광역시',
    busan: '부산광역시',
    daegu: '대구광역시',
    gwangju: '광주광역시',
    daejeon: '대전광역시',
    ulsan: '울산광역시',
    sejong: '세종특별자치시',
    jeju: '제주특별자치도(제주시·서귀포시)',
    other: '그 외 지역(군 단위 등)'
  };

  var HOUSING_LABEL = {
    jeonse: '전세',
    monthly: '월세',
    own: '매매·자가',
    other: '기타(가족·기숙사 등)'
  };

  var LINKS = {
    gov24: { label: '정부24', url: 'https://www.gov.kr/portal/main' },
    jeonip: {
      label: '정부24 전입신고 안내',
      url: 'https://www.gov.kr/mw/AA020InfoCappView.do?CappBizCD=13100000016&tp_seq=01'
    },
    jeonipLaw: {
      label: '주민등록법 제16조',
      url: 'https://www.law.go.kr/lsLinkProc.do?chrClsCd=010202&joNo=001600000'
    },
    iros: { label: '인터넷등기소(확정일자)', url: 'https://www.iros.go.kr' },
    rtms: { label: '부동산거래관리시스템(주택임대차 신고)', url: 'https://rtms.molit.go.kr/main/serviceInfo.do' },
    epost: { label: '인터넷우체국(주거이전 우편물 전송)', url: 'https://www.epost.go.kr' },
    car365: { label: '자동차365 변경등록', url: 'https://www.car365.go.kr' },
    carLaw: { label: '자동차등록령 제22조', url: 'https://www.law.go.kr/lsLinkCommonInfo.do?chrClsCd=010202&lsJoLnkSeq=1033476699' },
    safedriving: { label: '안전운전 통합민원(운전면허)', url: 'https://www.safedriving.or.kr' },
    nhis: { label: '국민건강보험공단', url: 'https://www.nhis.or.kr' },
    nps: { label: '국민연금공단', url: 'https://www.nps.or.kr' },
    kepco: { label: '한전 사이버지점', url: 'https://cyber.kepco.co.kr' },
    citygas: { label: '한국도시가스협회', url: 'https://www.citygas.or.kr' },
    animal: { label: '국가동물보호정보시스템', url: 'https://www.animal.go.kr' },
    khug: { label: 'HUG 주택도시보증공사', url: 'https://www.khug.or.kr' },
    hometax: { label: '국세청 홈택스', url: 'https://www.hometax.go.kr' },
    wetax: { label: '지방세 위택스', url: 'https://www.wetax.go.kr' },
    easylaw: { label: '찾기 쉬운 생활법령정보(이사)', url: 'https://www.easylaw.go.kr' }
  };

  /*
   * Rule shape
   *   id, title, category, summary, deadlineText, basis, tip, penalty
   *   docs: string[]
   *   links: {label, url}[]
   *   apply(input): boolean | 'check'
   *   due(input): { date: 'YYYY-MM-DD' | null, approx?: boolean, note?: string }
   *   window?(input): { start?: 'YYYY-MM-DD' }  (optional window for .ics / display)
   */
  var RULES = [
    {
      id: 'jeip',
      title: '전입신고',
      category: 'required',
      summary: '새 주소로 주민등록을 옮기는 신고. 이사 행정의 출발점이에요.',
      deadlineText: '전입한 날부터 14일 이내',
      basis: '주민등록법 제16조',
      docs: ['신분증', '임대차계약서(있으면 함께 제출)'],
      penalty: '지연 시 5만원 이하 과태료 (지연 기간별 5천원~5만원)',
      tip: '전입신고표에 "우편물 전송"과 "자동차 사용본거지 변경"을 함께 신청할 수 있어요. 임대차계약서를 같이 내면 확정일자와 주택임대차 신고가 한 번에 처리(의제)될 수 있어요.',
      links: [LINKS.jeonip, LINKS.jeonipLaw],
      apply: function () { return true; },
      due: function (input) { return { date: addDays(input.moveDate, 14) }; },
      reminders: [3, 0]
    },
    {
      id: 'jeipse',
      title: '전입세대 열람으로 주소 확인',
      category: 'lease',
      summary: '이사 갈 집에 다른 세대가 등록돼 있는지 미리 확인해 두세요.',
      deadlineText: '잔금·입주 전에 확인 권장',
      basis: '주민등록법 제29조의2(전입세대 열람)',
      docs: ['신분증', '임대차계약서 또는 계약 예정 주소'],
      penalty: null,
      tip: '계약 전·잔금 전에 열람해 두면 이중 계약이나 미신고 세대 문제를 줄일 수 있어요.',
      links: [LINKS.gov24],
      apply: function (input) { return isRenter(input); },
      due: function (input) { return { date: addDays(input.moveDate, 0), approx: true, note: '입주 전까지' }; }
    },
    {
      id: 'hwakjeong',
      title: '확정일자 받기',
      category: 'lease',
      summary: '임대차계약서에 확정일자를 받아 두면 보증금을 지키는 힘이 커져요.',
      deadlineText: '전입신고와 같은 날(가능한 빨리)',
      basis: '주택임대차보호법 제3조의2(임차권등기·우선변제권)',
      docs: ['임대차계약서 원본', '신분증'],
      penalty: null,
      tip: '전입신고와 확정일자를 함께 갖추면 그 다음 날 0시부터 대항력이 생겨요. 주민센터에서 전입신고할 때 계약서를 함께 내면 확정일자까지 한 번에 받을 수 있어요.',
      links: [LINKS.iros],
      apply: function (input) { return isRenter(input); },
      due: function (input) { return { date: addDays(input.moveDate, 1), approx: true, note: '전입신고와 함께' }; },
      reminders: [0]
    },
    {
      id: 'leasereport',
      title: '주택임대차 신고',
      category: 'lease',
      summary: '보증금 6천만원 초과 또는 월세 30만원 초과 계약은 30일 안에 신고해야 해요.',
      deadlineText: '계약 체결일부터 30일 이내',
      basis: '주택임대차보호법 제6조의2(계약의 신고), 2025-06-01 계약분부터 과태료 부과',
      docs: ['임대차계약서 사본', '신분증'],
      penalty: '2025-06-01 이후 계약부터 미신고·지연신고 최대 30만원, 거짓 신고 100만원 이하 과태료',
      tip: '임대인·임차인 공동 신고가 원칙이지만 계약서를 첨부하면 임차인 단독 신고도 가능해요. 전입신고 때 계약서를 함께 제출하면 신고한 것으로 봐 주고 확정일자도 받을 수 있어요. 확정일자만 신청하고 신고를 안 하면 과태료 대상이에요.',
      links: [LINKS.rtms],
      apply: function (input) {
        if (!isRenter(input)) return false;
        if (input.region && LEASE_REPORT_REGIONS.indexOf(input.region) === -1) return false;
        if (input.deposit == null && input.monthlyRent == null) return 'check';
        return (input.deposit != null && input.deposit > 6000) || (input.monthlyRent != null && input.monthlyRent > 30);
      },
      due: function (input) {
        if (input.contractDate) return { date: addDays(input.contractDate, 30) };
        return { date: addDays(input.moveDate, 30), approx: true, note: '계약일을 입력하면 정확히 계산돼요' };
      },
      reminders: [3, 0]
    },
    {
      id: 'mail',
      title: '우편물 전송 신청',
      category: 'life',
      summary: '이전 주소로 오는 우편물을 새 주소로 전송해 달라고 신청해요.',
      deadlineText: '이사 전후 아무 때나 (전입신고 때 함께 신청 가능)',
      basis: '우편법 제31조의2(주거이전 우편물의 전송)',
      docs: ['신분증', '이전·새 주소'],
      penalty: null,
      tip: '전입신고서에 전송 신청 칸이 있어요. 인터넷우체국에서도 신청할 수 있어요.',
      links: [LINKS.epost],
      apply: function () { return true; },
      due: function (input) { return { date: addDays(input.moveDate, 30), approx: true, note: '이사 후 1개월 안에 신청해 두면 좋아요' }; }
    },
    {
      id: 'car',
      title: '자동차 사용본거지 변경',
      category: 'life',
      summary: '주민등록지가 차량 사용본거지면 전입신고로 갈음돼요. 아니면 30일 안에 변경등록.',
      deadlineText: '변경 사유가 생긴 날부터 30일 이내',
      basis: '자동차관리법 제11조, 자동차등록령 제22조',
      docs: ['자동차 변경등록 신청서', '신분증(온라인은 간편인증)'],
      penalty: '미신고 시 최대 30만원(지연 175일 이상), 법정 상한 50만원 이하 과태료',
      tip: '주민등록지가 사용본거지인 개인 차량은 전입신고를 하면 변경등록을 신청한 것으로 봐요. 다른 시·도로 옮기면서 지역번호판(관할청 기호)을 쓰는 경우 등은 별도로 변경등록을 해야 해요.',
      links: [LINKS.car365, LINKS.carLaw],
      apply: function (input) { return !!input.hasCar; },
      due: function (input) { return { date: addDays(input.moveDate, 30) }; },
      reminders: [3, 0]
    },
    {
      id: 'license',
      title: '운전면허증 주소 변경',
      category: 'life',
      summary: '면허증 주소를 새 주소로 바꿔 두면 면허 관련 우편을 놓치지 않아요.',
      deadlineText: '법정 기한은 없지만 이사 후 가까운 시일 내',
      basis: '도로교통법 시행규칙 별지 제55호서식 유의사항(주소 변경 안내)',
      docs: ['운전면허증', '신분증'],
      penalty: null,
      tip: '법으로 정해진 기한·과태료 조문은 없지만, 주소가 다르면 면허 통지서를 받지 못할 수 있어요. 경찰서·운전면허시험장·안전운전 통합민원에서 확인하세요.',
      links: [LINKS.safedriving],
      apply: function (input) { return !!input.hasCar; },
      due: function () { return { date: null }; }
    },
    {
      id: 'health',
      title: '건강보험 주소·자격 확인',
      category: 'life',
      summary: '건강보험 고지서와 피부양자·자격 정보가 새 주소로 제대로 가는지 확인해요.',
      deadlineText: '이사 후 확인 (고지서 수령지 확인)',
      basis: '국민건강보험법(주소 변경·송달지)',
      docs: ['신분증'],
      penalty: null,
      tip: '직장가입자는 회사에 주소를 따로 알려야 할 수 있어요. 전입신고로 주소가 바로 바뀌지 않는 경우도 있으니 공단에 확인하세요.',
      links: [LINKS.nhis],
      apply: function () { return true; },
      due: function (input) { return { date: addDays(input.moveDate, 30), approx: true, note: '이사 후 1개월 안에 확인' }; }
    },
    {
      id: 'pension',
      title: '국민연금·고용보험 주소 변경',
      category: 'life',
      summary: '연금·고용보험 가입자 정보의 주소를 새 주소로 바꿔요.',
      deadlineText: '이사 후 확인',
      basis: '국민연금법(가입자 주소 변경)',
      docs: ['신분증'],
      penalty: null,
      tip: '국민연금공단에 전화·온라인으로 주소 변경을 신청할 수 있어요.',
      links: [LINKS.nps],
      apply: function () { return true; },
      due: function (input) { return { date: addDays(input.moveDate, 30), approx: true, note: '이사 후 1개월 안에 확인' }; }
    },
    {
      id: 'electricity',
      title: '전기요금 정산·명의변경',
      category: 'life',
      summary: '이사 전후 전기 사용량을 정산하고 계약 명의를 바꿔요.',
      deadlineText: '이사 며칠 전~이사 당일',
      basis: '한국전력공사 전기공급약관',
      docs: ['신분증', '계량기 지침'],
      penalty: null,
      tip: '이사 당일 전날·당일 계량기 지침을 사진으로 남겨 두면 정산이 쉬워요.',
      links: [LINKS.kepco],
      apply: function () { return true; },
      due: function (input) { return { date: addDays(input.moveDate, 0), approx: true, note: '이사 당일 전후' }; }
    },
    {
      id: 'gas',
      title: '도시가스 명의변경·정산',
      category: 'life',
      summary: '지역 도시가스사에 이사 당일 정산과 명의변경을 신청해요.',
      deadlineText: '이사 며칠 전~이사 당일',
      basis: '도시가스사업법·각 도시가스사 약관',
      docs: ['신분증', '가스계량기 지침'],
      penalty: null,
      tip: '거주지 도시가스사 고객센터에 이사 날짜를 알려 주면 정산 일정을 잡아 줘요.',
      links: [LINKS.citygas],
      apply: function () { return true; },
      due: function (input) { return { date: addDays(input.moveDate, 0), approx: true, note: '이사 당일 전후' }; }
    },
    {
      id: 'water',
      title: '상수도 명의변경·정산',
      category: 'life',
      summary: '거주 지자체 상수도사업본부에 명의변경과 정산을 신청해요.',
      deadlineText: '이사 전후',
      basis: '각 지자체 수도급수 조례',
      docs: ['신분증', '수도계량기 지침'],
      penalty: null,
      tip: '지자체 상수도사업본부 또는 주민센터에서 안내받을 수 있어요.',
      links: [],
      apply: function () { return true; },
      due: function (input) { return { date: addDays(input.moveDate, 7), approx: true, note: '이사 일주일 안' }; }
    },
    {
      id: 'internet',
      title: '인터넷·IPTV 이전 신청',
      category: 'life',
      summary: '가입한 통신사에 인터넷·IPTV 이사 설치를 미리 예약해요.',
      deadlineText: '이사 1~2주 전 예약 권장',
      basis: '각 통신사 이전 설치 안내',
      docs: ['가입자 정보', '새 주소'],
      penalty: null,
      tip: '이사 철에는 설치 일정이 밀릴 수 있어 미리 예약하는 게 좋아요.',
      links: [],
      apply: function () { return true; },
      due: function (input) { return { date: addDays(input.moveDate, -3), approx: true, note: '이사 3일 전까지 예약' }; }
    },
    {
      id: 'apt',
      title: '관리사무소 입주 신고',
      category: 'life',
      summary: '아파트·빌라라면 관리사무소에 입주와 주차 등록을 알려요.',
      deadlineText: '이사 당일',
      basis: '각 단지 관리규약',
      docs: ['계약서', '신분증', '차량 번호(있으면)'],
      penalty: null,
      tip: '엘리베이터 사용 예약과 주차 등록을 함께 물어보세요.',
      links: [],
      apply: function () { return true; },
      due: function (input) { return { date: addDays(input.moveDate, 0), approx: true, note: '이사 당일' }; }
    },
    {
      id: 'bulky',
      title: '대형폐기물 배출 신고',
      category: 'life',
      summary: '버릴 가구·가전은 구청·주민센터에 신고하고 스티커를 붙여 내놓아요.',
      deadlineText: '이사 전후',
      basis: '폐기물관리법·지자체 조례',
      docs: ['품목·수량', '신분증(온라인 결제)'],
      penalty: null,
      tip: '거주 지자체 누리집이나 주민센터에서 대형폐기물 스티커를 발급받아요.',
      links: [],
      apply: function () { return true; },
      due: function (input) { return { date: addDays(input.moveDate, -1), approx: true, note: '이사 전날까지' }; }
    },
    {
      id: 'school',
      title: '자녀 전학 신청',
      category: 'life',
      summary: '자녀가 있다면 새 학교로 전학을 신청해요.',
      deadlineText: '이사 후 가능한 빨리',
      basis: '초·중등교육법 시행령(전학)',
      docs: ['주민등록등본', '재학증명서 등'],
      penalty: null,
      tip: '정부24에서 온라인 전학 신청을 할 수 있어요.',
      links: [LINKS.gov24],
      apply: function (input) { return !!input.hasChild; },
      due: function (input) { return { date: addDays(input.moveDate, 14), approx: true, note: '이사 후 2주 안에' }; }
    },
    {
      id: 'pet',
      title: '반려동물 등록정보 변경',
      category: 'life',
      summary: '등록된 반려동물의 주소 변경은 30일 안에 신고해야 해요.',
      deadlineText: '주소 변경일부터 30일 이내',
      basis: '동물보호법 제15조 제2항',
      docs: ['동물등록 변경신고서', '신분증'],
      penalty: '기한 내 미신고 시 50만원 이하 과태료',
      tip: '국가동물보호정보시스템에서 온라인으로 신고하거나 관할 지자체에 제출해요.',
      links: [LINKS.animal],
      apply: function (input) { return !!input.hasPet; },
      due: function (input) { return { date: addDays(input.moveDate, 30) }; },
      reminders: [3, 0]
    },
    {
      id: 'hug',
      title: '전세보증금 반환보증 확인(HUG)',
      category: 'lease',
      summary: '전세보증금 반환보증·전세대출을 검토했다면 입주 후 조건을 확인해요.',
      deadlineText: '입주 후 전입신고·확정일자 완료 후',
      basis: '주택도시보증공사 전세보증금반환보증 약관',
      docs: ['임대차계약서', '전입신고·확정일자 확인서'],
      penalty: null,
      tip: '보증금 5% 이상 지급, 전입신고·확정일자 완료 같은 조건이 있어요. 자세한 조건은 HUG에 확인하세요.',
      links: [LINKS.khug],
      apply: function (input) { return input.housing === 'jeonse'; },
      due: function (input) { return { date: addDays(input.moveDate, 30), approx: true, note: '입주 후 1개월 안에 확인' }; }
    },
    {
      id: 'renew',
      title: '계약갱신요구권 행사',
      category: 'lease',
      summary: '임차인은 계약 만료 6개월 전부터 2개월 전까지 갱신을 요구할 수 있어요.',
      deadlineText: '계약 만료 6개월 전 ~ 2개월 전',
      basis: '주택임대차보호법 제6조의3(계약갱신 요구 등)',
      docs: ['계약서', '내용증명(문자·서면 등)'],
      penalty: null,
      tip: '기한을 넘기면 갱신을 요구할 수 없으니 만료일을 꼭 달력에 표시해 두세요.',
      links: [LINKS.easylaw],
      apply: function (input) { return isRenter(input) && !!input.leaseEndDate; },
      due: function (input) { return { date: addMonths(input.leaseEndDate, -2), note: '만료 2개월 전까지' }; },
      window: function (input) { return { start: addMonths(input.leaseEndDate, -6) }; },
      reminders: [7, 0]
    },
    {
      id: 'business',
      title: '사업자 주소 변경',
      category: 'optional',
      summary: '사업자등록 주소를 새 주소로 바꾸고 세금 고지서 수령지를 확인해요.',
      deadlineText: '이사 후 가능한 빨리',
      basis: '부가가치세법 시행령(사업자등록 변경), 지방세법',
      docs: ['사업자등록증', '임대차계약서'],
      penalty: null,
      tip: '홈택스에서 사업자등록 정정을, 위택스에서 지방세 주소를 변경할 수 있어요.',
      links: [LINKS.hometax, LINKS.wetax],
      apply: function (input) { return !!input.hasBusiness; },
      due: function (input) { return { date: addDays(input.moveDate, 14), approx: true, note: '이사 후 2주 안에' }; }
    },
    {
      id: 'idcard',
      title: '주민등록증 주소 변경',
      category: 'life',
      summary: '전입신고 후 주민등록증의 주소도 새 주소로 바꿔 두세요.',
      deadlineText: '전입신고 후',
      basis: '주민등록법(주민등록증 기재사항 변경)',
      docs: ['주민등록증', '신분증'],
      penalty: null,
      tip: '주민센터에서 주소를 바꿀 수 있어요(재발급 수수료 여부는 관할 확인).',
      links: [LINKS.gov24],
      apply: function () { return true; },
      due: function (input) { return { date: addDays(input.moveDate, 14), approx: true, note: '전입신고 후' }; }
    },
    {
      id: 'carins',
      title: '자동차보험 주소 변경',
      category: 'life',
      summary: '보험사에 새 주소를 알려 주세요. 주소에 따라 보험료가 달라질 수 있어요.',
      deadlineText: '이사 후 가능한 빨리',
      basis: '각 보험사 약관',
      docs: ['보험증권', '신분증'],
      penalty: null,
      tip: '보험사 앱·고객센터에서 변경할 수 있어요.',
      links: [],
      apply: function (input) { return !!input.hasCar; },
      due: function (input) { return { date: addDays(input.moveDate, 14), approx: true, note: '이사 후 2주 안에' }; }
    }
  ];

  // ---------------------------------------------------------------- dates ---

  function parseDate(s) {
    if (!s) return null;
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s).trim());
    if (!m) return null;
    var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
    if (d.getUTCFullYear() !== +m[1] || d.getUTCMonth() !== +m[2] - 1 || d.getUTCDate() !== +m[3]) return null;
    return d;
  }

  function fmt(d) {
    if (!d) return null;
    if (typeof d === 'string') return d;
    return d.toISOString().slice(0, 10);
  }

  function addDays(s, n) {
    var d = parseDate(s);
    if (!d) return null;
    d.setUTCDate(d.getUTCDate() + n);
    return fmt(d);
  }

  function addMonths(s, n) {
    var d = parseDate(s);
    if (!d) return null;
    var day = d.getUTCDate();
    d.setUTCDate(1);
    d.setUTCMonth(d.getUTCMonth() + n);
    var last = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 0)).getUTCDate();
    d.setUTCDate(Math.min(day, last));
    return fmt(d);
  }

  function diffDays(a, b) {
    var da = parseDate(a), db = parseDate(b);
    if (!da || !db) return null;
    return Math.round((da - db) / DAY);
  }

  function todayStr(now) {
    var d = now ? new Date(now) : new Date();
    // KST date string
    var kst = new Date(d.getTime() + 9 * 60 * 60 * 1000);
    return kst.toISOString().slice(0, 10);
  }

  // ------------------------------------------------------------- helpers ---

  function isRenter(input) {
    return input && (input.housing === 'jeonse' || input.housing === 'monthly');
  }

  function normalizeInput(raw) {
    var input = Object.assign({}, raw || {});
    input.moveDate = parseDate(input.moveDate) ? fmt(input.moveDate) : null;
    input.contractDate = parseDate(input.contractDate) ? fmt(input.contractDate) : null;
    input.leaseEndDate = parseDate(input.leaseEndDate) ? fmt(input.leaseEndDate) : null;
    if (input.deposit === '' || input.deposit == null || isNaN(Number(input.deposit))) input.deposit = null;
    else input.deposit = Number(input.deposit);
    if (input.monthlyRent === '' || input.monthlyRent == null || isNaN(Number(input.monthlyRent))) input.monthlyRent = null;
    else input.monthlyRent = Number(input.monthlyRent);
    input.hasCar = !!input.hasCar;
    input.hasPet = !!input.hasPet;
    input.hasChild = !!input.hasChild;
    input.hasBusiness = !!input.hasBusiness;
    if (!input.housing) input.housing = 'monthly';
    if (!input.region) input.region = '';
    return input;
  }

  /**
   * Build the personal timeline.
   * Returns { items: [...], counts: {...} }
   * item: { id, title, category, summary, deadlineText, basis, docs, penalty, tip, links,
   *         due: 'YYYY-MM-DD'|null, approx, note, windowStart, daysLeft, status, done }
   */
  function buildTimeline(rawInput, opts) {
    opts = opts || {};
    var input = normalizeInput(rawInput);
    var today = opts.today || todayStr();
    var done = opts.done || {};
    if (!input.moveDate) return { items: [], counts: { total: 0, done: 0, remaining: 0 } };

    var items = [];
    RULES.forEach(function (rule) {
      var applies = rule.apply(input);
      if (!applies) return;
      var dueInfo = rule.due(input) || {};
      var due = dueInfo.date || null;
      var daysLeft = due ? diffDays(due, today) : null;
      var status;
      if (done[rule.id]) status = 'done';
      else if (due === null) status = 'anytime';
      else if (daysLeft < 0) status = 'overdue';
      else if (daysLeft <= 3) status = 'urgent';
      else if (daysLeft <= 14) status = 'soon';
      else status = 'later';

      var winStart = rule.window ? rule.window(input).start : null;
      items.push({
        id: rule.id,
        title: rule.title,
        category: rule.category,
        categoryLabel: CATEGORY_LABEL[rule.category],
        summary: rule.summary,
        deadlineText: rule.deadlineText,
        basis: rule.basis,
        docs: rule.docs || [],
        penalty: rule.penalty || null,
        tip: rule.tip || null,
        links: rule.links || [],
        reminders: rule.reminders || [],
        due: due,
        approx: !!dueInfo.approx,
        note: dueInfo.note || null,
        windowStart: winStart,
        daysLeft: daysLeft,
        status: status,
        check: applies === 'check'
      });
    });

    items.sort(function (a, b) {
      if (a.due && b.due) return a.due < b.due ? -1 : a.due > b.due ? 1 : 0;
      if (a.due) return -1;
      if (b.due) return 1;
      return 0;
    });

    var doneCount = items.filter(function (i) { return i.status === 'done'; }).length;
    return {
      items: items,
      input: input,
      today: today,
      counts: { total: items.length, done: doneCount, remaining: items.length - doneCount }
    };
  }

  // ---------------------------------------------------------------- .ics ---

  function icsEscape(s) {
    return String(s || '')
      .replace(/\\/g, '\\\\')
      .replace(/;/g, '\\;')
      .replace(/,/g, '\\,')
      .replace(/\r?\n/g, '\\n');
  }

  function icsFold(line) {
    // RFC 5545: fold lines longer than 75 octets
    var out = [];
    var cur = '';
    var bytes = 0;
    for (var i = 0; i < line.length; i++) {
      var ch = line[i];
      var size = encodeURIComponent(ch).replace(/%[0-9A-F]{2}/g, 'x').length;
      if (bytes + size > 73) {
        out.push(cur);
        cur = ' ' + ch;
        bytes = 1 + size;
      } else {
        cur += ch;
        bytes += size;
      }
    }
    out.push(cur);
    return out.join('\r\n');
  }

  function buildICS(rawInput, opts) {
    opts = opts || {};
    var timeline = buildTimeline(rawInput, opts);
    var now = new Date();
    var stamp = now.toISOString().replace(/[-:]/g, '').replace(/\.\d+/, '');
    var lines = [
      'BEGIN:VCALENDAR',
      'VERSION:2.0',
      'PRODID:-//Moving Day//이삿날//KO',
      'CALSCALE:GREGORIAN',
      'METHOD:PUBLISH',
      'X-WR-CALNAME:' + icsEscape('이삿날 — 이사 행정 일정')
    ];
    timeline.items.forEach(function (item) {
      if (!item.due) return;
      var start = item.due.replace(/-/g, '');
      var end = addDays(item.due, 1).replace(/-/g, '');
      var url = item.links && item.links.length ? item.links[0].url : '';
      var desc = [item.deadlineText, item.basis, item.penalty ? '안 하면: ' + item.penalty : '', url]
        .filter(Boolean).join('\n');
      lines.push('BEGIN:VEVENT');
      lines.push('UID:' + item.id + '-movingday@amplifyapp.com');
      lines.push('DTSTAMP:' + stamp + 'Z');
      lines.push('DTSTART;VALUE=DATE:' + start);
      lines.push('DTEND;VALUE=DATE:' + end);
      lines.push('SUMMARY:' + icsEscape('[이삿날] ' + item.title + ' 마감'));
      lines.push('DESCRIPTION:' + icsEscape(desc));
      lines.push('BEGIN:VALARM');
      lines.push('ACTION:DISPLAY');
      lines.push('DESCRIPTION:' + icsEscape('[이삿날] ' + item.title + ' D-3'));
      lines.push('TRIGGER:-P3D');
      lines.push('END:VALARM');
      lines.push('END:VEVENT');
    });
    lines.push('END:VCALENDAR');
    return lines.map(icsFold).join('\r\n') + '\r\n';
  }

  // ------------------------------------------- deterministic text helper ---

  /**
   * Conservative fallback extraction used when the Bedrock endpoint is
   * unreachable. Only returns what literally appears in the text.
   */
  function heuristicExtract(text) {
    var t = String(text || '');
    var out = { contractDate: null, moveInDate: null, address: null, depositKRW: null, monthlyRentKRW: null, uncertain: [], note: 'AI 연결 없이 텍스트에서 날짜·금액을 단순 추출했습니다. 꼭 확인하세요.' };

    function findDate(labelRe) {
      var m = t.match(labelRe);
      if (!m) return null;
      var y = m[1], mo = ('0' + m[2]).slice(-2), d = ('0' + m[3]).slice(-2);
      return y + '-' + mo + '-' + d;
    }
    out.contractDate = findDate(/계약일[^0-9]{0,10}(\d{4})\s*[년.\-/]\s*(\d{1,2})\s*[월.\-/]\s*(\d{1,2})/);
    out.moveInDate = findDate(/(?:잔금일|입주일|이사일)[^0-9]{0,10}(\d{4})\s*[년.\-/]\s*(\d{1,2})\s*[월.\-/]\s*(\d{1,2})/);
    if (!out.contractDate) out.contractDate = findDate(/계약일[^0-9]{0,10}(\d{4})-(\d{2})-(\d{2})/);
    if (!out.moveInDate) out.moveInDate = findDate(/(?:잔금일|입주일|이사일)[^0-9]{0,10}(\d{4})-(\d{2})-(\d{2})/);

    var am = t.match(/(?:보증금)[^0-9]{0,10}([\d,]+)\s*(억|만원)?/);
    if (am) {
      var n = Number(am[1].replace(/,/g, ''));
      if (am[2] === '억') n = n * 10000; // 만원 단위로
      out.depositKRW = Math.round(n * 10000);
    }
    var mm = t.match(/(?:월세|차임)[^0-9]{0,10}([\d,]+)\s*만?\s*원?/);
    if (mm) out.monthlyRentKRW = Math.round(Number(mm[1].replace(/,/g, '')) * 10000);

    var addr = t.match(/(?:소재지|주소)[^:：]{0,3}[:：]?\s*([^\n]{5,80})/);
    if (addr) out.address = addr[1].trim();

    ['contractDate', 'moveInDate', 'address', 'depositKRW', 'monthlyRentKRW'].forEach(function (k) {
      if (!out[k]) out.uncertain.push(k);
    });
    return out;
  }

  /**
   * Token-overlap search over the rule base for the offline Q&A fallback.
   */
  function searchRules(question, timelineItems) {
    var q = String(question || '').toLowerCase().replace(/[^\w가-힣]+/g, ' ').trim();
    var tokens = q.split(/\s+/).filter(function (w) { return w.length >= 2; });
    if (!tokens.length) return [];
    var items = timelineItems && timelineItems.length ? timelineItems : null;
    var pool = items || RULES.map(function (r) { return { id: r.id, title: r.title, summary: r.summary, deadlineText: r.deadlineText, tip: r.tip || '', basis: r.basis, links: r.links }; });
    return pool.map(function (r) {
      var title = String(r.title || '').toLowerCase();
      var hay = [r.summary, r.deadlineText, r.tip, r.basis, r.penalty].join(' ').toLowerCase();
      var score = 0;
      tokens.forEach(function (tk) {
        var w = tk.length >= 3 ? 2 : 1;
        if (title.indexOf(tk) >= 0) score += w * 3;
        if (hay.indexOf(tk) >= 0) score += w;
      });
      return { item: r, score: score };
    }).filter(function (x) { return x.score > 0; })
      .sort(function (a, b) { return b.score - a.score; })
      .slice(0, 3)
      .map(function (x) { return x.item; });
  }

  return {
    RULES: RULES,
    CATEGORY_LABEL: CATEGORY_LABEL,
    REGION_LABEL: REGION_LABEL,
    HOUSING_LABEL: HOUSING_LABEL,
    LEASE_REPORT_REGIONS: LEASE_REPORT_REGIONS,
    parseDate: parseDate,
    addDays: addDays,
    addMonths: addMonths,
    diffDays: diffDays,
    todayStr: todayStr,
    normalizeInput: normalizeInput,
    buildTimeline: buildTimeline,
    buildICS: buildICS,
    heuristicExtract: heuristicExtract,
    searchRules: searchRules
  };
});
