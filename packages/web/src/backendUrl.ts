/** Each deployment serves its own config.json, so one build works everywhere. */
export async function loadBackendUrl(): Promise<string> {
  const response = await fetch('/config.json');
  if (!response.ok) throw new Error(`config.json: ${response.status}`);
  return ((await response.json()) as { wsUrl: string }).wsUrl;
}
