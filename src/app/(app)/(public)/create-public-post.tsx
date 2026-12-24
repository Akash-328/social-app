
import { Ionicons } from '@expo/vector-icons';
import { useRouter } from 'expo-router';
import { useState } from 'react';
import {
  ActivityIndicator,
  Image,
  KeyboardAvoidingView,
  Platform,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { SafeAreaView } from 'react-native-safe-area-context';

import {
  pickPublicPostGif,
  pickPublicPostImage,
  pickPublicPostVideo,
  publishPublicPost,
  type PreparedPublicMedia,
} from '../../../lib/public-posts';
import { identityFor, useIdentities } from '../../../lib/identities';
import { useTheme } from '../../../theme';

type MediaPickerType = 'image' | 'gif' | 'video';

export default function CreatePublicPost() {
  const router = useRouter();
  const { colors } = useTheme();
  const { identities } = useIdentities();

  const identity = identityFor(identities, 'public');
  const accent = colors.public;

  const [body, setBody] = useState('');
  const [media, setMedia] = useState<PreparedPublicMedia | null>(null);
  const [publishing, setPublishing] = useState(false);
  const [picking, setPicking] = useState<MediaPickerType | null>(null);
  const [error, setError] = useState<string | null>(null);

  const trimmedBody = body.trim();

  const canPublish =
    Boolean(identity) &&
    (trimmedBody.length > 0 || Boolean(media)) &&
    trimmedBody.length <= 5000 &&
    !publishing &&
    !picking;

  const chooseMedia = async (type: MediaPickerType) => {
    if (picking || publishing) return;

    setPicking(type);
    setError(null);

    try {
      const result =
        type === 'image'
          ? await pickPublicPostImage()
          : type === 'gif'
            ? await pickPublicPostGif()
            : await pickPublicPostVideo();

      if (result === null) return;

      if (!result.media) {
        setError(result.error);
        return;
      }

      setMedia(result.media);
    } catch (err) {
      setError(
        err && typeof err === 'object' && 'message' in err
          ? String(err.message)
          : 'Could not prepare the selected attachment.'
      );
    } finally {
      setPicking(null);
    }
  };

  const removeMedia = () => {
    if (publishing) return;
    setMedia(null);
    setError(null);
  };

  const publishPost = async () => {
    if (!identity || !canPublish) return;

    setPublishing(true);
    setError(null);

    try {
      const result = await publishPublicPost(
        identity.id,
        trimmedBody,
        media
      );

      if (result.error || !result.post) {
        setError(result.error || 'Could not publish your post.');
        return;
      }

      router.back();
    } catch (err) {
      setError(
        err && typeof err === 'object' && 'message' in err
          ? String(err.message)
          : 'Could not publish your post.'
      );
    } finally {
      setPublishing(false);
    }
  };

  const displayName =
    identity?.display_name || identity?.username || 'User';

  const avatarLetter = displayName.charAt(0).toUpperCase();

  const mediaLabel =
    media?.mimeType === 'image/gif'
      ? 'Animated GIF'
      : media?.type === 'video'
        ? 'Video'
        : 'Image';

  return (
    <SafeAreaView
      edges={['top', 'bottom']}
      style={[styles.screen, { backgroundColor: colors.background }]}
    >
      <KeyboardAvoidingView
        style={styles.flex}
        behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      >
        <View
          style={[
            styles.header,
            { borderBottomColor: colors.muted + '20' },
          ]}
        >
          <Pressable
            onPress={() => router.back()}
            hitSlop={12}
            style={styles.closeButton}
            accessibilityLabel="Close composer"
            disabled={publishing}
          >
            <Ionicons name="close" size={24} color={colors.ink} />
          </Pressable>

          <View style={styles.headerCenter}>
            <Text style={[styles.headerTitle, { color: colors.ink }]}>
              Create post
            </Text>
          </View>

          <Pressable
            onPress={() => void publishPost()}
            disabled={!canPublish}
            style={[
              styles.publishButton,
              { backgroundColor: accent },
              !canPublish && styles.disabled,
            ]}
          >
            {publishing ? (
              <ActivityIndicator size="small" color="#FFFFFF" />
            ) : (
              <>
                <Text style={styles.publishText}>Publish</Text>
                <Ionicons
                  name="arrow-forward"
                  size={14}
                  color="#FFFFFF"
                />
              </>
            )}
          </Pressable>
        </View>

        {identity ? (
          <ScrollView
            style={styles.flex}
            contentContainerStyle={styles.scrollContent}
            keyboardShouldPersistTaps="handled"
            showsVerticalScrollIndicator={false}
          >
            <View style={styles.identityRow}>
              <View
                style={[
                  styles.avatar,
                  {
                    backgroundColor: accent + '20',
                    borderColor: accent + '35',
                  },
                ]}
              >
                <Text style={[styles.avatarText, { color: accent }]}>
                  {avatarLetter}
                </Text>
              </View>

              <View style={styles.identityInfo}>
                <Text style={[styles.displayName, { color: colors.ink }]}>
                  {displayName}
                </Text>

                <View style={styles.publicLabel}>
                  <Ionicons
                    name="globe-outline"
                    size={12}
                    color={colors.muted}
                  />
                  <Text
                    style={[
                      styles.identityLabel,
                      { color: colors.muted },
                    ]}
                  >
                    Public post
                  </Text>
                </View>
              </View>

              <View
                style={[
                  styles.publicBadge,
                  { backgroundColor: accent + '12' },
                ]}
              >
                <Text style={[styles.publicBadgeText, { color: accent }]}>
                  PUBLIC
                </Text>
              </View>
            </View>

            <View style={styles.writingArea}>
              <Text style={[styles.prompt, { color: colors.ink }]}>
                What's on your mind?
              </Text>

              <TextInput
                value={body}
                onChangeText={(value) => {
                  setBody(value);
                  if (error) setError(null);
                }}
                placeholder="Share an idea, start a discussion, or tell your story..."
                placeholderTextColor={colors.muted + 'BB'}
                multiline
                maxLength={5000}
                autoFocus
                textAlignVertical="top"
                style={[styles.input, { color: colors.ink }]}
                accessibilityLabel="Post content"
              />
            </View>

            {media ? (
              <View
                style={[
                  styles.attachmentCard,
                  {
                    borderColor: colors.muted + '35',
                    backgroundColor: colors.muted + '08',
                  },
                ]}
              >
                <View style={styles.attachmentHeader}>
                  <View style={styles.attachmentInfo}>
                    <Ionicons
                      name={
                        media.type === 'video'
                          ? 'videocam-outline'
                          : media.mimeType === 'image/gif'
                            ? 'sparkles-outline'
                            : 'image-outline'
                      }
                      size={17}
                      color={accent}
                    />
                    <Text
                      style={[
                        styles.attachmentTitle,
                        { color: colors.ink },
                      ]}
                    >
                      {mediaLabel} attached
                    </Text>
                  </View>

                  <Pressable
                    onPress={removeMedia}
                    disabled={publishing}
                    hitSlop={10}
                    style={styles.removeButton}
                    accessibilityLabel="Remove attachment"
                  >
                    <Ionicons
                      name="close-circle"
                      size={23}
                      color={colors.muted}
                    />
                  </Pressable>
                </View>

                {media.type === 'image' && media.uri ? (
                  <Image
                    source={{ uri: media.uri }}
                    style={styles.imagePreview}
                    resizeMode="cover"
                  />
                ) : media.type === 'video' ? (
                  <View
                    style={[
                      styles.videoPreview,
                      { backgroundColor: accent + '12' },
                    ]}
                  >
                    <View
                      style={[
                        styles.videoIcon,
                        { backgroundColor: accent + '20' },
                      ]}
                    >
                      <Ionicons
                        name="play"
                        size={30}
                        color={accent}
                      />
                    </View>
                    <Text
                      style={[
                        styles.videoTitle,
                        { color: colors.ink },
                      ]}
                    >
                      Video ready to publish
                    </Text>
                    <Text
                      style={[
                        styles.videoSubtitle,
                        { color: colors.muted },
                      ]}
                    >
                      {media.width && media.height
                        ? `${media.width} × ${media.height} · `
                        : ''}
                      {(media.fileSizeBytes / (1024 * 1024)).toFixed(2)} MB
                    </Text>
                  </View>
                ) : (
                  <View style={styles.previewFallback}>
                    <Ionicons
                      name="image-outline"
                      size={30}
                      color={colors.muted}
                    />
                    <Text style={{ color: colors.muted, fontSize: 12 }}>
                      Preview unavailable
                    </Text>
                  </View>
                )}

                <Text
                  style={[
                    styles.attachmentFooter,
                    { color: colors.muted },
                  ]}
                >
                  {(media.fileSizeBytes / (1024 * 1024)).toFixed(2)} MB
                  {' · '}Maximum 8 MB
                </Text>
              </View>
            ) : null}

            {error ? (
              <View style={styles.errorRow}>
                <Ionicons
                  name="alert-circle-outline"
                  size={18}
                  color="#D65B5B"
                />
                <Text style={styles.errorText}>{error}</Text>
              </View>
            ) : null}

            <View
              style={[
                styles.mediaSection,
                { borderTopColor: colors.muted + '20' },
              ]}
            >
              <Text style={[styles.mediaHeading, { color: colors.ink }]}>
                Add to your post
              </Text>

              <View style={styles.mediaButtons}>
                <MediaButton
                  icon="image-outline"
                  label="Image"
                  accent={accent}
                  muted={colors.muted}
                  background={colors.background}
                  disabled={Boolean(media) || Boolean(picking) || publishing}
                  loading={picking === 'image'}
                  onPress={() => void chooseMedia('image')}
                />

                <MediaButton
                  icon="images-outline"
                  label="GIF"
                  accent={accent}
                  muted={colors.muted}
                  background={colors.background}
                  disabled={Boolean(media) || Boolean(picking) || publishing}
                  loading={picking === 'gif'}
                  onPress={() => void chooseMedia('gif')}
                />

                <MediaButton
                  icon="videocam-outline"
                  label="Video"
                  accent={accent}
                  muted={colors.muted}
                  background={colors.background}
                  disabled={Boolean(media) || Boolean(picking) || publishing}
                  loading={picking === 'video'}
                  onPress={() => void chooseMedia('video')}
                />
              </View>

              {media ? (
                <Text style={[styles.mediaHint, { color: colors.muted }]}>
                  Remove the current attachment to choose another one.
                </Text>
              ) : (
                <Text style={[styles.mediaHint, { color: colors.muted }]}>
                  Add one image, GIF or video. Maximum file size: 8 MB.
                </Text>
              )}
            </View>

            {publishing ? (
              <View style={styles.uploadingRow}>
                <ActivityIndicator size="small" color={accent} />
                <Text style={[styles.uploadingText, { color: colors.muted }]}>
                  {media ? 'Uploading attachment and publishing...' : 'Publishing your post...'}
                </Text>
              </View>
            ) : null}

            <View
              style={[
                styles.bottomBar,
                { borderTopColor: colors.muted + '20' },
              ]}
            >
              <View style={styles.bottomHint}>
                <Ionicons
                  name="chatbubble-ellipses-outline"
                  size={17}
                  color={colors.muted}
                />
                <Text style={[styles.hintText, { color: colors.muted }]}>
                  Be thoughtful. Start a good conversation.
                </Text>
              </View>

              <Text
                style={[
                  styles.characterCount,
                  {
                    color:
                      body.length > 4800 ? '#D65B5B' : colors.muted,
                  },
                ]}
              >
                {body.length.toLocaleString()}/5,000
              </Text>
            </View>
          </ScrollView>
        ) : (
          <View style={styles.missingIdentity}>
            <View
              style={[
                styles.missingIcon,
                { backgroundColor: accent + '15' },
              ]}
            >
              <Ionicons
                name="person-circle-outline"
                size={42}
                color={accent}
              />
            </View>

            <Text style={[styles.missingTitle, { color: colors.ink }]}>
              Public identity needed
            </Text>

            <Text style={[styles.missingText, { color: colors.muted }]}>
              Create a Public identity before publishing a post.
            </Text>
          </View>
        )}
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

type MediaButtonProps = {
  icon: keyof typeof Ionicons.glyphMap;
  label: string;
  accent: string;
  muted: string;
  background: string;
  disabled: boolean;
  loading: boolean;
  onPress: () => void;
};

function MediaButton({
  icon,
  label,
  accent,
  muted,
  background,
  disabled,
  loading,
  onPress,
}: MediaButtonProps) {
  return (
    <Pressable
      onPress={onPress}
      disabled={disabled}
      style={[
        styles.mediaButton,
        {
          backgroundColor: background,
          borderColor: muted + '30',
        },
        disabled && styles.disabled,
      ]}
    >
      {loading ? (
        <ActivityIndicator size="small" color={accent} />
      ) : (
        <Ionicons name={icon} size={23} color={accent} />
      )}
      <Text style={[styles.mediaButtonText, { color: disabled ? muted : accent }]}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  flex: {
    flex: 1,
  },
  screen: {
    flex: 1,
  },
  header: {
    minHeight: 62,
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 17,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  closeButton: {
    width: 42,
    height: 42,
    alignItems: 'flex-start',
    justifyContent: 'center',
  },
  headerCenter: {
    flex: 1,
    alignItems: 'center',
  },
  headerTitle: {
    fontSize: 16,
    fontWeight: '800',
    letterSpacing: -0.3,
  },
  publishButton: {
    minWidth: 94,
    height: 39,
    paddingHorizontal: 15,
    borderRadius: 22,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  publishText: {
    color: '#FFFFFF',
    fontSize: 12,
    fontWeight: '900',
  },
  disabled: {
    opacity: 0.4,
  },
  scrollContent: {
    flexGrow: 1,
    paddingHorizontal: 20,
    paddingTop: 23,
    paddingBottom: 16,
  },
  identityRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    marginBottom: 30,
  },
  avatar: {
    width: 46,
    height: 46,
    borderRadius: 23,
    borderWidth: 1,
    alignItems: 'center',
    justifyContent: 'center',
  },
  avatarText: {
    fontSize: 19,
    fontWeight: '900',
  },
  identityInfo: {
    flex: 1,
    gap: 5,
  },
  displayName: {
    fontSize: 14,
    fontWeight: '800',
  },
  publicLabel: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
  },
  identityLabel: {
    fontSize: 11,
    fontWeight: '500',
  },
  publicBadge: {
    paddingHorizontal: 10,
    paddingVertical: 6,
    borderRadius: 12,
  },
  publicBadgeText: {
    fontSize: 9,
    fontWeight: '900',
    letterSpacing: 0.8,
  },
  writingArea: {
    minHeight: 210,
  },
  prompt: {
    fontSize: 23,
    lineHeight: 31,
    fontWeight: '900',
    letterSpacing: -0.7,
    marginBottom: 16,
  },
  input: {
    minHeight: 150,
    fontSize: 16,
    lineHeight: 27,
    padding: 0,
    textAlignVertical: 'top',
  },
  attachmentCard: {
    borderWidth: 1,
    borderRadius: 17,
    padding: 11,
    marginTop: 15,
    marginBottom: 20,
  },
  attachmentHeader: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginBottom: 10,
  },
  attachmentInfo: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  attachmentTitle: {
    fontSize: 13,
    fontWeight: '800',
  },
  removeButton: {
    padding: 2,
  },
  imagePreview: {
    width: '100%',
    height: 230,
    borderRadius: 11,
    backgroundColor: '#00000010',
  },
  videoPreview: {
    width: '100%',
    minHeight: 170,
    borderRadius: 11,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 9,
  },
  videoIcon: {
    width: 58,
    height: 58,
    borderRadius: 29,
    alignItems: 'center',
    justifyContent: 'center',
  },
  videoTitle: {
    fontSize: 13,
    fontWeight: '800',
  },
  videoSubtitle: {
    fontSize: 11,
  },
  previewFallback: {
    height: 130,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
  },
  attachmentFooter: {
    fontSize: 10,
    marginTop: 9,
    fontWeight: '600',
  },
  mediaSection: {
    borderTopWidth: StyleSheet.hairlineWidth,
    paddingTop: 17,
    marginTop: 12,
  },
  mediaHeading: {
    fontSize: 13,
    fontWeight: '800',
    marginBottom: 13,
  },
  mediaButtons: {
    flexDirection: 'row',
    gap: 10,
  },
  mediaButton: {
    flex: 1,
    minHeight: 76,
    borderWidth: 1,
    borderRadius: 14,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 7,
  },
  mediaButtonText: {
    fontSize: 11,
    fontWeight: '800',
  },
  mediaHint: {
    fontSize: 10,
    lineHeight: 16,
    marginTop: 10,
  },
  uploadingRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    paddingVertical: 15,
  },
  uploadingText: {
    fontSize: 11,
    fontWeight: '600',
  },
  bottomBar: {
    minHeight: 52,
    borderTopWidth: StyleSheet.hairlineWidth,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: 10,
    paddingTop: 12,
    marginTop: 18,
  },
  bottomHint: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  hintText: {
    fontSize: 10,
    fontWeight: '500',
    flexShrink: 1,
  },
  characterCount: {
    fontSize: 10,
    fontWeight: '700',
    fontVariant: ['tabular-nums'],
  },
  errorRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 9,
    padding: 12,
    borderRadius: 12,
    backgroundColor: '#D65B5B12',
    marginTop: 12,
  },
  errorText: {
    color: '#D65B5B',
    fontSize: 12,
    flex: 1,
  },
  missingIdentity: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    padding: 28,
  },
  missingIcon: {
    width: 76,
    height: 76,
    borderRadius: 38,
    alignItems: 'center',
    justifyContent: 'center',
    marginBottom: 5,
  },
  missingTitle: {
    fontSize: 18,
    fontWeight: '900',
  },
  missingText: {
    fontSize: 13,
    lineHeight: 21,
    textAlign: 'center',
    maxWidth: 260,
  },
});
