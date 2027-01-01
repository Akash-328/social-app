
import React, { useEffect, useRef } from 'react';
import {
  Animated,
  Easing,
  Image,
  StyleSheet,
  Text,
  View,
  type ImageSourcePropType,
  type StyleProp,
  type ViewStyle,
} from 'react-native';

import { getRealmForXp } from './realm-styles';

type RealmAvatarProps = {
  uri?: string | null;
  source?: ImageSourcePropType;
  xp: number;
  size?: number;
  style?: StyleProp<ViewStyle>;
};

export function RealmAvatar({
  uri,
  source,
  xp,
  size = 44,
  style,
}: RealmAvatarProps) {
  const realm = getRealmForXp(xp);
  const imageSource = source ?? (uri ? { uri } : null);

  const pulse = useRef(new Animated.Value(0)).current;
  const rotation = useRef(new Animated.Value(0)).current;
  const orbit = useRef(new Animated.Value(0)).current;
  const reverseOrbit = useRef(new Animated.Value(0)).current;
  const particlePulse = useRef(new Animated.Value(0)).current;

  const isQiRealm = realm.minXp >= 500;
  const isFoundation = realm.minXp >= 1500;
  const isAdvancedRealm = realm.minXp >= 3500;
  const isHighRealm = realm.minXp >= 7000;
  const isHeavenlyRealm = realm.minXp >= 12000;

  const borderWidth = Math.max(2, size * 0.045);
  const innerSize = size - borderWidth * 2;

  const extraSpace = isHeavenlyRealm
    ? 24
    : isHighRealm
      ? 21
      : 16;

  const ringWidth = isHeavenlyRealm
    ? size + 18
    : isHighRealm
      ? size + 15
      : isAdvancedRealm
        ? size + 12
        : size + 9;

  useEffect(() => {
    if (!isQiRealm || size <= 36) {
      return;
    }

    const pulseAnimation = Animated.loop(
      Animated.sequence([
        Animated.timing(pulse, {
          toValue: 1,
          duration: isHeavenlyRealm ? 1400 : 1900,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(pulse, {
          toValue: 0,
          duration: isHeavenlyRealm ? 1400 : 1900,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );

    const rotationAnimation = Animated.loop(
      Animated.timing(rotation, {
        toValue: 1,
        duration: isHeavenlyRealm
          ? 7000
          : isHighRealm
            ? 9500
            : 14000,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );

    const orbitAnimation = Animated.loop(
      Animated.timing(orbit, {
        toValue: 1,
        duration: isHeavenlyRealm ? 4200 : 6500,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );

    const reverseOrbitAnimation = Animated.loop(
      Animated.timing(reverseOrbit, {
        toValue: 1,
        duration: isHeavenlyRealm ? 5600 : 8000,
        easing: Easing.linear,
        useNativeDriver: true,
      })
    );

    const particleAnimation = Animated.loop(
      Animated.sequence([
        Animated.timing(particlePulse, {
          toValue: 1,
          duration: 850,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
        Animated.timing(particlePulse, {
          toValue: 0,
          duration: 850,
          easing: Easing.inOut(Easing.sin),
          useNativeDriver: true,
        }),
      ])
    );

    pulseAnimation.start();
    rotationAnimation.start();
    orbitAnimation.start();
    reverseOrbitAnimation.start();
    particleAnimation.start();

    return () => {
      pulseAnimation.stop();
      rotationAnimation.stop();
      orbitAnimation.stop();
      reverseOrbitAnimation.stop();
      particleAnimation.stop();

      pulse.stopAnimation();
      rotation.stopAnimation();
      orbit.stopAnimation();
      reverseOrbit.stopAnimation();
      particlePulse.stopAnimation();
    };
  }, [
    size,
    isQiRealm,
    isHighRealm,
    isHeavenlyRealm,
    pulse,
    rotation,
    orbit,
    reverseOrbit,
    particlePulse,
  ]);

  const rotate = rotation.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  const reverseRotate = rotation.interpolate({
    inputRange: [0, 1],
    outputRange: ['360deg', '0deg'],
  });

  const orbitRotate = orbit.interpolate({
    inputRange: [0, 1],
    outputRange: ['0deg', '360deg'],
  });

  const reverseOrbitRotate = reverseOrbit.interpolate({
    inputRange: [0, 1],
    outputRange: ['360deg', '0deg'],
  });

  const glowScale = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.96, isHeavenlyRealm ? 1.1 : 1.045],
  });

  const glowOpacity = pulse.interpolate({
    inputRange: [0, 1],
    outputRange: [
      isHeavenlyRealm ? 0.35 : 0.2,
      isHeavenlyRealm ? 0.8 : 0.55,
    ],
  });

  const particleOpacity = particlePulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.4, 1],
  });

  const particleScale = particlePulse.interpolate({
    inputRange: [0, 1],
    outputRange: [0.75, 1.2],
  });

  // Small avatars (comments, lists) are a plain ring: no aura or animation.
  if (size <= 36) {
    return (
      <View
        style={[
          { width: size, height: size, borderRadius: size / 2, borderWidth: 1.5, borderColor: realm.color, backgroundColor: realm.backgroundColor, alignItems: 'center', justifyContent: 'center', overflow: 'hidden' },
          style,
        ]}
      >
        {imageSource ? (
          <Image source={imageSource} style={{ width: size - 3, height: size - 3, borderRadius: size / 2 }} />
        ) : (
          <Text style={{ color: realm.color, fontSize: size * 0.5 }}>{realm.symbol}</Text>
        )}
      </View>
    );
  }

  return (
    <View
      style={[
        styles.container,
        {
          width: size + extraSpace,
          height: size + extraSpace,
        },
        style,
      ]}
    >
      {isQiRealm && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.outerAura,
            {
              width: ringWidth,
              height: ringWidth,
              borderRadius: ringWidth / 2,
              borderColor: realm.color,
              borderWidth: isHeavenlyRealm ? 1.8 : 1.2,
              opacity: glowOpacity,
              transform: [{ rotate }],
            },
          ]}
        />
      )}

      {isFoundation && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.middleAura,
            {
              width: size + 10,
              height: size + 10,
              borderRadius: (size + 10) / 2,
              borderColor: realm.color,
              opacity: glowOpacity,
              transform: [{ rotate: reverseRotate }],
            },
          ]}
        />
      )}

      {isQiRealm && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.glow,
            {
              width: size + 7,
              height: size + 7,
              borderRadius: (size + 7) / 2,
              backgroundColor: realm.glowColor,
              shadowColor: realm.color,
              shadowOpacity: isHeavenlyRealm
                ? 0.8
                : isHighRealm
                  ? 0.6
                  : 0.35,
              shadowRadius: isHeavenlyRealm ? 17 : isHighRealm ? 12 : 7,
              elevation: isHeavenlyRealm ? 9 : isHighRealm ? 6 : 3,
              opacity: glowOpacity,
              transform: [{ scale: glowScale }],
            },
          ]}
        />
      )}

      {isAdvancedRealm && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.orbitTrack,
            {
              width: ringWidth - 3,
              height: ringWidth - 3,
              borderRadius: (ringWidth - 3) / 2,
              transform: [{ rotate: orbitRotate }],
            },
          ]}
        >
          <Animated.View
            style={[
              styles.orbitParticle,
              {
                backgroundColor: realm.color,
                opacity: particleOpacity,
                transform: [{ scale: particleScale }],
              },
            ]}
          />
        </Animated.View>
      )}

      {isHighRealm && (
        <Animated.View
          pointerEvents="none"
          style={[
            styles.secondOrbitTrack,
            {
              width: size + 15,
              height: size + 15,
              borderRadius: (size + 15) / 2,
              transform: [{ rotate: reverseOrbitRotate }],
            },
          ]}
        >
          <View
            style={[
              styles.secondOrbitParticle,
              { backgroundColor: realm.color },
            ]}
          />
        </Animated.View>
      )}

      <View
        style={[
          styles.frame,
          {
            width: size,
            height: size,
            borderRadius: size / 2,
            borderWidth: isHeavenlyRealm ? borderWidth + 1 : borderWidth,
            borderColor: realm.color,
            backgroundColor: realm.backgroundColor,
          },
        ]}
      >
        {imageSource ? (
          <Image
            source={imageSource}
            style={{
              width: innerSize,
              height: innerSize,
              borderRadius: innerSize / 2,
            }}
            resizeMode="cover"
          />
        ) : (
          <View
            style={[
              styles.placeholder,
              {
                width: innerSize,
                height: innerSize,
                borderRadius: innerSize / 2,
                backgroundColor: realm.backgroundColor,
              },
            ]}
          >
            <Text
              style={[
                styles.placeholderSymbol,
                {
                  color: realm.color,
                  fontSize: Math.max(16, size * 0.42),
                  textShadowColor: realm.glowColor,
                  textShadowRadius: isAdvancedRealm ? 9 : 4,
                },
              ]}
            >
              {realm.symbol}
            </Text>
          </View>
        )}
      </View>

      {isQiRealm && (
        <>
          <Animated.View
            pointerEvents="none"
            style={[
              styles.particle,
              styles.particleTop,
              {
                backgroundColor: realm.color,
                opacity: particleOpacity,
                transform: [{ scale: particleScale }],
              },
            ]}
          />

          <Animated.View
            pointerEvents="none"
            style={[
              styles.particle,
              styles.particleBottom,
              {
                backgroundColor: realm.color,
                opacity: particleOpacity,
                transform: [{ scale: particleScale }],
              },
            ]}
          />
        </>
      )}

      {isAdvancedRealm && (
        <>
          <Text
            pointerEvents="none"
            style={[
              styles.energyMark,
              styles.topMark,
              { color: realm.color },
            ]}
          >
            {'\u2726'}
          </Text>

          <Text
            pointerEvents="none"
            style={[
              styles.energyMark,
              styles.bottomMark,
              { color: realm.color },
            ]}
          >
            {'\u2726'}
          </Text>
        </>
      )}

      {isHighRealm && (
        <>
          <View
            pointerEvents="none"
            style={[
              styles.sideMark,
              styles.leftMark,
              { backgroundColor: realm.color },
            ]}
          />
          <View
            pointerEvents="none"
            style={[
              styles.sideMark,
              styles.rightMark,
              { backgroundColor: realm.color },
            ]}
          />
        </>
      )}

      {isHeavenlyRealm && (
        <View
          pointerEvents="none"
          style={[
            styles.heavenlyCrown,
            { borderColor: realm.color },
          ]}
        >
          <Text style={[styles.crownSymbol, { color: realm.color }]}>
            {'\u2727'}
          </Text>
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'visible',
  },
  outerAura: {
    position: 'absolute',
    borderStyle: 'dashed',
  },
  middleAura: {
    position: 'absolute',
    borderWidth: 1.3,
    borderStyle: 'solid',
  },
  glow: {
    position: 'absolute',
    borderWidth: 1,
    borderColor: 'rgba(255,255,255,0.16)',
  },
  orbitTrack: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'flex-start',
    borderWidth: 0.7,
    borderColor: 'rgba(255,255,255,0.18)',
    borderStyle: 'dotted',
  },
  orbitParticle: {
    width: 5,
    height: 5,
    borderRadius: 3,
    marginTop: -2.5,
    shadowColor: '#FFFFFF',
    shadowOpacity: 0.75,
    shadowRadius: 5,
    elevation: 4,
  },
  secondOrbitTrack: {
    position: 'absolute',
    alignItems: 'center',
    justifyContent: 'flex-start',
    borderWidth: 0.7,
    borderColor: 'rgba(255,255,255,0.12)',
  },
  secondOrbitParticle: {
    width: 3.5,
    height: 3.5,
    borderRadius: 2,
    marginTop: -1.8,
  },
  frame: {
    alignItems: 'center',
    justifyContent: 'center',
    overflow: 'hidden',
    zIndex: 1,
  },
  placeholder: {
    alignItems: 'center',
    justifyContent: 'center',
  },
  placeholderSymbol: {
    fontWeight: '800',
    textShadowOffset: { width: 0, height: 0 },
  },
  particle: {
    position: 'absolute',
    width: 3.5,
    height: 3.5,
    borderRadius: 3,
    zIndex: 3,
    shadowColor: '#FFFFFF',
    shadowOpacity: 0.65,
    shadowRadius: 4,
    elevation: 3,
  },
  particleTop: {
    top: 2,
  },
  particleBottom: {
    bottom: 2,
  },
  energyMark: {
    position: 'absolute',
    zIndex: 4,
    fontSize: 10,
    fontWeight: '800',
    textShadowColor: 'rgba(255,255,255,0.65)',
    textShadowRadius: 3,
  },
  topMark: {
    top: 0,
  },
  bottomMark: {
    bottom: 0,
  },
  sideMark: {
    position: 'absolute',
    width: 3,
    height: 7,
    borderRadius: 3,
    zIndex: 3,
  },
  leftMark: {
    left: 1,
  },
  rightMark: {
    right: 1,
  },
  heavenlyCrown: {
    position: 'absolute',
    top: -5,
    width: 18,
    height: 12,
    borderTopWidth: 1.5,
    borderRadius: 10,
    alignItems: 'center',
    justifyContent: 'center',
    zIndex: 4,
  },
  crownSymbol: {
    fontSize: 13,
    fontWeight: '900',
    marginTop: -5,
  },
});
