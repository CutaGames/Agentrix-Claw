// O-33 (m154 debt3a): the attachment parts of the chat screen, moved verbatim from AgentChatScreen.tsx: the chips of
// attachments waiting to be sent, the 拍照 / 相册 / 文件 / 位置 toolbar, the in-app camera and the image preview.
// The screen keeps the conditions around them; props carry the screen's own names so the markup is unchanged.
import React, { type MutableRefObject } from 'react';
import { View, Text, TouchableOpacity, StyleSheet, Image, ActivityIndicator, Modal, ScrollView, Platform, Dimensions } from 'react-native';
import { CameraView, type PermissionResponse } from 'expo-camera';
import { colors } from '../../../theme/colors';
import { themedStyles } from '../../../theme/useTheme';
import { useI18n } from '../../../stores/i18nStore';
import type { UploadedChatAttachment } from '../../../services/api';
import { formatAttachmentSize } from './chatAttachments';

export function PendingAttachmentRow({
  pendingAttachments,
  removePendingAttachment,
}: {
  pendingAttachments: UploadedChatAttachment[];
  removePendingAttachment: (fileName: string) => void;
}) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.pendingAttachmentRow}>
      {pendingAttachments.map((attachment) => (
        <View key={attachment.fileName} style={styles.pendingAttachmentChip}>
          {attachment.isImage ? (
            <Image source={{ uri: attachment.publicUrl }} style={styles.pendingAttachmentThumb} resizeMode="cover" />
          ) : (
            <Text style={styles.pendingAttachmentIcon}>📎</Text>
          )}
          <View style={styles.pendingAttachmentMeta}>
            <Text style={styles.pendingAttachmentName} numberOfLines={1}>{attachment.originalName}</Text>
            <Text style={styles.pendingAttachmentSub}>{formatAttachmentSize(attachment.size)}</Text>
          </View>
          <TouchableOpacity onPress={() => removePendingAttachment(attachment.fileName)}>
            <Text style={styles.pendingAttachmentRemove}>✕</Text>
          </TouchableOpacity>
        </View>
      ))}
    </ScrollView>
  );
}

export function AttachToolbar({
  handleAttachCamera,
  handleAttachAlbum,
  handleAttachFile,
  handleDeviceGPS,
}: {
  handleAttachCamera: () => void;
  handleAttachAlbum: () => void;
  handleAttachFile: () => void;
  handleDeviceGPS: () => void;
}) {
  const { t } = useI18n();
  return (
    <View style={styles.attachToolbar}>
      <TouchableOpacity style={styles.attachToolbarItem} onPress={handleAttachCamera}>
        <Text style={styles.attachToolbarIcon}>📷</Text>
        <Text style={styles.attachToolbarLabel}>{t({ en: 'Camera', zh: '拍照' })}</Text>
      </TouchableOpacity>
      <TouchableOpacity style={styles.attachToolbarItem} onPress={handleAttachAlbum}>
        <Text style={styles.attachToolbarIcon}>🖼️</Text>
        <Text style={styles.attachToolbarLabel}>{t({ en: 'Album', zh: '相册' })}</Text>
      </TouchableOpacity>
      <TouchableOpacity style={styles.attachToolbarItem} onPress={handleAttachFile}>
        <Text style={styles.attachToolbarIcon}>📎</Text>
        <Text style={styles.attachToolbarLabel}>{t({ en: 'File', zh: '文件' })}</Text>
      </TouchableOpacity>
      <TouchableOpacity style={styles.attachToolbarItem} onPress={handleDeviceGPS}>
        <Text style={styles.attachToolbarIcon}>📍</Text>
        <Text style={styles.attachToolbarLabel}>{t({ en: 'GPS', zh: '位置' })}</Text>
      </TouchableOpacity>
    </View>
  );
}

export function ChatCameraModal({
  showCameraModal,
  capturingPhoto,
  setShowCameraModal,
  cameraPermission,
  cameraRef,
  handleAttachAlbum,
  handleCaptureCameraPhoto,
}: {
  showCameraModal: boolean;
  capturingPhoto: boolean;
  setShowCameraModal: (visible: boolean) => void;
  cameraPermission: PermissionResponse | null;
  cameraRef: MutableRefObject<any>;
  handleAttachAlbum: () => void;
  handleCaptureCameraPhoto: () => void;
}) {
  const { t } = useI18n();
  return (
    <Modal visible={showCameraModal} animationType="fade" onRequestClose={() => !capturingPhoto && setShowCameraModal(false)}>
      <View style={styles.cameraModalRoot}>
        {cameraPermission?.granted ? (
          <CameraView
            ref={cameraRef}
            style={StyleSheet.absoluteFill}
            facing="back"
            mode="picture"
          />
        ) : (
          <View style={styles.cameraPermissionState}>
            <Text style={styles.cameraPermissionTitle}>{t({ en: 'Camera Permission Required', zh: '需要相机权限' })}</Text>
            <Text style={styles.cameraPermissionText}>{t({ en: 'Enable camera access, then try again.', zh: '开启相机权限后再重试。' })}</Text>
          </View>
        )}

        <View style={styles.cameraTopBar}>
          <TouchableOpacity
            style={styles.cameraCloseBtn}
            onPress={() => !capturingPhoto && setShowCameraModal(false)}
            disabled={capturingPhoto}
          >
            <Text style={styles.cameraCloseBtnText}>✕</Text>
          </TouchableOpacity>
        </View>

        <View style={styles.cameraBottomBar}>
          <TouchableOpacity style={styles.cameraAuxBtn} onPress={handleAttachAlbum} disabled={capturingPhoto}>
            <Text style={styles.cameraAuxBtnText}>{t({ en: 'Album', zh: '相册' })}</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.cameraCaptureBtn, capturingPhoto && styles.cameraCaptureBtnDisabled]}
            onPress={handleCaptureCameraPhoto}
            disabled={capturingPhoto || !cameraPermission?.granted}
          >
            {capturingPhoto ? <ActivityIndicator color="#111827" /> : <View style={styles.cameraCaptureBtnInner} />}
          </TouchableOpacity>
          <View style={styles.cameraAuxSpacer} />
        </View>
      </View>
    </Modal>
  );
}

export function ImagePreviewModal({
  previewImageUri,
  setPreviewImageUri,
}: {
  previewImageUri: string | null;
  setPreviewImageUri: (uri: string | null) => void;
}) {
  return (
    <Modal visible={!!previewImageUri} transparent animationType="fade" onRequestClose={() => setPreviewImageUri(null)}>
      <TouchableOpacity style={styles.imagePreviewOverlay} activeOpacity={1} onPress={() => setPreviewImageUri(null)}>
        <View style={styles.imagePreviewContainer}>
          {previewImageUri && (
            <Image source={{ uri: previewImageUri }} style={styles.imagePreviewImage} resizeMode="contain" />
          )}
        </View>
        <TouchableOpacity style={styles.imagePreviewClose} onPress={() => setPreviewImageUri(null)}>
          <Text style={styles.imagePreviewCloseText}>✕</Text>
        </TouchableOpacity>
      </TouchableOpacity>
    </Modal>
  );
}

const styles = themedStyles(() => StyleSheet.create({
  pendingAttachmentRow: {
    paddingHorizontal: 12,
    paddingTop: 10,
    gap: 8,
  },
  pendingAttachmentChip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: colors.bgCard,
    borderRadius: 14,
    borderWidth: 1,
    borderColor: colors.border,
    paddingHorizontal: 10,
    paddingVertical: 8,
    maxWidth: 240,
  },
  pendingAttachmentThumb: { width: 28, height: 28, borderRadius: 8 },
  pendingAttachmentIcon: { fontSize: 16 },
  pendingAttachmentMeta: { flex: 1, minWidth: 0 },
  pendingAttachmentName: { color: colors.textPrimary, fontSize: 12, fontWeight: '600' },
  pendingAttachmentSub: { color: colors.textMuted, fontSize: 10, marginTop: 2 },
  pendingAttachmentRemove: { color: colors.textMuted, fontSize: 12, paddingHorizontal: 2 },
  attachToolbar: {
    flexDirection: 'row',
    justifyContent: 'space-evenly',
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderTopWidth: 1,
    borderTopColor: colors.border,
    backgroundColor: colors.bgCard,
  },
  attachToolbarItem: {
    alignItems: 'center',
    justifyContent: 'center',
    width: 64,
    gap: 4,
  },
  attachToolbarIcon: { fontSize: 28 },
  attachToolbarLabel: { fontSize: 11, color: colors.textMuted, fontWeight: '500' },
  imagePreviewOverlay: {
    flex: 1,
    backgroundColor: '#000000ee',
    justifyContent: 'center',
    alignItems: 'center',
  },
  imagePreviewContainer: {
    width: Dimensions.get('window').width,
    height: Dimensions.get('window').height * 0.75,
  },
  imagePreviewImage: {
    width: '100%',
    height: '100%',
  },
  imagePreviewClose: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 60 : 40,
    right: 20,
    width: 36,
    height: 36,
    borderRadius: 18,
    backgroundColor: 'rgba(255,255,255,0.2)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  imagePreviewCloseText: { color: '#fff', fontSize: 18, fontWeight: '700' },
  cameraModalRoot: {
    flex: 1,
    backgroundColor: '#000',
  },
  cameraPermissionState: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingHorizontal: 32,
  },
  cameraPermissionTitle: {
    color: '#fff',
    fontSize: 20,
    fontWeight: '700',
    marginBottom: 10,
  },
  cameraPermissionText: {
    color: 'rgba(255,255,255,0.75)',
    fontSize: 14,
    textAlign: 'center',
    lineHeight: 20,
  },
  cameraTopBar: {
    position: 'absolute',
    top: Platform.OS === 'ios' ? 56 : 24,
    left: 16,
    right: 16,
    flexDirection: 'row',
    justifyContent: 'flex-end',
  },
  cameraCloseBtn: {
    width: 40,
    height: 40,
    borderRadius: 20,
    backgroundColor: 'rgba(15,23,42,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraCloseBtnText: {
    color: '#fff',
    fontSize: 20,
    fontWeight: '700',
  },
  cameraBottomBar: {
    position: 'absolute',
    left: 20,
    right: 20,
    bottom: Platform.OS === 'ios' ? 34 : 24,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  cameraAuxBtn: {
    minWidth: 72,
    paddingHorizontal: 16,
    height: 42,
    borderRadius: 21,
    backgroundColor: 'rgba(15,23,42,0.55)',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraAuxBtnText: {
    color: '#fff',
    fontSize: 13,
    fontWeight: '600',
  },
  cameraCaptureBtn: {
    width: 78,
    height: 78,
    borderRadius: 39,
    backgroundColor: '#fff',
    alignItems: 'center',
    justifyContent: 'center',
  },
  cameraCaptureBtnDisabled: {
    opacity: 0.7,
  },
  cameraCaptureBtnInner: {
    width: 62,
    height: 62,
    borderRadius: 31,
    borderWidth: 3,
    borderColor: '#111827',
    backgroundColor: '#fff',
  },
  cameraAuxSpacer: {
    width: 72,
  },
}));
