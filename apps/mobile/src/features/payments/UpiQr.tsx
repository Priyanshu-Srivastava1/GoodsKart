import qrcode from 'qrcode-generator';
import { useMemo } from 'react';
import { Image, StyleSheet, View } from 'react-native';
import { colors, radius, space } from '@/theme';

/** A QR on white with the quiet border scanners need. `text` is a upi:// link. */
export function UpiQr({ text, label, size = 220 }: { text: string; label: string; size?: number }) {
  const uri = useMemo(() => {
    const code = qrcode(0, 'M');
    code.addData(text);
    code.make();
    return code.createDataURL(8, 0);
  }, [text]);
  return (
    <View style={styles.box}>
      <Image source={{ uri }} style={{ width: size, height: size }} accessibilityLabel={label} />
    </View>
  );
}

const styles = StyleSheet.create({
  box: { alignSelf: 'center', padding: space.lg, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, backgroundColor: '#FFFFFF' },
});
