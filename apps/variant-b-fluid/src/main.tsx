import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import { MotionConfig } from 'motion/react';
import App from './App';
import './styles.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <MotionConfig reducedMotion="user" transition={{ type: 'spring', duration: 0.4, bounce: 0 }}>
      <BrowserRouter><App /></BrowserRouter>
    </MotionConfig>
  </StrictMode>,
);
