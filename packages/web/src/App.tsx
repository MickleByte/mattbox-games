import { Art } from './Art';
import { type BackendStatus, useBackendCheck } from './useBackendCheck';

const STATUS_TEXT: Record<BackendStatus, string> = {
  connecting: 'Warming up the crowd…',
  ready: 'The stage is ready.',
  lost: 'We lost the stage. Refresh to try again.',
};

export function App() {
  const status = useBackendCheck();
  return (
    <main className="welcome">
      <h1 className="marquee">Mattbox</h1>
      <Art name={status === 'lost' ? 'bag-sad' : 'bag-calm'} />
      <p role="status">{STATUS_TEXT[status]}</p>
    </main>
  );
}
