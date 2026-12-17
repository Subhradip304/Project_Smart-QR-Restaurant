import { useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { useGoogleLogin } from '@react-oauth/google';
import { Eye, EyeOff, X } from 'lucide-react';
import { SignInPage } from '../components/ui/sign-in';

const API = import.meta.env.VITE_API_URL || 'http://localhost:5000';

async function api(path: string, options: RequestInit = {}) {
  const response = await fetch(`${API}${path}`, {
    ...options,
    headers: { 'Content-Type': 'application/json', ...options.headers }
  });
  if (!response.ok) {
    throw new Error((await response.json().catch(() => ({ message: 'Request failed' }))).message);
  }
  return response.json();
}

export default function LoginPage() {
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const [registrationOpen, setRegistrationOpen] = useState(false);
  const [registrationLoading, setRegistrationLoading] = useState(false);
  const [registrationError, setRegistrationError] = useState('');
  const [showRegistrationPassword, setShowRegistrationPassword] = useState(false);
  const [registrationRole, setRegistrationRole] = useState('waiter');

  const login = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    try {
      const data = await api('/api/auth/login', { method: 'POST', body: JSON.stringify({ email: form.get('email'), password: form.get('password') }) });
      localStorage.setItem('smartqr_token', data.token);
      localStorage.setItem('smartqr_user', JSON.stringify(data.user));
      navigate(`/${data.user.role}`);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const google = async (accessToken: string) => {
    try {
      setError('');
      const data = await api('/api/auth/google', { method: 'POST', body: JSON.stringify({ accessToken }) });
      localStorage.setItem('smartqr_token', data.token);
      localStorage.setItem('smartqr_user', JSON.stringify(data.user));
      navigate(`/${data.user.role}`);
    } catch (e) {
      setError((e as Error).message);
    }
  };

  const startGoogleLogin = useGoogleLogin({
    onSuccess: async tokenResponse => {
      if (!tokenResponse.access_token) {
        setError('Google sign-in did not return an access token. Please try again.');
        return;
      }
      await google(tokenResponse.access_token);
    },
    onError: errorResponse => {
      setError(errorResponse.error_description || errorResponse.error || 'Google sign-in popup failed. Please try again.');
    },
    onNonOAuthError: errorResponse => {
      const message = errorResponse.type === 'popup_closed'
        ? 'Google sign-in was cancelled before it finished.'
        : errorResponse.type === 'popup_failed_to_open'
          ? 'The Google sign-in popup could not be opened. Check your browser popup settings and try again.'
          : 'Google sign-in could not be completed. Please try again.';
      setError(message);
    }
  });

  const quickFill = (email: string, password: string) => {
    const form = document.querySelector<HTMLFormElement>('form');
    if (!form) return;
    (form.elements.namedItem('email') as HTMLInputElement).value = email;
    (form.elements.namedItem('password') as HTMLInputElement).value = password;
  };

  const register = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setRegistrationLoading(true);
    setRegistrationError('');
    try {
      const data = await api('/api/auth/register', {
        method: 'POST',
        body: JSON.stringify({
          name: form.get('name'),
          email: form.get('email'),
          password: form.get('password'),
          role: form.get('role') || 'waiter',
          inviteCode: form.get('inviteCode')
        })
      });
      localStorage.setItem('smartqr_token', data.token);
      localStorage.setItem('smartqr_user', JSON.stringify(data.user));
      setRegistrationOpen(false);
      navigate(`/${data.user.role}`);
    } catch (e) {
      setRegistrationError((e as Error).message);
    } finally {
      setRegistrationLoading(false);
    }
  };

  return (
    <div>
      {error && <div role="alert" aria-live="assertive" className="fixed top-4 left-1/2 z-50 -translate-x-1/2 rounded-xl bg-red-600 px-4 py-2 text-sm text-white">{error}</div>}
      <SignInPage
        title={<span>Smart Dine <b className="text-violet-500">Staff</b></span>}
        description="Owner, kitchen and waiter access"
        heroImageSrc="https://images.unsplash.com/photo-1517248135467-4c7edcad34c4?w=1200"
        testimonials={[
          { avatarSrc: 'https://i.pravatar.cc/100?img=12', name: 'Aarav', handle: 'Restaurant Owner', text: 'Service is faster than ever.' },
          { avatarSrc: 'https://i.pravatar.cc/100?img=32', name: 'Meera', handle: 'Head Chef', text: 'The kitchen board keeps us in sync.' },
          { avatarSrc: 'https://i.pravatar.cc/100?img=47', name: 'Rohan', handle: 'Floor Manager', text: 'Guests get effortless service.' }
        ]}
        onSignIn={login}
        quickFill={quickFill}
        onCreateAccount={() => { setRegistrationError(''); setRegistrationRole('waiter'); setRegistrationOpen(true); }}
        onGoogleSignIn={() => {
          setError('');
          if (!import.meta.env.VITE_GOOGLE_CLIENT_ID) {
            setError('VITE_GOOGLE_CLIENT_ID is missing in client/.env. Restart Vite after adding it.');
            return;
          }
          startGoogleLogin();
        }}
      />

      {registrationOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/70 p-4 backdrop-blur-sm" role="dialog" aria-modal="true" aria-labelledby="create-account-title">
          <div className="w-full max-w-md rounded-3xl border border-white/10 bg-slate-950/95 p-6 text-white shadow-2xl">
            <div className="mb-5 flex items-start justify-between">
              <div>
                <h2 id="create-account-title" className="text-2xl font-semibold">Create Account</h2>
                <p className="mt-1 text-sm text-slate-400">Add your staff profile</p>
              </div>
              <button type="button" onClick={() => setRegistrationOpen(false)} aria-label="Close" className="rounded-lg p-2 text-slate-400 hover:bg-white/10 hover:text-white"><X size={20}/></button>
            </div>
            {registrationError && <div className="mb-4 rounded-xl border border-red-400/30 bg-red-500/10 px-4 py-3 text-sm text-red-300">{registrationError}</div>}
            <form onSubmit={register} className="space-y-4">
              <div>
                <label htmlFor="registration-name" className="mb-1.5 block text-sm text-slate-300">Full Name</label>
                <input id="registration-name" name="name" type="text" required autoComplete="name" className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 outline-none focus:border-violet-400" placeholder="Enter full name"/>
              </div>
              <div>
                <label htmlFor="registration-email" className="mb-1.5 block text-sm text-slate-300">Email Address</label>
                <input id="registration-email" name="email" type="email" required autoComplete="email" className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 outline-none focus:border-violet-400" placeholder="name@restaurant.com"/>
              </div>
              <div>
                <label htmlFor="registration-password" className="mb-1.5 block text-sm text-slate-300">Password</label>
                <div className="relative">
                  <input id="registration-password" name="password" type={showRegistrationPassword ? 'text' : 'password'} required minLength={6} autoComplete="new-password" className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 pr-12 outline-none focus:border-violet-400" placeholder="Minimum 6 characters"/>
                  <button type="button" onClick={() => setShowRegistrationPassword(value => !value)} aria-label={showRegistrationPassword ? 'Hide password' : 'Show password'} className="absolute inset-y-0 right-3 text-slate-400">{showRegistrationPassword ? <EyeOff size={18}/> : <Eye size={18}/>}</button>
                </div>
              </div>
              <div>
                <label htmlFor="registration-role" className="mb-1.5 block text-sm text-slate-300">Staff Role</label>
                <select id="registration-role" name="role" value={registrationRole} onChange={event => setRegistrationRole(event.target.value)} className="w-full rounded-xl border border-white/10 bg-slate-900 px-4 py-3 outline-none focus:border-violet-400">
                  <option value="admin">Owner / Admin</option>
                  <option value="kitchen">Kitchen Chef</option>
                  <option value="waiter">Waiter</option>
                </select>
              </div>
              {registrationRole === 'admin' && (
                <div>
                  <label htmlFor="registration-invite-code" className="mb-1.5 block text-sm text-slate-300">Admin Invite Code</label>
                  <input id="registration-invite-code" name="inviteCode" type="password" autoComplete="off" required className="w-full rounded-xl border border-white/10 bg-white/5 px-4 py-3 outline-none focus:border-violet-400" placeholder="Enter the owner-provided invite code"/>
                </div>
              )}
              <div className="flex gap-3 pt-2">
                <button type="button" onClick={() => setRegistrationOpen(false)} className="flex-1 rounded-xl border border-white/10 py-3 text-slate-300 hover:bg-white/5">Cancel</button>
                <button type="submit" disabled={registrationLoading} className="flex-1 rounded-xl bg-violet-600 py-3 font-semibold hover:bg-violet-500 disabled:cursor-not-allowed disabled:opacity-60">{registrationLoading ? 'Creating account...' : 'Create Account'}</button>
              </div>
            </form>
          </div>
        </div>
      )}

    </div>
  );
}
