/** The site under test: the local stack unless BASE_URL points at a deployed one. */
export const baseUrl = process.env.BASE_URL ?? 'http://localhost:5173';
