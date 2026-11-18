import React from 'react';
import { LegalView } from './LegalView';

interface TermsViewProps {
  onBack: () => void;
  onNavigate: (path: '/privacy' | '/terms') => void;
}

export const TermsView: React.FC<TermsViewProps> = (props) => (
  <LegalView {...props} source="terms.html" title="תנאי שימוש" />
);
