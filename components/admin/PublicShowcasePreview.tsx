import React from 'react';
import { SocietyEvent } from '../../types';
import { PublicShowcase, PublicSocietyRecord } from '../PublicShowcase';

interface PublicShowcasePreviewProps {
  events: SocietyEvent[];
  societies: PublicSocietyRecord[];
  totalResultsCount: number;
  isReleaseEnabled?: boolean;
  onExit: () => void;
  onOpenRealPortal?: () => void;
}

export const PublicShowcasePreview: React.FC<PublicShowcasePreviewProps> = ({
  events,
  societies,
  totalResultsCount,
  isReleaseEnabled = false,
  onExit,
  onOpenRealPortal,
}) => {
  return (
    <PublicShowcase
      isPreview
      isReleaseEnabled={isReleaseEnabled}
      events={events}
      societies={societies}
      totalResultsCount={totalResultsCount}
      onExitPreview={onExit}
      onOpenPortal={onOpenRealPortal}
    />
  );
};

export default PublicShowcasePreview;
