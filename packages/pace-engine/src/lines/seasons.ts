import type { LinePack } from './types';

/**
 * 시즌 대사 팩. 새 시즌 = 아래 배열 맨 뒤에 팩 하나 추가.
 *
 *   {
 *     id: 's2027-spring', name: '2027 봄', from: '2027-03-01', to: '2027-05-31',
 *     lines: { roast: { gear_easy: ['벚꽃 구경하는 속도로 가자.'], slow_warn: ['...'] } },
 *   }
 *
 * - 말투와 순간은 필요한 것만 채우면 된다. 순간 이름은 lines/types.ts의 MOMENTS.
 * - 기간 안에는 기본 대사와 섞여 나오고, 아직 안 쓴 시즌 대사가 절반쯤 먼저 나온다.
 * - 추가한 뒤 `npm run voice-script`를 돌리면 그 시즌만의 녹음 대본이 따로 생긴다.
 */
export const SEASON_PACKS: LinePack[] = [];
