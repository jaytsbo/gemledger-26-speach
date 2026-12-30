import React from 'react';
import { Image, ImageSourcePropType, StyleSheet, Text, View } from 'react-native';
import type { ChiikawaCharacterId, ChiikawaMood } from '../../types/ledger';

type SpritePose = 'idle' | 'shy' | 'celebrate' | 'crying';

const SPRITE_MAP: Record<ChiikawaCharacterId, Record<SpritePose, ImageSourcePropType>> = {
  chiikawa: {
    idle: require('../../../assets/chiikawa/chiikawa_idle.png'),
    shy: require('../../../assets/chiikawa/chiikawa_shy.png'),
    celebrate: require('../../../assets/chiikawa/chiikawa_celebrate.png'),
    crying: require('../../../assets/chiikawa/chiikawa_crying.png'),
  },
  hachiware: {
    idle: require('../../../assets/chiikawa/hachiware_idle.png'),
    shy: require('../../../assets/chiikawa/hachiware_shy.png'),
    celebrate: require('../../../assets/chiikawa/hachiware_celebrate.png'),
    crying: require('../../../assets/chiikawa/hachiware_crying.png'),
  },
  usagi: {
    idle: require('../../../assets/chiikawa/usagi_idle.png'),
    shy: require('../../../assets/chiikawa/usagi_shy.png'),
    celebrate: require('../../../assets/chiikawa/usagi_celebrate.png'),
    crying: require('../../../assets/chiikawa/usagi_crying.png'),
  },
};

function resolveSpritePose(mood: ChiikawaMood): SpritePose {
  switch (mood) {
    case 'happy':
    case 'pet':
    case 'shy':
      return 'shy';
    case 'celebrate':
    case 'eating':
      return 'celebrate';
    case 'worried':
    case 'crying':
      return 'crying';
    case 'idle':
    default:
      return 'idle';
  }
}

interface OverlayBadgeConfig {
  emoji: string;
  position: 'top-right' | 'bottom-right';
}

function resolveOverlayBadge(mood: ChiikawaMood): OverlayBadgeConfig | null {
  switch (mood) {
    case 'eating':
      return { emoji: '🍮', position: 'bottom-right' };
    case 'pet':
      return { emoji: '💕', position: 'top-right' };
    case 'worried':
      return { emoji: '💦', position: 'top-right' };
    default:
      return null;
  }
}

export interface ChiikawaCharacterSpriteProps {
  character: ChiikawaCharacterId;
  mood?: ChiikawaMood;
  size?: number;
  showOverlayBadge?: boolean;
}

export function ChiikawaCharacterSprite({
  character,
  mood = 'idle',
  size = 80,
  showOverlayBadge = true,
}: ChiikawaCharacterSpriteProps): JSX.Element {
  const pose = resolveSpritePose(mood);
  const spriteSource = SPRITE_MAP[character]?.[pose] ?? SPRITE_MAP.chiikawa.idle;
  const badge = showOverlayBadge && size >= 44 ? resolveOverlayBadge(mood) : null;
  const badgeFontSize = Math.max(12, Math.round(size * 0.23));
  const groundWidth = Math.round(size * 0.56);
  const groundHeight = Math.max(5, Math.round(size * 0.1));

  return (
    <View style={[styles.container, { width: size, height: size }]}>
      <View
        pointerEvents="none"
        style={[
          styles.groundShadow,
          {
            width: groundWidth,
            height: groundHeight,
            borderRadius: groundHeight,
            bottom: Math.max(1, Math.round(size * 0.03)),
          },
        ]}
      />
      <Image
        source={spriteSource}
        resizeMode="contain"
        style={[styles.spriteImage, { width: size, height: size }]}
        accessibilityLabel={`${character}-${mood}`}
      />
      {badge ? (
        <View
          pointerEvents="none"
          style={[
            styles.badge,
            badge.position === 'bottom-right' ? styles.badgeBottomRight : styles.badgeTopRight,
          ]}
        >
          <Text style={[styles.badgeEmoji, { fontSize: badgeFontSize, lineHeight: badgeFontSize + 3 }]}>
            {badge.emoji}
          </Text>
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    position: 'relative',
    alignItems: 'center',
    justifyContent: 'center',
  },
  groundShadow: {
    position: 'absolute',
    backgroundColor: 'rgba(176, 118, 60, 0.18)',
  },
  spriteImage: {
    zIndex: 1,
  },
  badge: {
    position: 'absolute',
    zIndex: 2,
    alignItems: 'center',
    justifyContent: 'center',
  },
  badgeTopRight: {
    top: 0,
    right: 0,
  },
  badgeBottomRight: {
    bottom: 0,
    right: 0,
  },
  badgeEmoji: {
    textShadowColor: 'rgba(176, 118, 60, 0.22)',
    textShadowOffset: { width: 0, height: 1 },
    textShadowRadius: 3,
  },
});
