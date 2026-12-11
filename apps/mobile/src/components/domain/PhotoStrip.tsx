import type { MediaFile } from '@goodskart/shared-types';
import { Image, Pressable, ScrollView, StyleSheet, View } from 'react-native';
import { api } from '@/lib/api';
import { colors, radius, space } from '@/theme';
import { Icon } from '../ui';

/** Horizontal photo strip. Local previews (uri) or server photos (signed url). */
export function PhotoStrip({ photos, onRemove, onAdd }: { photos: (MediaFile | { id: string; uri: string })[]; onRemove?: (id: string) => void; onAdd?: () => void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: space.sm }}>
      {photos.map((p) => {
        const uri = 'uri' in p ? p.uri : (api.mediaUrl(p.url) ?? undefined);
        return (
          <View key={p.id}>
            <Image source={{ uri }} style={styles.img} accessibilityLabel="Goods photo" />
            {onRemove ? (
              <Pressable onPress={() => onRemove(p.id)} style={styles.remove} accessibilityLabel="Remove photo" hitSlop={8}>
                <Icon name="x" size={14} color="textInverse" />
              </Pressable>
            ) : null}
          </View>
        );
      })}
      {onAdd ? (
        <Pressable onPress={onAdd} style={[styles.img, styles.add]} accessibilityRole="button" accessibilityLabel="Add photo">
          <Icon name="camera" size={22} color="primary" />
        </Pressable>
      ) : null}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  img: { width: 96, height: 96, borderRadius: radius.lg, backgroundColor: colors.canvas },
  add: { alignItems: 'center', justifyContent: 'center', borderWidth: 1.5, borderStyle: 'dashed', borderColor: colors.primary, backgroundColor: colors.primarySoft },
  remove: { position: 'absolute', top: 6, right: 6, width: 22, height: 22, borderRadius: 11, backgroundColor: 'rgba(11,27,63,0.8)', alignItems: 'center', justifyContent: 'center' },
});
