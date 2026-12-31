import '@fontsource/grandstander/700.css';
import '@fontsource/grandstander/900.css';
import '@fontsource/shrikhand/400.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App, roomInLink } from './App';
import { ShowClient } from './ShowClient';
import './theme.css';
import './phone/phone.css';
import './tv/tv.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root');

const client = new ShowClient(roomInLink());
client.start();
createRoot(root).render(
  <StrictMode>
    <App client={client} />
  </StrictMode>,
);
