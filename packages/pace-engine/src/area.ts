/** 링크로 들어온 사람에게 보여 줄 동네 이름의 자세한 정도 */
export type AreaLevel = 'off' | 'gu' | 'dong';

/** 폰이 좌표로 찾아 준 주소 (expo-location의 LocationGeocodedAddress 중 쓰는 것만) */
export interface AreaAddress {
  region?: string | null;
  city?: string | null;
  subregion?: string | null;
  district?: string | null;
  street?: string | null;
  name?: string | null;
  formattedAddress?: string | null;
}

const SI = /^([가-힣]+?)(특별자치시|특별시|광역시|시)$/;
const GU = /^[가-힣]+[구군]$/;
const DONG = /^(?:[가-힣]+\d*동|[가-힣]+[읍면]|[가-힣]+\d*가)$/;

/**
 * 주소 → "강남구 역삼동". 길 이름, 번지, 건물 이름은 절대 넣지 않는다.
 * 폰마다 구와 동이 들어 있는 칸이 달라서, 칸이 아니라 '구', '동' 같은 끝 글자로 찾는다.
 */
export function areaName(a: AreaAddress, level: AreaLevel): string | null {
  if (level === 'off') return null;
  const full = words(a.formattedAddress);
  const fields = [a.region, a.city, a.subregion, a.district].flatMap(words);
  if (![...fields, ...full].some((w) => /[가-힣]/.test(w))) {
    // 한국어 주소가 아니면 도시, 동네 칸을 그대로 쓴다
    const city = a.city || a.subregion || a.region || null;
    return level === 'dong' && a.district && a.district !== city ? [a.district, city].filter(Boolean).join(', ') : city;
  }
  const all = [...fields, ...full];
  const si = all.find((w) => SI.test(w));
  const gu = all.find((w) => GU.test(w));
  const big = si && /(특별|광역)/.test(si) ? si.replace(SI, '$1') : si;
  const wide = [big, gu].filter(Boolean).join(' ') || null;
  if (level === 'gu') return wide;
  // 전체 주소에서는 구·군·시 바로 다음 낱말만 본다 (뒤쪽의 아파트 '101동' 같은 것을 피하려고)
  const next = full[full.findIndex((w) => w === (gu ?? si)) + 1];
  const dong = fields.find((w) => DONG.test(w))
    ?? (next && DONG.test(next) ? next : undefined)
    ?? [a.name, a.street].map((s) => words(s)[0]).find((w) => w && DONG.test(w) && w.endsWith('동'));
  return dong ? [gu ?? big, dong].filter(Boolean).join(' ') : wide;
}

function words(s: string | null | undefined): string[] {
  return (s ?? '').split(/[\s,]+/).filter(Boolean);
}
