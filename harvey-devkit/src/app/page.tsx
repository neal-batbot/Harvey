export default function HomePage() {
  return (
    <main style={{ maxWidth: 720, margin: '48px auto', padding: 16, fontFamily: 'sans-serif' }}>
      <h1 style={{ marginTop: 0 }}>Harvey DevKit</h1>
      <p>Development entry for API + web admin testing.</p>
      <ul>
        <li>
          <a href="/sign-in">Sign In / Sign Up</a>
        </li>
        <li>
          <a href="/admin">Admin Panel</a>
        </li>
        <li>
          <a href="/api/health">API Health</a>
        </li>
      </ul>
    </main>
  );
}
