import { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  StyleSheet,
  Text,
  View,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { useTheme } from '../../theme';
import { getRealmForXp, getRealmTextColor } from './realm-styles';

type RealmInsigniaProps = {
  xp: number;
  showName?: boolean;
  size?: 'small' | 'medium';
  style?: StyleProp<ViewStyle>;
};

export function RealmInsignia({
  xp,
  showName = false,
  size = 'small',
  style,
}: RealmInsigniaProps) {
  const { scheme } = useTheme();
  const realm = getRealmForXp(xp);
  const textColor = getRealmTextColor(xp, scheme);
  const symbolColor = scheme === 'light' ? textColor : realm.color;
  const isMedium = size === 'medium';

  const realmTier =
    realm.minXp >= 12000 ? 5 :
    realm.minXp >= 7000 ? 4 :
    realm.minXp >= 3500 ? 3 :
    realm.minXp >= 1500 ? 2 :
    realm.minXp >= 500 ? 1 : 0;

  const pulse = useRef(new Animated.Value(1)).current;
  const rotation = useRef(new Animated.Value(0)).current;

  useEffect(() => {
    if (realmTier === 0) {
      pulse.setValue(1);
      rotation.setValue(0);
      return;
    }

    const pulseAnimation = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: realmTier >= 4 ? 1.13 : 1.07,
          duration: 1400 - realmTier * 100,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 1,
          duration: 1400 - realmTier * 100,
          easing: Easing.inOut(Easing.ease),
          useNativeDriver: true,
        }),
      ])
    );

    const rotationAnimation =
      realmTier >= 3
        ? Animated.loop(
            Animated.timing(rotation, {
              toValue: 1,
              duration: realmTier >= 5 ? 7000 : 10000,
              easing: Easing.linear,
              useNativeDriver: true,
            })
          )
        : null;

    pulseAnimation.start();
    rotationAnimation?.start();

    return () => {
      pulseAnimation.stop();
      rotationAnimation?.stop();
      pulse.setValue(1);
      rotation.setValue(0);
    };
  }, [realmTier, pulse, rotation]);

  const rotate = rotation.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  return (
    <View style={[styles.container, style]}>
      <Animated.Text
        style={[
          styles.symbol,
          {
            color: symbolColor,
            fontSize: isMedium ? 19 : 14,
            opacity: realmTier >= 2 ? 0.95 : 1,
            transform: [
              { scale: pulse },
              { rotate: realmTier >= 3 ? rotate : '0deg' },
            ],
          },
        ]}
      >
        {realm.symbol}
      </Animated.Text>

      {showName ? (
        <Text
          style={[
            styles.name,
            {
              color: textColor,
              fontSize: isMedium ? 11 : 9,
              fontWeight: realmTier >= 4 ? '700' : '600',
              letterSpacing: realmTier >= 3 ? 0.25 : 0,
            },
          ]}
          numberOfLines={1}
        >
          {realm.name}
        </Text>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flexDirection: 'row',
    alignItems: 'center',
    alignSelf: 'flex-start',
    gap: 4,
  },
  symbol: {
    fontWeight: '700',
    textAlign: 'center',
  },
  name: {
    fontWeight: '600',
  },
});