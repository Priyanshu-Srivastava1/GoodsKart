import { cityLabel, INDIAN_CITIES } from '@goodskart/shared-types';
import { useT } from '@/i18n';
import { View } from 'react-native';
import { colors } from '@/theme';
import { SelectField } from '../ui';

const OPTIONS = INDIAN_CITIES.map(cityLabel);

/** City picker backed by the shared city list, so every pickup/drop can be placed on the map. */
export function CityField({
  label,
  city,
  state,
  onChange,
  error,
  placeholder,
  dot,
}: {
  label: string;
  city: string;
  state: string;
  onChange: (v: { city: string; state: string }) => void;
  error?: string;
  placeholder?: string;
  /** Compact search-box look: no label above, a green (from) or red (to) route mark inside. */
  dot?: 'from' | 'to';
}) {
  const t = useT();
  const value = city ? cityLabel({ name: city, state }) : undefined;
  return (
    <SelectField
      label={label}
      value={value}
      options={OPTIONS}
      placeholder={placeholder ?? t('chooseCity')}
      error={error}
      hideLabel={!!dot}
      lead={dot ? <View style={{ width: 12, height: 12, borderRadius: dot === 'from' ? 6 : 3, borderWidth: 3, borderColor: dot === 'from' ? colors.success : colors.danger }} /> : undefined}
      onChange={(v) => {
        const c = INDIAN_CITIES.find((x) => cityLabel(x) === v);
        if (c) onChange({ city: c.name, state: c.state });
      }}
    />
  );
}
