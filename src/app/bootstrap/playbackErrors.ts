import { isLocalPlatform } from '@/utils/media';

import type { PlayerErrorCode } from '@/core/player';
import type { PlainKey } from '@/i18n';

const messages: Record<PlayerErrorCode, PlainKey> = {
    invalidItem: 'feedback.playback.invalidItem',
    cellularBlocked: 'feedback.playback.cellularBlocked',
    sourceUnavailable: 'feedback.playback.sourceUnavailable',
    unmatched: 'feedback.playback.unmatched',
    sourceFailure: 'feedback.playback.sourceFailure',
};

export function playbackErrorMessage(
    code: PlayerErrorCode,
    platform: string,
): PlainKey {
    if (code === 'sourceUnavailable' && isLocalPlatform(platform))
        return 'feedback.playback.localFileUnavailable';
    return messages[code];
}
