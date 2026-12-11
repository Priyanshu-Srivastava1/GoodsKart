import { useState } from 'react';
import { Pressable, View } from 'react-native';
import { NotificationItem } from '@/components/domain';
import { router } from 'expo-router';
import { AppText, CardSkeleton, EmptyState, ErrorState, PageTitle, Screen, TopRow } from '@/components/ui';
import { useT } from '@/i18n';
import { api } from '@/lib/api';
import { useApi } from '@/lib/use-api';
import { space } from '@/theme';

/** Notifications (opened from the bell on Home). */
export function NotificationsScreen() {
  const t = useT();
  const { data, error, loading, refreshing, refetch, setData } = useApi(() => api.notifications.list());
  const [marking, setMarking] = useState(false);
  const unread = data?.filter((n) => !n.read).length ?? 0;

  const markAll = async () => {
    if (!data) return;
    setMarking(true);
    try {
      await api.notifications.markAllRead();
      setData(data.map((n) => ({ ...n, read: true })));
    } finally {
      setMarking(false);
    }
  };

  return (
    <Screen refreshing={refreshing} onRefresh={refetch}>
      <TopRow back onBack={() => (router.canGoBack() ? router.back() : router.replace('/home'))} />
      <PageTitle
        title={t('notifications')}
        subtitle={unread ? t('unreadN', { n: unread }) : t('notifSub')}
        right={
          unread ? (
            <Pressable onPress={markAll} disabled={marking} hitSlop={8}>
              <AppText variant="smallStrong" color="primary">{marking ? '…' : t('markAllRead')}</AppText>
            </Pressable>
          ) : null
        }
      />
      {loading ? (
        <View style={{ gap: space.md }}>
          <CardSkeleton lines={2} />
          <CardSkeleton lines={2} />
          <CardSkeleton lines={2} />
        </View>
      ) : error ? (
        <ErrorState message={error} onRetry={refetch} />
      ) : !data?.length ? (
        <EmptyState icon="bell-off" title={t('allCaughtUp')} message={t('allCaughtUpSub')} />
      ) : (
        <View style={{ gap: space.md }}>
          {data.map((n) => (
            <NotificationItem key={n.id} item={n} />
          ))}
        </View>
      )}
    </Screen>
  );
}
