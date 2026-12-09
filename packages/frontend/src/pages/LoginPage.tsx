import React, { useState } from 'react';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { loginSchema, signupSchema, type LoginRequest, type SignupRequest } from '@my-app/shared';
import { useNavigate, useLocation } from 'react-router-dom';
import client from '../lib/hc';
import AppIcon from '../components/AppIcon';
import FoopeMark from '../components/FoopeMark';
import GoogleSignIn from '../components/GoogleSignIn';
import { restoreAuthSession } from '../lib/authSession';
import { androidLoginReturn } from '../lib/androidApp';
import { battleNotificationFromSearch, battleNotificationPath } from '../lib/battleNotificationNavigation';

const LoginPage: React.FC = () => {
  const [isSignup, setIsSignup] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [googleBusy, setGoogleBusy] = useState(false);
  
  const handleError = (err: any) => {
    if (typeof err === 'string') return setError(err);
    if (err && typeof err === 'object') {
      const parts = [];
      if (err.error) parts.push(err.error);
      if (err.details) parts.push(`詳細: ${err.details}`);
      if (err.hint) parts.push(`ヒント: ${err.hint}`);
      if (parts.length > 0) return setError(parts.join('\n'));
    }
    setError(JSON.stringify(err));
  };

  const navigate = useNavigate();
  const location = useLocation();
  const finishLogin = (result: Parameters<typeof restoreAuthSession>[0]) => {
    const destination = restoreAuthSession(result);
    const battleId = battleNotificationFromSearch(location.search);
    navigate(androidLoginReturn(location.search) || (battleId && battleNotificationPath(battleId)) || destination);
  };

  const loginForm = useForm<LoginRequest>({
    resolver: zodResolver(loginSchema),
  });

  const signupForm = useForm<SignupRequest>({
    resolver: zodResolver(signupSchema),
  });
  const passwordBusy = loginForm.formState.isSubmitting || signupForm.formState.isSubmitting;

  const onLogin = async (data: LoginRequest) => {
    if (googleBusy) return;
    console.log('Login attempt:', data.loginId);
    setError(null);
    try {
      const res = await client.api.auth.login.$post({ json: data });
      const result = await res.json();
      
      if (!res.ok || 'error' in result) {
        handleError(result);
      } else {
        finishLogin(result);
      }
    } catch (e) {
      console.error('Login error:', e);
      handleError('サーバーとの通信に失敗しました。');
    }
  };

  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  const onSignup = async (data: SignupRequest) => {
    if (googleBusy) return;
    console.log('Signup attempt:', data.loginId);
    setError(null);
    setSuccessMessage(null);
    try {
      const res = await client.api.auth.signup.$post({ json: data });
      const result = await res.json();
      
      if (!res.ok || 'error' in result) {
        handleError(result);
      } else {
        setSuccessMessage('アカウントを作成しました。ログインしてください。');
        setIsSignup(false);
        signupForm.reset();
      }
    } catch (e) {
      console.error('Signup error:', e);
      setError('サーバーとの通信に失敗しました。');
    }
  };

  return (
    <div className="pp-login-page" style={{
      minHeight: '100vh',
      backgroundColor: '#030303',
      backgroundImage: 'radial-gradient(circle at 50% 50%, rgba(0, 255, 136, 0.07) 0%, transparent 60%)',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'center',
      padding: '1.5rem',
      boxSizing: 'border-box'
    }}>
      <div className="cyber-glass pp-login-card" style={{
        width: '100%',
        maxWidth: '420px',
        padding: '2.5rem 2rem',
        borderRadius: '24px',
        boxShadow: '0 20px 80px rgba(0,0,0,0.8), 0 0 40px rgba(0,255,136,0.02)',
        boxSizing: 'border-box'
      }}>
        <div style={{display:'flex',justifyContent:'center'}}><FoopeMark size={80}/></div>
        <h1 style={{ 
          fontSize: '2.2rem',
          fontWeight: '900',
          marginBottom: '0.3rem',
          textAlign: 'center',
          background: 'linear-gradient(45deg, #00ff88, #00d4ff)',
          WebkitBackgroundClip: 'text',
          WebkitTextFillColor: 'transparent',
          fontFamily: "'Outfit', sans-serif",
          letterSpacing: '-0.03em',
          filter: 'drop-shadow(0 0 10px rgba(0,255,136,0.25))'
        }}>
          foope
        </h1>
        <p className="pp-login-subtitle" style={{ color: '#8a8a93', textAlign: 'center', marginBottom: '2rem', fontSize: '0.85rem', fontWeight: 500 }}>
          {isSignup ? 'アカウントを作成して、走り出そう。' : '走って、囲んで、街を自分の色に。'}
        </p>
 
        {error && (
          <div style={{ backgroundColor: 'rgba(255,68,68,0.08)', color: '#ff4444', padding: '0.9rem', borderRadius: '12px', marginBottom: '1.5rem', fontSize: '0.8rem', border: '1px solid rgba(255,68,68,0.2)', whiteSpace: 'pre-wrap', lineHeight: '1.4' }}>
            <AppIcon name="warning" /> {error}
          </div>
        )}
 
        {successMessage && (
          <div style={{ backgroundColor: 'rgba(0,255,136,0.08)', color: '#00ff88', padding: '0.9rem', borderRadius: '12px', marginBottom: '1.5rem', fontSize: '0.8rem', border: '1px solid rgba(0,255,136,0.2)', lineHeight: '1.4' }}>
            <AppIcon name="success" /> {successMessage}
          </div>
        )}
 
        <GoogleSignIn
          onSignedIn={finishLogin}
          onPasswordLogin={() => { setIsSignup(false); document.querySelector<HTMLInputElement>('input[name="loginId"]')?.focus(); }}
          disabled={passwordBusy}
          onBusyChange={setGoogleBusy}
        />
        <div className="pp-login-divider">ID・パスワードを使う</div>
        <form onSubmit={isSignup ? signupForm.handleSubmit(onSignup) : loginForm.handleSubmit(onLogin)} style={{ display: 'flex', flexDirection: 'column', gap: '1.2rem' }}>
          <fieldset disabled={googleBusy || passwordBusy} style={{ border: 0, padding: 0, margin: 0, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '1.2rem' }}>
          {isSignup && (
            <div>
              <label htmlFor="signup-age" style={labelStyle}>年齢</label>
              <input id="signup-age" type="number" inputMode="numeric" min={1} max={120}
                {...signupForm.register('age', { valueAsNumber: true })} style={inputStyle} placeholder="例：20" />
              <small style={{ color: '#aab2c0', display: 'block', marginTop: 6 }}>他のユーザーには年齢そのものではなく、年代だけが表示されます。</small>
              {signupForm.formState.errors.age && <span style={errorStyle}>{signupForm.formState.errors.age.message}</span>}
            </div>
          )}
          {isSignup && (
            <div>
              <label htmlFor="signup-name" style={labelStyle}>表示名</label>
              <input id="signup-name" autoComplete="nickname" {...signupForm.register('name')} style={inputStyle} placeholder="山田 太郎" />
              {signupForm.formState.errors.name && <span style={errorStyle}>{signupForm.formState.errors.name.message}</span>}
            </div>
          )}
          <div>
            <label htmlFor="account-login-id" style={labelStyle}>ログインID</label>
            <input id="account-login-id" autoComplete="username" autoCapitalize="none" {...(isSignup ? signupForm.register('loginId') : loginForm.register('loginId'))} style={inputStyle} placeholder="username" />
            {(isSignup ? signupForm.formState.errors.loginId : loginForm.formState.errors.loginId) && (
              <span style={errorStyle}>{(isSignup ? signupForm.formState.errors.loginId : loginForm.formState.errors.loginId)?.message}</span>
            )}
          </div>
          <div>
            <label htmlFor="account-password" style={labelStyle}>パスワード</label>
            <input id="account-password" autoComplete={isSignup?"new-password":"current-password"} type="password" {...(isSignup ? signupForm.register('password') : loginForm.register('password'))} style={inputStyle} placeholder="••••••••" />
            {(isSignup ? signupForm.formState.errors.password : loginForm.formState.errors.password) && (
              <span style={errorStyle}>{(isSignup ? signupForm.formState.errors.password : loginForm.formState.errors.password)?.message}</span>
            )}
          </div>
 
          <button type="submit" style={{ 
            backgroundColor: '#00ff88',
            color: '#000',
            border: 'none',
            padding: '1rem',
            borderRadius: '14px',
            fontWeight: '800',
            cursor: 'pointer',
            marginTop: '0.8rem',
            fontSize: '1rem',
            transition: 'all 0.2s ease',
            boxShadow: '0 8px 24px rgba(0,255,136,0.2)'
          }}
          onMouseEnter={e => {
            e.currentTarget.style.transform = 'translateY(-1px)';
            e.currentTarget.style.boxShadow = '0 12px 30px rgba(0,255,136,0.35)';
          }}
          onMouseLeave={e => {
            e.currentTarget.style.transform = 'translateY(0)';
            e.currentTarget.style.boxShadow = '0 8px 24px rgba(0,255,136,0.2)';
          }}
          >
            {isSignup ? 'アカウントを作成' : 'ログインして開始'}
          </button>
          </fieldset>
        </form>

 

        <p className="pp-login-route-link" style={{textAlign:'center',marginTop:24}}><a href="/contribute-route" style={{color:'#8ed7ff'}}>走行ルートを提供（登録不要）</a></p>
        <div className="pp-login-switch" style={{ marginTop: '2.2rem', textAlign: 'center', fontSize: '0.85rem' }}>
          <button 
            type="button"
            disabled={googleBusy || passwordBusy}
            onClick={() => setIsSignup(!isSignup)} 
            style={{ background: 'none', border: 'none', color: '#00d4ff', cursor: 'pointer', fontWeight: '700', transition: '0.2s' }}
            onMouseEnter={e => e.currentTarget.style.color = '#00ff88'}
            onMouseLeave={e => e.currentTarget.style.color = '#00d4ff'}
          >
            {isSignup ? 'アカウントをお持ちの方はログイン' : 'はじめての方はアカウントを作成'}
          </button>
        </div>
      </div>
    </div>
  );
};
 
const labelStyle: React.CSSProperties = { display: 'block', fontSize: '0.8rem', color: '#8a8a93', marginBottom: '0.5rem', fontWeight: '700', letterSpacing: '0.02em' };
const inputStyle: React.CSSProperties = { width: '100%', backgroundColor: 'rgba(5, 5, 5, 0.75)', border: '1px solid rgba(255,255,255,0.08)', borderRadius: '12px', padding: '0.9rem', color: '#fff', fontSize: '1rem', boxSizing: 'border-box' };
const errorStyle: React.CSSProperties = { color: '#ff4444', fontSize: '0.75rem', marginTop: '0.3rem', display: 'block', fontWeight: '500' };
 
export default LoginPage;
