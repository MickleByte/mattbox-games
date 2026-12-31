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
export const MAX_FAILED_ROUNDS = 10;

/** True for an object with exactly these keys, as schema.json asks for. */
const hasOnly = (value: unknown, keys: string[]): value is Record<string, unknown> =>
  typeof value === 'object' &&
  value !== null &&
  Object.keys(value).sort().join() === [...keys].sort().join();

const isFinding = (value: unknown): value is Finding => {
  if (!hasOnly(value, ['blocking', 'file', 'line', 'title', 'detail'])) return false;
  const f = value;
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
  if (!hasOnly(data, ['verdict', 'summary', 'findings'])) return { outcome: 'unavailable' };

  const { verdict, summary, findings } = data;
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

/**
 * `round` names one answer from the reviewer, so that reporting it twice does not count twice.
 * `report` names the attempt that posted it.
 */
export function formatComment(
  review: Review,
  sha: string,
  round = 'none',
  report = 'none',
): string {
  const isAnswer = review.outcome !== 'unavailable';
  const about = `outcome=${review.outcome} sha=${sha}${isAnswer ? ` round=${round}` : ''} report=${report}`;
  const head = `${MARKER} ${about} -->\n`;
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

const parseMarker = (comment: string) => {
  const match = comment.match(
    /^<!-- mattbox-review outcome=(\w+) sha=(\w+)(?: round=([\w.]+))?(?: report=([\w.]+))? -->/,
  );
  return match && { outcome: match[1], sha: match[2], round: match[3], report: match[4] };
};

/** What this attempt at a run posted, or undefined if it posted nothing. */
export const reportedBy = (comments: string[], report: string): string | undefined =>
  comments.map(parseMarker).find((mark) => mark?.report === report)?.outcome;

/** Whether a comment says that the review of this commit was unavailable. */
export function isUnavailable(comment: string, sha: string): boolean {
  const mark = parseMarker(comment);
  return mark?.outcome === 'unavailable' && mark.sha === sha;
}

/** Counts failed rounds since the last pass. Takes comments oldest first. */
export function failedRounds(comments: string[]): number {
  const failed = new Set<string>();
  for (const comment of comments) {
    const marker = parseMarker(comment);
    if (marker?.outcome === 'pass') failed.clear();
    if (marker?.outcome === 'fail') failed.add(marker.round ?? comment);
  }
  return failed.size;
}
