type Props = {
  /** How many are ticked, and how many of those the search and filter are hiding. */
  count: number;
  hidden: number;
  /** Ticked, but not switched, because they are not what they were. */
  leftOut: string[];
  busy: boolean;
  onSwitch: (enabled: boolean) => void;
  onClear: () => void;
};

/** What can be done with everything that is ticked. */
export function TickedBar({ count, hidden, leftOut, busy, onSwitch, onClear }: Props) {
  if (count === 0 && leftOut.length === 0) return null;
  return (
    <section className="admin-card admin-ticked" aria-label="Ticked prompts">
      <div role="status">
        <p>
          <strong>{count} ticked</strong>
          {hidden > 0 && `, ${hidden} not showing`}
        </p>
        {leftOut.length > 0 && (
          <p className="admin-left-out">
            Left out, because of a change in the meantime:{' '}
            {leftOut.map((text) => `“${text}”`).join(', ')}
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
