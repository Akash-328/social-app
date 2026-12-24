import { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  StyleSheet,
  Text,
  type StyleProp,
  type TextStyle,
} from 'react-native';

import { useTheme } from '../../theme';
import { getRealmForXp, getRealmTextColor } from './realm-styles';

type RealmUsernameProps = {
  username: string;
  xp: number;
  style?: StyleProp<TextStyle>;
  showRealm?: boolean;
};

export function RealmUsername({
  username,
  xp,
  style,
  showRealm = false,
}: RealmUsernameProps) {
  const { scheme } = useTheme();
  const realm = getRealmForXp(xp);
  const textColor = getRealmTextColor(xp, scheme);
  const shimmer = useRef(new Animated.Value(1)).current;

  const realmTier =
    realm.minXp >= 12000 ? 5 :
    realm.minXp >= 7000 ? 4 :
    realm.minXp >= 3500 ? 3 :
    realm.minXp >= 1500 ? 2 :
    realm.minXp >= 500 ? 1 : 0;

  useEffect(() => {
    if (!showRealm || realmTier === 0) {
      shimmer.setValue(1);
      return;
    }

    const minimumOpacity = [
      1,
      0.94,
      0.91,
      0.88,
      0.85,
      0.82,
    ][realmTier];

    const animation = Animated.loop(
      Animated.sequence([
        Animated.timing(shimmer, {
          toValue: minimumOpacity,
          duration: 1800 - realmTier * 140,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(shimmer, {
          toValue: 1,
          duration: 1800 - realmTier * 140,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );

    animation.start();

    return () => {
      animation.stop();
      shimmer.setValue(1);
    };
  }, [showRealm, realmTier, shimmer]);

  return (
    <Text
      style={[
        styles.username,
        {
          color: textColor,
          fontWeight: realmTier >= 4 ? '800' : '700',
          letterSpacing: realmTier >= 5 ? 0.35 : 0,
        },
        style,
      ]}
      numberOfLines={1}
    >
      {username}
      {showRealm ? (
        <Animated.Text
          style={[
            styles.realmLabel,
            {
              color: textColor,
              opacity: shimmer,
              fontWeight: realmTier >= 4 ? '700' : '600',
              letterSpacing: realmTier >= 3 ? 0.3 : 0.1,
            },
          ]}
        >
          {'  '}{realm.name}
        </Animated.Text>
      ) : null}
    </Text>
  );
}

const styles = StyleSheet.create({
  username: {
    fontSize: 14,
    fontWeight: '700',
    flexShrink: 1,
  },
  realmLabel: {
    fontSize: 10,
    fontWeight: '600',
  },
});