// O-33 (m154 debt3a): picking, shooting and uploading chat attachments, moved verbatim from AgentChatScreen.tsx.
// The screen keeps the state; this hook gets its setters and returns the same handlers (same hooks, same order).
import { useCallback, type Dispatch, type MutableRefObject, type SetStateAction } from 'react';
import { Alert } from 'react-native';
import type { PermissionResponse } from 'expo-camera';
import { DeviceBridgingService } from '../../../services/deviceBridging.service';
import { MobileLocalInferenceService } from '../../../services/mobileLocalInference.service';
import { uploadChatAttachment, type UploadedChatAttachment } from '../../../services/api';
import type { planLocalVoiceCapabilitySplit } from '../../../services/localVoiceCapabilityPlanner.service';
import { runSelectionHaptic, type TranslateFn } from './chatShared';
import { isLocalOnlyModelId } from './chatModels';

export function useChatAttachmentActions({
  t,
  localAiModelId,
  setUploadingAttachment,
  setPendingAttachments,
  setShowAttachToolbar,
  setShowCameraModal,
  cameraPermission,
  requestCameraPermission,
  capturingPhoto,
  setCapturingPhoto,
  cameraRef,
  localVoicePlan,
  duplexSessionConnected,
  sendRealtimeImageFrame,
}: {
  t: TranslateFn;
  localAiModelId: string;
  setUploadingAttachment: Dispatch<SetStateAction<boolean>>;
  setPendingAttachments: Dispatch<SetStateAction<UploadedChatAttachment[]>>;
  setShowAttachToolbar: Dispatch<SetStateAction<boolean>>;
  setShowCameraModal: Dispatch<SetStateAction<boolean>>;
  cameraPermission: PermissionResponse | null;
  requestCameraPermission: () => Promise<PermissionResponse>;
  capturingPhoto: boolean;
  setCapturingPhoto: Dispatch<SetStateAction<boolean>>;
  cameraRef: MutableRefObject<any>;
  localVoicePlan: ReturnType<typeof planLocalVoiceCapabilitySplit>;
  duplexSessionConnected: boolean;
  sendRealtimeImageFrame: (base64: string, mimeType: string) => void;
}) {
  const enqueueAttachment = useCallback(async (localAttachment: {
    uri: string;
    fileName: string;
    mimeType: string;
  }) => {
    try {
      setUploadingAttachment(true);

      // Kick off mmproj projector pre-warming in parallel with the upload.
      // For image / audio attachments on a local multimodal model, this
      // overlaps the ~10–20 s projector load with the user still composing
      // their prompt, removing it from the first-token critical path.
      const isImage = localAttachment.mimeType.startsWith('image/');
      const isAudio = localAttachment.mimeType.startsWith('audio/');
      const activeLocalModel = localAiModelId;
      if ((isImage || isAudio) && activeLocalModel && isLocalOnlyModelId(activeLocalModel)) {
        MobileLocalInferenceService.prewarmMultimodal(activeLocalModel);
      }

      const uploaded = await uploadChatAttachment({
        uri: localAttachment.uri,
        name: localAttachment.fileName,
        type: localAttachment.mimeType,
      });
      setPendingAttachments((prev) => [...prev, uploaded]);
      await runSelectionHaptic();
    } catch (error: any) {
      Alert.alert(t({ en: 'Attachment Error', zh: '附件错误' }), error?.message || t({ en: 'Failed to upload attachment.', zh: '上传附件失败。' }));
    } finally {
      setUploadingAttachment(false);
    }
  }, [t, localAiModelId]);

  const removePendingAttachment = useCallback((fileName: string) => {
    setPendingAttachments((prev) => prev.filter((attachment) => attachment.fileName !== fileName));
  }, []);

  const handleAttachmentAction = () => {
    setShowAttachToolbar((prev) => !prev);
  };

  const openInAppCamera = useCallback(async () => {
    setShowAttachToolbar(false);
    try {
      const permission = cameraPermission?.granted
        ? cameraPermission
        : await requestCameraPermission();

      if (!permission?.granted) {
        Alert.alert(
          t({ en: 'Camera Permission Required', zh: '需要相机权限' }),
          t({ en: 'Allow camera access to take a photo.', zh: '请先授予相机权限后再拍照。' }),
        );
        return;
      }

      setShowCameraModal(true);
    } catch (error: any) {
      Alert.alert(t({ en: 'Camera Error', zh: '拍照错误' }), error?.message || t({ en: 'Failed to open camera.', zh: '打开相机失败。' }));
    }
  }, [cameraPermission, requestCameraPermission, t]);

  const handleCaptureCameraPhoto = useCallback(async () => {
    if (capturingPhoto || !cameraRef.current) return;

    try {
      setCapturingPhoto(true);
      const captured = await cameraRef.current.takePictureAsync({
        quality: 0.8,
        base64: localVoicePlan.relayCameraFramesToRealtime && duplexSessionConnected,
        exif: false,
        skipProcessing: false,
      });

      if (!captured?.uri) {
        return;
      }

      if (captured.base64 && localVoicePlan.relayCameraFramesToRealtime) {
        sendRealtimeImageFrame(captured.base64, 'image/jpeg');
      }

      await enqueueAttachment({
        uri: captured.uri,
        fileName: `photo-${Date.now()}.jpg`,
        mimeType: 'image/jpeg',
      });
      void runSelectionHaptic();
      setShowCameraModal(false);
    } catch (error: any) {
      Alert.alert(t({ en: 'Camera Error', zh: '拍照错误' }), error?.message || t({ en: 'Failed to capture photo.', zh: '拍照失败。' }));
    } finally {
      setCapturingPhoto(false);
    }
  }, [
    capturingPhoto,
    duplexSessionConnected,
    enqueueAttachment,
    localVoicePlan.relayCameraFramesToRealtime,
    sendRealtimeImageFrame,
    t,
  ]);

  const handleAttachCamera = async () => {
    await openInAppCamera();
  };

  const handleAttachAlbum = async () => {
    setShowAttachToolbar(false);
    setShowCameraModal(false);
    try {
      const image = await DeviceBridgingService.pickImageAttachment();
      if (image?.uri) {
        await enqueueAttachment({
          uri: image.uri,
          fileName: image.fileName || `image-${Date.now()}.jpg`,
          mimeType: image.mimeType || 'image/jpeg',
        });
      }
    } catch (e: any) {
      Alert.alert(t({ en: 'Photo Error', zh: '图片错误' }), e.message);
    }
  };

  const handleAttachFile = async () => {
    setShowAttachToolbar(false);
    try {
      const file = await DeviceBridgingService.pickFileAttachment();
      if (file?.uri) {
        await enqueueAttachment({
          uri: file.uri,
          fileName: file.fileName,
          mimeType: file.mimeType,
        });
      }
    } catch (e: any) {
      Alert.alert(t({ en: 'File Error', zh: '文件错误' }), e.message);
    }
  };

  return {
    enqueueAttachment,
    removePendingAttachment,
    handleAttachmentAction,
    openInAppCamera,
    handleCaptureCameraPhoto,
    handleAttachCamera,
    handleAttachAlbum,
    handleAttachFile,
  };
}
