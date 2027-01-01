import type React from 'react';

const ATTR = 'data-backdrop-pressed';

/**
 * Use together with handleBackdropClick on a modal backdrop element so clicking
 * directly on the backdrop closes the modal, while starting a mouse selection
 * or drag inside the modal and releasing outside NEVER closes it.
 */
export const handleBackdropMouseDown = (e: React.MouseEvent<HTMLElement>) => {
  if (e.target === e.currentTarget) {
    e.currentTarget.setAttribute(ATTR, '1');
  } else {
    e.currentTarget.removeAttribute(ATTR);
  }
};

export const handleBackdropClick = (
  e: React.MouseEvent<HTMLElement>,
  onClose: () => void
) => {
  const startedHere = e.currentTarget.getAttribute(ATTR) === '1';
  e.currentTarget.removeAttribute(ATTR);
  if (startedHere && e.target === e.currentTarget) {
    onClose();
  }
};
