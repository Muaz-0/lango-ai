import type { ReactNode } from 'react';

// Native apps have no phone frame, so FrameModal always uses a regular Modal there.
export const createPortal: ((node: ReactNode, host: Element) => ReactNode) | null = null;
