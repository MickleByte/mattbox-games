export type Finding = {
  blocking: boolean;
  file: string;
  line: number;
  title: string;
  detail: string;
};

export type Review =
  { outcome: 'pass' | 'fail'; summary: string; findings: Finding[] } | { outcome: 'unavailable' };

export const MARKER = '<!-- mattbox-review';
export const MAX_FAILED_ROUNDS = 3;

const isFinding = (value: unknown): value is Finding => {
  if (typeof value !== 'object' || value === null) return false;
  const f = value as Record<string, unknown>;
  return (
    typeof f.blocking === 'boolean' &&
    typeof f.file === 'string' &&
    Number.isInteger(f.line) &&
    typeof f.title === 'string' &&
    typeof f.detail === 'string'
  );
};

/** Reads the reviewer's answer. Anything other than a complete, consistent pass is not a pass. */
export function parseReview(raw: string): Review {
  let data: unknown;
  try {
    data = JSON.parse(raw);
  } catch {
    return { outcome: 'unavailable' };
  }
  if (typeof data !== 'object' || data === null) return { outcome: 'unavailable' };

  const { verdict, summary, findings } = data as Record<string, unknown>;
  if (
    (verdict !== 'pass' && verdict !== 'fail') ||
    typeof summary !== 'string' ||
    !Array.isArray(findings) ||
    !findings.every(isFinding)
  ) {
    return { outcome: 'unavailable' };
  }
  const passed = verdict === 'pass' && !findings.some((finding) => finding.blocking);
  return { outcome: passed ? 'pass' : 'fail', summary, findings };
}

/** Stops review text from pinging people on GitHub. */
const quiet = (text: string) => text.replaceAll('@', '@\u200b');

function list(heading: string, findings: Finding[]): string {
  if (findings.length === 0) return '';
  const items = findings.map(({ file, line, title, detail }) => {
    const place = line > 0 ? `${file}:${line}` : file;
    return `- **${quiet(title)}** (\`${place.replaceAll('`', '')}\`)\n  ${quiet(detail).replaceAll('\n', '\n  ')}`;
  });
  return `\n\n### ${heading}\n\n${items.join('\n')}`;
}

export function formatComment(review: Review, sha: string): string {
  const head = `${MARKER} outcome=${review.outcome} sha=${sha} -->\n`;
  if (review.outcome === 'unavailable') {
    return `${head}## Review unavailable\n\nThe reviewer gave no usable verdict for ${sha.slice(0, 7)}. This PR waits, and the review is retried automatically.`;
  }
  const title = review.outcome === 'pass' ? 'Review passed' : 'Changes needed';
  return (
    `${head}## ${title}\n\n${quiet(review.summary)}` +
    list(
      'Blocking',
      review.findings.filter((finding) => finding.blocking),
    ) +
    list(
      'Not blocking',
      review.findings.filter((finding) => !finding.blocking),
    ) +
    `\n\nReviewed ${sha.slice(0, 7)}.`
  );
}

/** Counts failed rounds, one per commit, since the last pass. Takes comments oldest first. */
export function failedRounds(comments: string[]): number {
  const failed = new Set<string>();
  for (const comment of comments) {
    const match = comment.match(/^<!-- mattbox-review outcome=(\w+) sha=(\w+) -->/);
    if (match?.[1] === 'pass') failed.clear();
    if (match?.[1] === 'fail' && match[2]) failed.add(match[2]);
  }
  return failed.size;
}
