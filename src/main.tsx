import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {LanguageProvider} from './utils/i18n.tsx';
import {FeedbackProvider} from './utils/uiFeedback.tsx';

createRoot(document.getElementById('root')!).render(
  <LanguageProvider>
    <FeedbackProvider>
      <App />
    </FeedbackProvider>
  </LanguageProvider>
);
