
import { Ionicons } from '@expo/vector-icons';
import { Pressable, Text, View } from 'react-native';

import type { FeedSort, FeedTab } from '../../lib/public/types';
import { useTheme } from '../../theme';
import { styles } from './public-feed-styles';

type PublicFeedToolbarProps = {
  feedTab: FeedTab;
  feedSort: FeedSort;
  postCount: number;
  accent: string;
  onChangeSort: (sort: FeedSort) => void;
};

export function PublicFeedToolbar({
  feedTab,
  feedSort,
  postCount,
  accent,
  onChangeSort,
}: PublicFeedToolbarProps) {
  const { colors } = useTheme();

  const title =
    feedTab === 'following'
      ? 'Your circle'
      : feedTab === 'popular'
        ? 'Popular discussions'
        : 'Explore discussions';

  return (
    <View style={styles.feedToolbar}>
      <View style={styles.feedToolbarInfo}>
        <Text style={[styles.feedTitle, { color: colors.ink }]}>
          {title}
        </Text>
        <Text style={[styles.feedSubtitle, { color: colors.muted }]}>
          {postCount} {postCount === 1 ? 'post' : 'posts'}
        </Text>
      </View>

      {feedTab !== 'popular' ? (
        <View
          style={[
            styles.sortControl,
            { backgroundColor: colors.muted + '12' },
          ]}
        >
          <Pressable
            onPress={() => onChangeSort('newest')}
            style={[
              styles.sortButton,
              feedSort === 'newest' && {
                backgroundColor: accent + '20',
              },
            ]}
          >
            <Text
              style={[
                styles.sortText,
                {
                  color: feedSort === 'newest' ? accent : colors.muted,
                },
              ]}
            >
              New
            </Text>
          </Pressable>

          <Pressable
            onPress={() => onChangeSort('discussed')}
            style={[
              styles.sortButton,
              feedSort === 'discussed' && {
                backgroundColor: accent + '20',
              },
            ]}
          >
            <Text
              style={[
                styles.sortText,
                {
                  color: feedSort === 'discussed' ? accent : colors.muted,
                },
              ]}
            >
              Discussed
            </Text>
          </Pressable>
        </View>
      ) : (
        <View style={styles.popularLabel}>
          <Ionicons name="trending-up" size={15} color={accent} />
          <Text style={[styles.sortText, { color: accent }]}>
            Top rated
          </Text>
        </View>
      )}
    </View>
  );
}
