import React from 'react';
import { LegalView } from './LegalView';

interface PrivacyViewProps {
  onBack: () => void;
  onNavigate: (path: '/privacy' | '/terms') => void;
}

export const PrivacyView: React.FC<PrivacyViewProps> = (props) => (
  <LegalView {...props} source="privacy.html" title="מדיניות פרטיות" />
);
