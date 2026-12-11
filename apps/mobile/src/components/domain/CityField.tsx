import { cityLabel, INDIAN_CITIES } from '@goodskart/shared-types';
import { useT } from '@/i18n';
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
}: {
  label: string;
  city: string;
  state: string;
  onChange: (v: { city: string; state: string }) => void;
  error?: string;
  placeholder?: string;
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
      onChange={(v) => {
        const c = INDIAN_CITIES.find((x) => cityLabel(x) === v);
        if (c) onChange({ city: c.name, state: c.state });
      }}
    />
  );
}
