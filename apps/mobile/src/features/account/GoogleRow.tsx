import { useState } from 'react';
import { View } from 'react-native';
import { Banner, ListRow } from '@/components/ui';
import { googleAvailable, googleIdToken } from '@/features/auth/google';
import { errorCode } from '@/features/auth/phone-challenge';
import { useT } from '@/i18n';
import { api } from '@/lib/api';
import { useAuth } from '@/lib/auth';
import { errorMessage } from '@/lib/use-api';

/** Profile: connect a Google account, so "Continue with Google" opens this account. */
export function GoogleRow() {
  const t = useT();
  const { user, setUser } = useAuth();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string>();
  if (!googleAvailable || !user) return null;

  const connect = async () => {
    setBusy(true);
    setError(undefined);
    try {
      const token = await googleIdToken(t);
      if (token) setUser(await api.me.connectGoogle(token));
    } catch (e) {
      setError(errorCode(e) === 'GOOGLE_TAKEN' ? t('googleTaken') : errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <View>
      <ListRow
        icon={user.hasGoogle ? 'check-circle' : 'link'}
        tint={user.hasGoogle ? 'green' : 'blue'}
        title={t(user.hasGoogle ? 'googleConnected' : 'connectGoogle')}
        subtitle={user.hasGoogle ? undefined : t('connectGoogleSub')}
        onPress={user.hasGoogle || busy ? undefined : connect}
      />
      {error ? <Banner icon="alert-circle" tint="red" failed title={error} /> : null}
    </View>
  );
}
