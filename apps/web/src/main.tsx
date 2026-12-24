import './api/withoutEval.ts';
import './styles/fonts.css';
import './styles/global.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App.tsx';
import { startTheme } from './theme/theme.ts';

const root = document.getElementById('root');
if (!root) throw new TypeError('index.html has no #root element');

startTheme();
createRoot(root).render(
	<StrictMode>
		<App />
	</StrictMode>,
);
