import { Link } from 'react-router-dom';

export default function NotFoundPage() {
  return (
    <main className="auth-shell">
      <section className="auth-card not-found-card">
        <div className="auth-brand">404</div>
        <h1>Page not found</h1>
        <p>The page you are looking for does not exist or has been moved.</p>
        <Link to="/" className="btn btn-primary">
          Back to Chats
        </Link>
      </section>
    </main>
  );
}
