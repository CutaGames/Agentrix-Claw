/**
 * What 我的 → 设备 → 这台手机 says (phoneDeviceKey.ts, modules/agentrix-device-key). No React Native import,
 * so a test can check that every error code the key and the enrollment can raise has words.
 */
import type { PhoneDeclareFailureReason } from './phoneCapabilityDeclaration';
import type { PhoneKeyHardwareV1 } from './phoneDeviceKey';

export type PhoneKeyCopyV1 = { zh: string; en: string };

export const PHONE_DEVICE_KEY_COPY = {
  section: { zh: '这台手机', en: 'This phone' },
  explain: {
    zh: '登记以后，这台手机有一把只存在手机安全芯片里的钥匙，用来证明"是你的这台手机"。公开分身名片这类要确认是你本人的事，可以直接在手机上用它确认。每次用钥匙都要你本人确认（指纹、面容或锁屏密码），它不会自己替你批准任何事。',
    en: 'Once registered, this phone has a key that stays in its secure hardware and proves "this is your phone". Steps that need to know it is you, such as publishing your twin card, can then be confirmed right on the phone. Every use asks you (fingerprint, face or the screen lock); it never approves anything by itself.',
  },
  enroll: { zh: '把这台手机登记为你的设备', en: 'Register this phone as your device' },
  enrolling: { zh: '正在登记…', en: 'Registering…' },
  enrolled: { zh: '已登记为你的设备', en: 'Registered as your device' },
  prompt: { zh: '确认把这台手机登记为你的设备', en: 'Confirm registering this phone as your device' },
  thisPhone: { zh: '这台手机', en: 'This phone' },
  failedTitle: { zh: '没有登记成功', en: 'Not registered' },
} as const;

export const PHONE_KEY_HARDWARE_COPY: Readonly<Record<PhoneKeyHardwareV1, PhoneKeyCopyV1>> = {
  strongbox: { zh: '钥匙在独立安全芯片里', en: 'Key in a separate security chip' },
  tee: { zh: '钥匙在手机的安全区里', en: "Key in the phone's secure area" },
  secure_enclave: { zh: '钥匙在安全隔区里', en: 'Key in the Secure Enclave' },
  software: { zh: '钥匙不在安全硬件里', en: 'Key not in secure hardware' },
  unknown: { zh: '钥匙所在的位置读不出来', en: 'Where the key is could not be read' },
};

/** Every code phoneDeviceKey.ts and the native module can raise. */
export const PHONE_DEVICE_KEY_ERROR_COPY: Readonly<Record<string, PhoneKeyCopyV1>> = {
  user_cancelled: { zh: '你取消了确认。', en: 'You cancelled the confirmation.' },
  no_lock_screen: { zh: '请先给手机设置锁屏密码，再登记。', en: 'Set a screen lock on this phone first.' },
  key_not_hardware_backed: { zh: '这台手机没有可用的安全硬件，不能登记。', en: 'This phone has no usable secure hardware.' },
  secure_enclave_unavailable: { zh: '这台设备没有安全隔区，不能登记。', en: 'This device has no Secure Enclave.' },
  key_invalidated: { zh: '手机的指纹或面容有变化，原来的钥匙已失效，请重新登记。', en: 'The fingerprints or face on this phone changed; register again with a new key.' },
  user_not_authenticated: { zh: '确认已过期，请再试一次。', en: 'The confirmation timed out. Try again.' },
  network: { zh: '连不上 Agentrix，请检查网络后重试。', en: 'Could not reach Agentrix. Check the network and try again.' },
  pair_ticket_rejected: { zh: '服务器没有给出配对票据，请重新登录后再试。', en: 'The server gave no pairing ticket. Sign in again and retry.' },
  pair_rejected: { zh: '服务器没有接受配对。', en: 'The server did not accept the pairing.' },
  pair_device_mismatch: { zh: '服务器返回的设备和这台手机对不上，已停止。', en: "The server's device does not match this phone; stopped." },
  devices_rejected: { zh: '读不到你的设备列表，请稍后再试。', en: 'Could not read your devices. Try again later.' },
  device_not_owned: { zh: '这台手机不在你的设备列表里，已停止。', en: 'This phone is not in your devices; stopped.' },
  signer_rejected: { zh: '服务器没有接受这把钥匙。', en: 'The server did not accept the key.' },
  signer_mismatch: { zh: '服务器登记的钥匙不是这台手机的，已停止。', en: "The server's key is not this phone's; stopped." },
  unexpected_response: { zh: '服务器的回答看不懂，已停止。', en: 'The server answer could not be read; stopped.' },
  signature_invalid: { zh: '钥匙的签名格式不对，已停止。', en: 'The key signature was malformed; stopped.' },
  sign_failed: { zh: '钥匙没能签名，请再试一次。', en: 'The key could not sign. Try again.' },
  key_invalid: { zh: '钥匙的公钥格式不对，已停止。', en: 'The public key was malformed; stopped.' },
  key_unavailable: { zh: '手机的钥匙用不了，请稍后再试。', en: 'The key on this phone is not available. Try again later.' },
  no_key: { zh: '这台手机还没有钥匙。', en: 'This phone has no key yet.' },
  unavailable: { zh: '这个版本还不能登记手机。', en: 'This version cannot register the phone.' },
};

export function phoneDeviceKeyErrorText(code: unknown): PhoneKeyCopyV1 {
  return (typeof code === 'string' && PHONE_DEVICE_KEY_ERROR_COPY[code]) || { zh: '没有登记成功，请稍后再试。', en: 'Not registered. Try again later.' };
}

/** 这台手机 → tell the Agent what it can do (phoneCapabilityDeclaration.ts `declarePhoneCapabilities`). */
export const PHONE_DECLARE_COPY = {
  explain: {
    zh: '告诉 Agent 这台手机现在能做什么：能不能收到推送、能不能由你本人确认、钥匙在不在安全硬件里。15 分钟内有效，Agent 据此决定要不要把事情交给这台手机。要用钥匙签一次名，会请你确认。',
    en: 'Tells your Agent what this phone can do right now: whether it gets push notifications, whether you can confirm on it, whether its key is in secure hardware. Valid for 15 minutes; your Agent uses it to decide whether to hand this phone a task. The key signs once, so you will be asked to confirm.',
  },
  declare: { zh: '告诉 Agent 这台手机能做什么', en: 'Tell your Agent what this phone can do' },
  declaring: { zh: '正在告诉 Agent…', en: 'Telling your Agent…' },
  prompt: { zh: '确认把这台手机能做的事告诉 Agent', en: 'Confirm telling your Agent what this phone can do' },
  failedTitle: { zh: '没有告诉 Agent', en: 'Your Agent was not told' },
} as const;

export function phoneDeclaredText(minutesLeft: number): PhoneKeyCopyV1 {
  return { zh: `已告诉 Agent，${minutesLeft} 分钟内有效`, en: `Your Agent knows; valid for ${minutesLeft} min` };
}

export const PHONE_DECLARE_FAILURE_COPY: Readonly<Record<PhoneDeclareFailureReason, PhoneKeyCopyV1>> = {
  off: { zh: '平台还没开放设备网。', en: 'The device mesh is not open on the platform yet.' },
  not_enrolled: { zh: '先把这台手机登记为你的设备。', en: 'Register this phone as your device first.' },
  no_agent: { zh: '先选一个 Agent。', en: 'Pick an Agent first.' },
  invalid: { zh: '这台手机的信息不完整，什么都没发。', en: "This phone's details are incomplete; nothing was sent." },
  binding_closed: { zh: '平台还没开放手机接入，或者当前的 Agent 不在你名下。', en: 'Phones cannot connect on the platform yet, or this Agent is not yours.' },
  binding_rejected: { zh: '服务器没有让这台手机接入，钥匙可能已经失效，请重新登记后再试。', en: 'The server did not let this phone connect; its key may no longer be valid. Register again and retry.' },
  binding_unreadable: { zh: '服务器的回答看不懂，什么都没发。', en: "The server answer could not be read; nothing was sent." },
  user_cancelled: { zh: '你取消了确认，什么都没发。', en: 'You cancelled; nothing was sent.' },
  sign_failed: { zh: '钥匙没能签名，请再试一次。', en: 'The key could not sign. Try again.' },
  network: { zh: '连不上 Agentrix，请检查网络后重试。', en: 'Could not reach Agentrix. Check the network and try again.' },
  rejected: { zh: '服务器没有接受这次上报，请再试一次。', en: 'The server did not accept it. Try again.' },
};
