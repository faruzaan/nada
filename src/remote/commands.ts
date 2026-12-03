import { api } from '../api';

export type RemoteCommandType =
  | 'play'
  | 'pause'
  | 'toggle'
  | 'next'
  | 'prev'
  | 'seek'
  | 'volume'
  | 'mute'
  | 'shuffle'
  | 'repeat'
  | 'transfer'
  | 'jump'
  | 'remove'
  | 'clearQueue';

export async function sendRemoteCommand(
  targetDeviceId: string,
  type: RemoteCommandType,
  payload?: unknown,
): Promise<void> {
  await api.post(`/api/devices/${encodeURIComponent(targetDeviceId)}/command`, {
    type,
    payload,
  });
}
