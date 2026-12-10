import { api } from '../api';
import { useRemote, type RemotePlayerState } from './store';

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
  const remote = useRemote.getState();
  if (remote.targetId === targetDeviceId) {
    remote.applyOptimistic(type, payload);
  }

  try {
    await api.post(`/api/devices/${encodeURIComponent(targetDeviceId)}/command`, {
      type,
      payload,
    });
  } catch (error) {
    if (useRemote.getState().targetId === targetDeviceId) {
      try {
        const response = await api.get<{ state: RemotePlayerState | null }>(
          `/api/devices/${encodeURIComponent(targetDeviceId)}/state`,
        );
        if (response.state) useRemote.getState().setTargetState(response.state);
      } catch {
        // keep the optimistic state until the next poll/SSE update
      }
    }
    throw error;
  }
}
