import { Image } from 'react-native';

const ON_LIGHT = require('../../../assets/images/logo-on-light.png');
const ON_DARK = require('../../../assets/images/logo-on-dark.png');
/** Width to height of the logo artwork (1234 x 161). */
const RATIO = 1234 / 161;

/** Apna Vahaan logo: truck and name as one picture. `onDark`: white name and cab, for navy backgrounds. */
export function Logo({ height = 24, onDark }: { height?: number; onDark?: boolean }) {
  return (
    <Image
      source={onDark ? ON_DARK : ON_LIGHT}
      style={{ height, width: Math.round(height * RATIO) }}
      resizeMode="contain"
      accessibilityRole="image"
      accessibilityLabel="Apna Vahaan"
    />
  );
}
