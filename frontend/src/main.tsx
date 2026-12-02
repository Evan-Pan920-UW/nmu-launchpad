import { createRoot } from 'react-dom/client';
import '@fontsource/inter/400.css';
import '@fontsource/inter/600.css';
import '@fontsource/inter/700.css';
import AuthGate from './AuthGate';
import './styles.css';
import './system.css';

createRoot(document.getElementById('root')!).render(<AuthGate />);
