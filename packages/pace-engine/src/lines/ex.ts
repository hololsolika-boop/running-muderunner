import { tr } from '../lang';
import type { Gear, Voice } from '../types';
import { EX_GEAR_EN, EX_STAGED_EN, EXF_EN, EXM_EN } from './en/ex';
import type { LinePack, Moment, VoiceLines } from './types';

/**
 * 전 애인 모드 (전남친·전여친). 원본 대본: “전 애인 모드 대본 2차: 끝까지 멸시” + “룰렛 상황 대사”.
 * 놀리는 건 페이스, 끈기, 연애 때 모습뿐. 외모·몸무게·나이·지역은 안 건드린다.
 * 심박 경고는 연기 없이 진지하게, 늘 기기 음성으로 읽는다.
 * 둘 다 미리 뽑은 AI 음성(scripts/voice)으로 말한다. 대사를 고치면 음성도 다시 뽑아야 한다.
 */
export type ExVoice = Extract<Voice, 'exm' | 'exf'>;
export const isExVoice = (v: Voice): v is ExVoice => v === 'exm' || v === 'exf';

const HR = ['심박이 너무 높아요. 속도를 줄이고 걸으세요.', '어지럽거나 가슴이 아프면 바로 멈추세요.'];

const EXM_SHORT = ['역시.', '또 시작이네.', '거봐.', '그럼 그렇지.', '기어가냐?', '내가 뭐랬어.'];
const EXM_SEVERE = ['또 시작이네.', '거봐.', '기어가냐?'];
const EXM_CLOSING = ['이제야?', '하는 척은.', '어쭈.'];
const EXM_SLOWOVER = ['아예 눕지 그래.', '중간이 없지.', '또 극단이네.'];
const EXM_FAST = ['천천히 가. 처음에만 불타는 거, 나한테 한 번 했으면 됐잖아.', '그 속도로 끝까지? 너 그런 거 못 해. 늦춰.', '멋있어 보일 줄 알았지? 아니야. 속도 줄여.'];
const EXM_FASTSHORT = ['줄여.', '오버하지 마.', '티 낸다. 늦춰.'];
const EXM_FASTSEVERE = ['야, 줄여.', '너 그거 못 버텨.', '당장 늦춰.'];
const EXM_FASTCLOSING = ['말은 듣네.', '조금 더 줄여.', '그래, 그쯤.'];
const EXM_FASTOVER = ['이제 또 너무 갔네.', '적당히를 몰라.', '넌 늘 극단이야.'];
const EXM_COOL = ['끝나 가네. 천천히 걸어. 배웅은 안 해.'];
const EXM_COUNTDOWN = ['곧 바뀐다. 또 핑계 댈 거지?', '바뀐다. 구경할게.'];
const EXM_START = ['뛴다고? 네가? 그래, 뭐. 며칠 가나 보자.', '운동화는 또 샀네. 이번엔 몇 번 신고 버리게.', '어, 해 봐. 나 오늘 할 것도 없는데 잘됐다. 구경이나 하게.', '너 나한테도 그랬잖아. 이번엔 진짜 다르다고.', '시작은 잘하지, 넌. 시작만.'];
const EXM_WARM = ['몸부터 풀어. 너 시작만 요란하잖아.'];
const EXM_HILLUP = ['오르막이네. 여기서 네 본모습 나오지.', '느려져도 돼. 어차피 그럴 거였잖아.'];
const EXM_HILLTOP = ['올라왔네. 생색낼 거지?', '이거 하나 넘고 뿌듯해하기는.'];
const EXM_HILLDOWN = ['내리막이야. 네가 제일 잘하는 거.', '내려간다고 신내지 마.'];
const EXM_HALF = ['반 왔다. 너 반까진 잘해. 항상 반까지만.', '반 남았어. 그만둘 거면 지금이 제일 덜 창피해.'];
const EXM_ADJUSTED = ['목표 낮춰 줄게. 너한테 큰 기대 안 해.', '내가 맞춰 줘야지. 늘 그랬듯이.'];
const EXM_GOOD = ['끝까지 했네? 그래, 너도 살면서 한 번은 있어야지.', '다 뛰었다고 연락하지 마. 축하 안 해.'];
const EXM_MID = ['반은 지켰네. 넌 참 뭐든 반이다.'];
const EXM_HARD = ['오늘 건 못 본 걸로 해 줄게. 나도 눈은 있어서.'];

const EXM: VoiceLines = {
  slow_mild: EXM_SHORT,
  slow_medium: EXM_SHORT,
  slow_severe: EXM_SEVERE,
  slow_closing: EXM_CLOSING,
  slow_overshoot: EXM_SLOWOVER,
  fast_warn: EXM_FAST,
  fast_warn_easy: EXM_FAST,
  fast_warn_warmup: EXM_FAST,
  fast_mild: EXM_FASTSHORT,
  fast_medium: EXM_FASTSHORT,
  fast_severe: EXM_FASTSEVERE,
  fast_closing: EXM_FASTCLOSING,
  fast_overshoot: EXM_FASTOVER,
  chaos_cooldown: EXM_COOL,
  start_cooldown: EXM_COOL,
  countdown: EXM_COUNTDOWN,
  chaos_warmup: EXM_START,
  start_warmup: EXM_START,
  start_build: EXM_WARM,
  start_steady: EXM_WARM,
  start_work: EXM_COUNTDOWN,
  start_jog: EXM_COOL,
  hill_up: EXM_HILLUP,
  hill_top: EXM_HILLTOP,
  hill_down: EXM_HILLDOWN,
  halfway: EXM_HALF,
  adjusted: EXM_ADJUSTED,
  finish_good: EXM_GOOD,
  finish_mid: EXM_MID,
  finish_hard: EXM_HARD,
  gear_crawl: [
    '이불 속에서 우리 사진 보는 중이지? 천천히 넘겨.',
    '됐다, 쉬어. 나도 숨 좀 돌리자. 너 때문은 아니고.',
    '잠깐, 전화 왔다. 어, 자기야. 아니, 별거 아니야.',
    '걸어가도 돼. 도망칠 생각은 없나 보네.',
  ],
  gear_easy: [
    '네 친구한테 연락 왔어. 내 얘기 3시간째라며. 수다 떨 속도로 가.',
    '편하게 뛰어. 넌 어차피 멀리 못 가.',
    '네가 만들어 준 플레이리스트, 새 여자 친구가 좋아하더라.',
    '숨 고르고 있어. 할 얘기 남았으니까.',
  ],
  gear_cruise: [
    '팔로워 0명짜리가 내 스토리 봤던데. 너지? 티 안 나게 일정하게 가.',
    '발소리 들리지? 긴장 좀 해.',
    '뒤돌아보네. 아직 나 좋아하냐?',
    '적당히 떨어져서 갈게. 원래 우리 사이처럼.',
  ],
  gear_tempo: [
    '이거 내 욕 캡처지? 친구한테 보낼 걸 나한테 보냈네. 수습해.',
    '내 충전기 언제 줄 거야. 지금 받으러 간다.',
    '나 봤지? 못 본 척하지 말고 뛰어.',
    '너 그 표정 오랜만이다. 더 올려.',
  ],
  gear_fast: [
    '새벽 2시에 자니? 읽기 전에 지워야지.',
    '야, 잠깐 얘기 좀 해. 왜 뛰어?',
    '나 이제 진짜 뛴다. 넌 원래 도망 잘 치잖아.',
    '네가 보낸 장문 톡, 지금 소리 내서 읽어 줄까?',
  ],
  gear_sprint: [
    '야. 너 방금 내 3년 전 사진에 좋아요 눌렀다? 뛰어.',
    '바로 뒤다.',
    '잡히면 다시 사귀는 거다. 뛰어.',
    '네 이름 부른다. 동네 사람들 다 듣게.',
  ],
  start_free: EXM_START,
  hr_high: HR,
  hello_dawn: EXM_START,
  hello_morning: EXM_START,
  hello_day: EXM_START,
  hello_evening: EXM_START,
  hello_night: EXM_START,
  hello_late: EXM_START,
  friend_p3: ['누가 눌렀네. 3분. 울지 말고 뛰어.'],
  friend_p4: ['4분이래. 네가 되겠어?'],
  friend_p5: ['5분. 진심인 척 잘하잖아.'],
  friend_p6: ['6분. 이 정도는 하겠지.'],
  friend_p7: ['7분. 봐주는 사람이 다 있네.'],
  friend_p12: ['12분. 기어. 그건 네 전공이지.'],
};

const EXF_SHORT = ['역시.', '또?', '그게 다야?', '봐, 이거야.', '안 놀라워.', '여전하네.'];
const EXF_SEVERE = ['그게 다야?', '봐, 이거야.', '여전하네.'];
const EXF_CLOSING = ['이제 와서?', '그래서?', '뭐, 조금.'];
const EXF_SLOWOVER = ['아주 멈추지.', '중간이 없구나.', '극과 극이네.'];
const EXF_FAST = ['처음만 뜨거운 거, 나 그거 제일 싫었어. 줄여.', '급하게 굴지 마. 그러다 망친 거 기억 안 나?', '그러다 금방 퍼져. 내가 너 퍼지는 거 한두 번 봤어?'];
const EXF_FASTSHORT = ['줄여.', '티 나.', '그만 나대.'];
const EXF_FASTSEVERE = ['줄이라고.', '곧 퍼져.', '지금 늦춰.'];
const EXF_FASTCLOSING = ['이제 듣네.', '더 줄여.', '응, 그쯤.'];
const EXF_FASTOVER = ['너무 줄였어.', '적당히가 없네.', '또 극단이지.'];
const EXF_COOL = ['이제 걸어. 끝난 건 끝난 거야.'];
const EXF_COUNTDOWN = ['곧 바뀌어. 못 할 것 같지만.', '바뀐다. 표정 관리해.'];
const EXF_START = ['운동? 네가? …아, 진심이었구나. 미안.', '누구 보라고 하는 거면 그만둬. 아무도 안 봐.', '프사 바꿀 때 됐나 보다.', '해 봐. 네 작심삼일, 난 요일까지 맞혀.', '나 잊으려고 뛰는 거야? 난 너 잊는 데 하루 걸렸는데.'];
const EXF_WARM = ['풀고 시작해. 너 다치면 누가 와 주는데.'];
const EXF_HILLUP = ['오르막이네. 넌 힘들면 제일 먼저 사람을 놓더라.', '천천히 가. 빨리 가라고 해도 못 가잖아.'];
const EXF_HILLTOP = ['올라왔네. 그래서?', '박수 기다리지 마.'];
const EXF_HILLDOWN = ['내리막이야. 너한테 익숙한 방향.', '내려가는 건 안 가르쳐 줘도 되지.'];
const EXF_HALF = ['반이야. 너 늘 여기서 핑계 찾았어. 골라 봐.', '반 남았어. 난 못 한다에 걸게.'];
const EXF_ADJUSTED = ['목표 낮출게. 네 말은 원래 반만 믿었어.', '낮춰 줄게. 기대한 적 없어.'];
const EXF_GOOD = ['다 했네. 근데 그걸 왜 내가 알아야 해?', '축하해. 남들 다 하는 거, 이제 하나 했네.'];
const EXF_MID = ['반은 지켰네. 나한테 한 약속보단 높다.'];
const EXF_HARD = ['오늘 건 비밀로 해 줄게. 내가 창피해서.'];

const EXF: VoiceLines = {
  slow_mild: EXF_SHORT,
  slow_medium: EXF_SHORT,
  slow_severe: EXF_SEVERE,
  slow_closing: EXF_CLOSING,
  slow_overshoot: EXF_SLOWOVER,
  fast_warn: EXF_FAST,
  fast_warn_easy: EXF_FAST,
  fast_warn_warmup: EXF_FAST,
  fast_mild: EXF_FASTSHORT,
  fast_medium: EXF_FASTSHORT,
  fast_severe: EXF_FASTSEVERE,
  fast_closing: EXF_FASTCLOSING,
  fast_overshoot: EXF_FASTOVER,
  chaos_cooldown: EXF_COOL,
  start_cooldown: EXF_COOL,
  countdown: EXF_COUNTDOWN,
  chaos_warmup: EXF_START,
  start_warmup: EXF_START,
  start_build: EXF_WARM,
  start_steady: EXF_WARM,
  start_work: EXF_COUNTDOWN,
  start_jog: EXF_COOL,
  hill_up: EXF_HILLUP,
  hill_top: EXF_HILLTOP,
  hill_down: EXF_HILLDOWN,
  halfway: EXF_HALF,
  adjusted: EXF_ADJUSTED,
  finish_good: EXF_GOOD,
  finish_mid: EXF_MID,
  finish_hard: EXF_HARD,
  gear_crawl: [
    '불 끄고 옛날 사진 보는 거 다 알아. 천천히 봐.',
    '됐어, 안 쫓아가. 걷든 말든.',
    '나 신발 끈 풀렸어. 지금이 기회인데, 그것도 못 하지?',
    '잠깐, 전화 왔다. 응, 자기야. 나 지금 운동 중.',
  ],
  gear_easy: [
    '네 친구 표정 봤어. 내 얘기 3시간째지? 수다 속도로 가.',
    '편하게 가. 어차피 금방 따라잡으니까.',
    '뛰면서 네 인스타 보는 중이야. 볼 게 없어서 금방 끝나겠다.',
    '숨 좀 골라. 할 말 많으니까.',
  ],
  gear_cruise: [
    '팔로워 0명 계정이 1분 만에 봤더라. 너네. 티 내지 말고 가.',
    '발소리 들려? 나 아니야. 아직은.',
    '이 정도는 뛰어야 쫓아가는 맛이 있지.',
    '뒤돌아보지 마. 돌아보면 진 거야.',
  ],
  gear_tempo: [
    '이거 내 얘기네. 나한테 보낸 거 맞아? 수습해 봐.',
    '나 보여? 그럼 올려야지.',
    '빌려 간 후드티, 오늘 받으러 왔어.',
    '우리 엄마가 네 안부 묻더라. 대답은 하고 가.',
  ],
  gear_fast: [
    '자니, 라고 왔네. 새벽 2시에. 지울 거면 빨리 해.',
    '나 뛰기 시작했어. 너도 뛰는 게 좋을걸.',
    '얘기 좀 해. 왜 도망가? 찔리는 거 있어?',
    '네가 읽고 씹은 톡, 지금 읽어 줄게. 큰 소리로.',
  ],
  gear_sprint: [
    '3년 전 사진에 좋아요 떴는데. 실수지? 뛰어 봐.',
    '바로 뒤야.',
    '잡히면 재회야. 뛰어.',
    '네 이름 크게 부른다. 셋 셀게. 셋.',
  ],
  start_free: EXF_START,
  hr_high: HR,
  hello_dawn: EXF_START,
  hello_morning: EXF_START,
  hello_day: EXF_START,
  hello_evening: EXF_START,
  hello_night: EXF_START,
  hello_late: EXF_START,
  friend_p3: ['3분이래. 누가 너 싫어하나 봐.'],
  friend_p4: ['4분. 해 보든가.'],
  friend_p5: ['5분. 진심은 네가 제일 못 하는 건데.'],
  friend_p6: ['6분. 평범하게라도 해.'],
  friend_p7: ['7분. 누가 봐줬네.'],
  friend_p12: ['12분. 기어가. 어울려.'],
};

export const EX_PACK: LinePack = { id: 'ex', name: '전 애인', lines: tr({ exm: EXM, exf: EXF }, { exm: EXM_EN, exf: EXF_EN }) };

/** 뛴 만큼 더 잔인해지는 말: 비웃음 → 들추기 → 확인 사살 */
type Staged = readonly [readonly string[], readonly string[], readonly string[]];
export type ExGroup = 'slow' | 'back' | 'split';

export const EX_GROUP: Partial<Record<Moment, ExGroup>> = {
  slow_warn: 'slow', slow_warn_again: 'slow', back: 'back', back_from_slow: 'back',
  split_first: 'split', split_faster: 'split', split_slower: 'split', split_even: 'split',
};

const EX_STAGED_KO: Record<ExVoice, Record<ExGroup, Staged>> = {
  exm: {
    slow: [
      ['벌써야? 난 그래도 좀 더 갈 줄 알았지.', '그래, 이게 너지. 놀랍지도 않아.', '힘들면 그만둬. 너 그거 잘하잖아.', '봐 봐, 내가 뭐랬어. 아, 넌 남의 말 안 듣지.'],
      ['꼭 여기서 이러더라. 우리 때도 딱 이쯤이었지.', '또 말없이 느려지네. 답장도 그렇게 느려지더니.', '핑계 생각하는 중이지? 천천히 해. 난 이미 다 들어 본 거야.'],
      ['거의 다 와서 놓는 거, 그거 네 특기잖아. 나도 그렇게 놓쳤고.', '네가 왜 맨날 제자리인지 알겠지? 방금 그거 때문이야.', '너랑 왜 헤어졌는지 까먹을 뻔했는데, 고맙다. 바로 생각났어.'],
    ],
    back: [
      ['오, 돌아왔네. 이번엔 몇 분짜리야?', '한 번 맞춘 거 가지고 뿌듯해하지 마. 다 보여.'],
      ['할 줄 아네. 그럼 그동안은 그냥 안 한 거였구나.', '혼나야 하는 거, 여전하다.'],
      ['그래, 지금은 맞아. 지금은.', '잘하는데? 이상하다. 너답지 않아서 좀 불안해.'],
    ],
    split: [
      ['편의점 갈 때도 그만큼은 걷잖아.'],
      ['나랑 약속하면 맨날 늦더니, 오늘은 웬일이래.', '그렇게 뛴다고 나 안 돌아와. 알지?'],
      ['계속 가네. 아, 이제 기다려 주는 사람도 없어서 그렇구나.'],
    ],
  },
  exf: {
    slow: [
      ['응. 그럴 줄 알았어.', '말은 늘 잘했지, 너.', '다음에 하겠지. 넌 뭐든 다음에니까.', '실망 안 해. 그것도 기대가 있어야 하는 거라.'],
      ['이 느낌 알아. 이제 변명 나올 차례지.', '힘들어? 너랑 만난 사람도 있는데.', '그때도 이랬어. 조용히 느려지다가, 없어지는 거.'],
      ['끝이 보이니까 놓네. 넌 잘될 것 같으면 꼭 그러더라.', '친구들이 너 요즘 어떠냐고 물으면, 그대로라고 할게.', '헤어지길 잘했다는 생각, 오늘만 세 번째야.'],
    ],
    back: [
      ['한 번 반짝하는 건 잘하지.', '칭찬 기다려? 계속 기다려.'],
      ['하면 되네. 안 한 거였네. 그게 더 별로야.', '지금 좀 달라 보일 것 같지? 아니야.'],
      ['맞췄네, 늦게라도. 넌 늘 늦게라도지.', '이걸 이제 하네. 나랑 상관없어진 다음에.'],
    ],
    split: [
      ['나 데려다주기 귀찮다던 그 거리야.'],
      ['빠르네. 내 톡엔 이틀 걸리더니.', '누가 보면 운동하는 사람인 줄 알겠다.'],
      ['아직도 가? 눈치 없는 건 여전하네.'],
    ],
  },
};

export const EX_STAGED = tr(EX_STAGED_KO, EX_STAGED_EN);

/**
 * 위 gear_*의 첫 줄에 이어지는 이야기. 첫 줄이 나온 구간에서만 쓴다 (LinePicker.story).
 * 그 기어에서 처음 흔들렸을 때·처음 다시 맞췄을 때 한 번씩
 */
const EX_GEAR_KO: Record<ExVoice, Record<Gear, { slow: string; back: string }>> = {
  exm: {
    crawl: { slow: '급하게 넘기다 좋아요 누른다.', back: '다 봤으면 지워. 못 지우지? 알아.' },
    easy: { slow: '숨차면 내 얘기 못 하잖아.', back: '다 했어? 난 네 얘기 3초도 안 하는데.' },
    cruise: { slow: '너무 티 난다. 프로필 눌러 본다.', back: '안 들킨 것 같지? 알면서 놔둔 거야.' },
    tempo: { slow: '1 사라진다.', back: '지웠네. 나 저장 빠른 거 알지?' },
    fast: { slow: '1 없어지기 직전이다.', back: '지웠네. 삭제된 메시지입니다, 는 남았고.' },
    sprint: { slow: '알림 떴다. 지금 폰 집는다.', back: '취소했네. 근데 나 이미 봤어.' },
  },
  exf: {
    crawl: { slow: '빨리 넘겨도 안 없어져.', back: '다 봤네. 난 그 폴더 이름도 몰라.' },
    easy: { slow: '흥분하지 마. 또 울겠다.', back: '다 말했어? 난 네 이름 까먹을 뻔했는데.' },
    cruise: { slow: '너 들킨다.', back: '조용히 잘 봤네. 보라고 올린 거야.' },
    tempo: { slow: '확대해서 보는 중.', back: '지웠네. 이미 저장했어.' },
    fast: { slow: '나 폰 들었어.', back: '지웠네. 미리보기로 다 봤어.' },
    sprint: { slow: '늦어. 캡처하는 중.', back: '취소했네. 알림은 안 취소되더라.' },
  },
};
export const EX_GEAR = tr(EX_GEAR_KO, EX_GEAR_EN);
