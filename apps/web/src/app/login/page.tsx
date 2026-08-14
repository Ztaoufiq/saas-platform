const API_URL = process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:3001/api/v1';

export default function LoginPage() {
  return (
    <section>
      <h1>Connexion</h1>
      <p>
        <a
          href={`${API_URL}/auth/login`}
          style={{
            display: 'inline-block',
            padding: '0.6rem 1.2rem',
            background: '#0a0a0a',
            color: '#fff',
            borderRadius: 6,
            textDecoration: 'none',
          }}
        >
          Se connecter avec OAuth2
        </a>
      </p>
    </section>
  );
}
