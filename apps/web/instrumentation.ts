// Start serveru Next.js: ostrý web nepoběží s jiným světem (začátek, konec, seed), než se kterým
// běžel poprvé (docs/code/world.md – Identita světa). Databáze jen v Node runtime.
export async function register(): Promise<void> {
  if (process.env.NEXT_RUNTIME === 'nodejs') {
    const { checkWebWorldIdentity } = await import('./lib/world-identity');
    await checkWebWorldIdentity();
  }
}
