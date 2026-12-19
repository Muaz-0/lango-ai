import type { ReactNode } from 'react';
// eslint-disable-next-line @typescript-eslint/no-require-imports
const ReactDOM = require('react-dom') as { createPortal: (node: ReactNode, host: Element) => ReactNode };

// Web: popups opened inside the desktop phone frame are rendered into the frame's own overlay layer.
export const createPortal: ((node: ReactNode, host: Element) => ReactNode) | null = ReactDOM.createPortal;
