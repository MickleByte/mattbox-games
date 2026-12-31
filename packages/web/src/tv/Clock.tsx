import { useEffect } from 'react';
import { sounds } from '../sound/sounds';
import { useCountdown } from '../useCountdown';

const LAST_SECONDS = 5;

/** The seconds left. The last few pulse and tick. */
export function Clock({ endsAt, className = '' }: { endsAt: number; className?: string }) {
  const seconds = useCountdown(endsAt);
  const isUrgent = seconds <= LAST_SECONDS;
  useEffect(() => {
    if (isUrgent) sounds.play(seconds > 0 ? 'tick' : 'timeUp');
  }, [isUrgent, seconds]);
  return (
    <p className={`clock ${className}`} role="timer">
      {/* A new key each second starts the pulse again. */}
      <span key={isUrgent ? seconds : 'calm'} className={isUrgent ? 'clock-urgent' : ''}>
        {seconds}
      </span>
    </p>
  );
}
