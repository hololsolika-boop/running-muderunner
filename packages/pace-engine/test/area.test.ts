import { describe, expect, it } from 'vitest';
import { areaName } from '../src/index';

describe('링크에 보일 동네 이름', () => {
  const ios = { region: '서울특별시', city: '서울특별시', subregion: null, district: '역삼동', street: '테헤란로', name: '테헤란로 152' };
  const android = { region: '서울특별시', city: null, subregion: '강남구', district: null, street: '테헤란로', name: '152', formattedAddress: '대한민국 서울특별시 강남구 역삼동 737' };
  it('구와 동을 폰마다 다른 칸에서 찾는다', () => {
    expect(areaName(ios, 'dong')).toBe('서울 역삼동');
    expect(areaName({ ...ios, subregion: '강남구' }, 'dong')).toBe('강남구 역삼동');
    expect(areaName(android, 'dong')).toBe('강남구 역삼동');
    expect(areaName({ region: '경기도', city: '수원시 영통구', district: '이의동' }, 'dong')).toBe('영통구 이의동');
    expect(areaName({ region: '강원특별자치도', city: '평창군', district: '대관령면' }, 'dong')).toBe('평창군 대관령면');
  });
  it('구까지만 고르면 동은 안 나온다', () => {
    expect(areaName(ios, 'gu')).toBe('서울');
    expect(areaName(android, 'gu')).toBe('서울 강남구');
    expect(areaName({ region: '경기도', city: '수원시 영통구', district: '이의동' }, 'gu')).toBe('수원시 영통구');
    expect(areaName({ city: 'San Francisco', district: 'Mission District' }, 'gu')).toBe('San Francisco');
  });
  it('길 이름, 번지, 아파트 동은 안 나온다', () => {
    const road = { region: '서울특별시', subregion: '강남구', street: '삼성로 12', name: '101동', formattedAddress: '대한민국 서울특별시 강남구 삼성로 12 푸른아파트 가동' };
    expect(areaName(road, 'dong')).toBe('서울 강남구');
  });
  it('해외와 끔', () => {
    expect(areaName({ city: 'San Francisco', district: 'Mission District', street: 'Valencia St', name: '500 Valencia St' }, 'dong')).toBe('Mission District, San Francisco');
    expect(areaName({}, 'dong')).toBeNull();
    expect(areaName(android, 'off')).toBeNull();
  });
});
