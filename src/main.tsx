import {createRoot} from 'react-dom/client';
import App from './App.tsx';
import './index.css';
import {observeDisplayMetrics} from './utils/accentTheme.ts';

observeDisplayMetrics();

createRoot(document.getElementById('root')!).render(<App />);
