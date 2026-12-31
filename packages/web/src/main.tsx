import '@fontsource/grandstander/700.css';
import '@fontsource/grandstander/900.css';
import '@fontsource/shrikhand/400.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { AdminPage } from './admin/AdminPage';
import { roomInLink } from './link';
import { ShowClient } from './ShowClient';
import './theme.css';
import './phone/phone.css';
import './tv/tv.css';
import './admin/admin.css';

const root = document.getElementById('root');
if (!root) throw new Error('Missing #root');

function startShow() {
  const client = new ShowClient(roomInLink());
  client.start();
  return <App client={client} />;
}

const isAdmin = new URLSearchParams(window.location.search).has('admin');
createRoot(root).render(<StrictMode>{isAdmin ? <AdminPage /> : startShow()}</StrictMode>);
