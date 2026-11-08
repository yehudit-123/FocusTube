/**
 * FocusTube - dev-only preview of the UI primitives in both themes (ui-preview.html).
 */

import React from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { applyTheme, getThemeState } from '../theme/theme';
import { UiPreview } from './UiPreview';
import '../index.css';

applyTheme(getThemeState().resolved);

createRoot(document.getElementById('root')!).render(
  <React.StrictMode>
    <BrowserRouter>
      <UiPreview />
    </BrowserRouter>
  </React.StrictMode>
);
