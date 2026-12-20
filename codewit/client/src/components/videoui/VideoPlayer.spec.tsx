import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it } from 'vitest';
import VideoPlayer from './VideoPlayer';

afterEach(cleanup);

describe('VideoPlayer', () => {
  it('lets YouTube popups escape the iframe sandbox without changing the embed', () => {
    render(<VideoPlayer youtube_id="rEUK0E_ZZEI" title="Collecting Hats" />);

    const player = screen.getByTitle('Collecting Hats');
    expect(player.getAttribute('src')).toBe('https://youtube.com/embed/rEUK0E_ZZEI?autoplay=0');
    expect(player.getAttribute('sandbox')?.split(/\s+/).sort()).toEqual([
      'allow-forms',
      'allow-popups',
      'allow-popups-to-escape-sandbox',
      'allow-presentation',
      'allow-same-origin',
      'allow-scripts',
    ]);
  });
});
