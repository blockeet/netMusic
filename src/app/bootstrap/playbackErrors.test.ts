import { playbackErrorMessage } from './playbackErrors';

it('distinguishes failed retrieval, unmatched songs and unavailable local files', () => {
    expect(playbackErrorMessage('unmatched', 'demo')).toBe(
        'feedback.playback.unmatched',
    );
    expect(playbackErrorMessage('sourceFailure', 'demo')).toBe(
        'feedback.playback.sourceFailure',
    );
    expect(playbackErrorMessage('sourceUnavailable', 'demo')).toBe(
        'feedback.playback.sourceUnavailable',
    );
    expect(playbackErrorMessage('sourceUnavailable', '本地')).toBe(
        'feedback.playback.localFileUnavailable',
    );
});
