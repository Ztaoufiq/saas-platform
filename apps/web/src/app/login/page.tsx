import { apiUrl } from '@/lib/api-config';

export default function LoginPage() {
  return (
    <section>
      <h1>Connexion</h1>
      <p>
        <a
          href={apiUrl('/auth/login')}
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
