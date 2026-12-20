import React from 'react';
import { createRoot } from 'react-dom/client';
// This fixture intentionally renders the client component in a separate Vite root.
// eslint-disable-next-line @nx/enforce-module-boundaries
import VideoPlayer from '../../client/src/components/videoui/VideoPlayer';

const root = document.getElementById('root');
if (!root) throw new Error('YouTube player test root is missing');

createRoot(root).render(
  <VideoPlayer youtube_id="rEUK0E_ZZEI" title="Collecting Hats" />
);
