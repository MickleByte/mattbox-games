type Props = {
  /** How many are ticked, and how many of those the search and filter are hiding. */
  count: number;
  hidden: number;
  /** Ticked, but no longer in the list under that wording. */
  reworded: string[];
  busy: boolean;
  onSwitch: (enabled: boolean) => void;
  onClear: () => void;
};

/** What can be done with everything that is ticked. */
export function TickedBar({ count, hidden, reworded, busy, onSwitch, onClear }: Props) {
  if (count === 0 && reworded.length === 0) return null;
  return (
    <section className="admin-card admin-ticked" aria-label="Ticked prompts">
      <div role="status">
        <p>
          <strong>{count} ticked</strong>
          {hidden > 0 && `, ${hidden} not showing`}
        </p>
        {reworded.length > 0 && (
          <p className="admin-reworded">
            Left out, because the wording has changed:{' '}
            {reworded.map((text) => `“${text}”`).join(', ')}
          </p>
        )}
      </div>
      {count > 0 && (
        <>
          <button type="button" disabled={busy} onClick={() => onSwitch(true)}>
            Switch on
          </button>
          <button type="button" disabled={busy} onClick={() => onSwitch(false)}>
            Switch off
          </button>
        </>
      )}
      <button type="button" onClick={onClear}>
        Clear
      </button>
    </section>
  );
}
