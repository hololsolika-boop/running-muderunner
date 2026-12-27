import { tr } from '@/lib/lang';
import { Segmented } from '@/components/ui';
import type { Gender } from '@/lib/storage';

/** 성별 고르기. 안 밝혀도 된다 (안 밝히면 저장하지 않는다) */
export function GenderPicker({ value, onChange }: { value: Gender | undefined; onChange: (g: Gender | undefined) => void }) {
  return (
    <Segmented<Gender | 'none'>
      value={value ?? 'none'}
      onChange={(g) => onChange(g === 'none' ? undefined : g)}
      options={[{ value: 'm', label: tr('남자', "Male") }, { value: 'f', label: tr('여자', "Female") }, { value: 'none', label: tr('안 밝힘', "Rather not say") }]}
    />
  );
}
