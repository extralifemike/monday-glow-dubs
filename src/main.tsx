import { createRoot } from 'react-dom/client';
import { App } from './App';
import './styles.css';

// Leave room for Netlify's floating badge on netlify.app addresses (see styles.css).
if (location.hostname.endsWith('.netlify.app')) document.documentElement.classList.add('nf-badge');

createRoot(document.getElementById('root')!).render(<App />);
