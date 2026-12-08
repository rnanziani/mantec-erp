import React, { useState, useEffect } from 'react';
import './BodegaView.css';
import './LoginForm.css';
import { apiUrl, API_BASE } from '../lib/apiClient';
import { onLoginSuccess } from '../lib/sessionAuth';

const peekButtonStyle: React.CSSProperties = {
  position: 'absolute',
  right: '8px',
  top: '50%',
  transform: 'translateY(-50%)',
  padding: '8px 10px',
  border: 'none',
  background: 'transparent',
  cursor: 'pointer',
  fontSize: '1.25rem',
  lineHeight: 1,
  borderRadius: '6px',
  color: '#555',
  minWidth: 44,
  minHeight: 44,
};

const LoginForm: React.FC = () => {
  const [formData, setFormData] = useState({
    email: '',
    password: '',
  });
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [showPasswordExpiredForm, setShowPasswordExpiredForm] = useState(false);
  const [newPasswordData, setNewPasswordData] = useState({
    password_nueva: '',
    confirmar_password: '',
  });
  const [changePasswordSuccess, setChangePasswordSuccess] = useState(false);
  const [peekLoginPassword, setPeekLoginPassword] = useState(false);
  const [peekNuevaPassword, setPeekNuevaPassword] = useState(false);
  const [peekConfirmarPassword, setPeekConfirmarPassword] = useState(false);

  useEffect(() => {
    if (!peekLoginPassword && !peekNuevaPassword && !peekConfirmarPassword) return;
    const endPeek = () => {
      setPeekLoginPassword(false);
      setPeekNuevaPassword(false);
      setPeekConfirmarPassword(false);
    };
    window.addEventListener('mouseup', endPeek);
    window.addEventListener('touchend', endPeek);
    return () => {
      window.removeEventListener('mouseup', endPeek);
      window.removeEventListener('touchend', endPeek);
    };
  }, [peekLoginPassword, peekNuevaPassword, peekConfirmarPassword]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setFormData({
      ...formData,
      [e.target.name]: e.target.value,
    });
  };

  const handleNewPasswordChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setNewPasswordData({
      ...newPasswordData,
      [e.target.name]: e.target.value,
    });
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    setError('');
    setChangePasswordSuccess(false);

    try {
      const response = await fetch(apiUrl('/auth/login'), {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(formData),
      });

      const data = await response.json();

      if (response.ok && data.success) {
        onLoginSuccess();
        localStorage.setItem('token', data.token);
        localStorage.setItem('user', JSON.stringify(data.usuario));
        window.location.href = (window.location.pathname || '/') + '#dashboard';
      } else {
        setError(data.error || 'Error en el login');
        if (data.requiereCambioPassword) {
          setShowPasswordExpiredForm(true);
        }
      }
    } catch (err) {
      console.error('Login fetch error:', err, 'API:', API_BASE);
      const isNetwork =
        err instanceof TypeError ||
        (err instanceof Error && /fetch|network|failed/i.test(err.message));
      setError(
        isNetwork
          ? `Error de conexión con ${API_BASE}. Verifique CORS/FRONTEND_URL en Render o espere el arranque del backend (plan free).`
          : 'Error de conexión. Intente nuevamente.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleChangePasswordExpired = async (e: React.FormEvent) => {
    e.preventDefault();
    if (newPasswordData.password_nueva !== newPasswordData.confirmar_password) {
      setError('Las contraseñas nuevas no coinciden');
      return;
    }
    if (newPasswordData.password_nueva.length < 8) {
      setError('La nueva contraseña debe tener al menos 8 caracteres');
      return;
    }
    setLoading(true);
    setError('');
    try {
      const response = await fetch(apiUrl('/auth/change-password-expired'), {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: formData.email,
          password_actual: formData.password,
          password_nueva: newPasswordData.password_nueva,
        }),
      });
      const data = await response.json();
      if (response.ok && data.success) {
        setChangePasswordSuccess(true);
        setShowPasswordExpiredForm(false);
        setError('');
        setFormData((prev) => ({ ...prev, password: '' }));
        setNewPasswordData({ password_nueva: '', confirmar_password: '' });
      } else {
        setError(data.error || 'Error al cambiar la contraseña');
      }
    } catch {
      setError('Error de conexión. Intente nuevamente.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="login-page">
      <div className="login-card">
        <div className="login-card-header">
          <h2>Sistema de autenticación</h2>
          <p>Ingrese sus credenciales para acceder</p>
        </div>

        {changePasswordSuccess && (
          <div className="login-alert login-alert-ok" role="status">
            Contraseña actualizada. Ya puede iniciar sesión con su nueva contraseña.
          </div>
        )}

        {showPasswordExpiredForm ? (
          <form className="login-form" onSubmit={handleChangePasswordExpired}>
            <div className="login-alert login-alert-warn" role="status">
              Por seguridad debe establecer una nueva contraseña antes de continuar
              (primer acceso, restablecimiento o vencimiento).
            </div>
            {error && (
              <div className="login-alert login-alert-error" role="alert">
                {error}
              </div>
            )}
            <div className="form-group">
              <label htmlFor="login-email-ro">Correo electrónico</label>
              <input id="login-email-ro" type="email" value={formData.email} readOnly />
            </div>
            <div className="form-group">
              <label htmlFor="login-pass-ro">Contraseña actual</label>
              <input id="login-pass-ro" type="password" value={formData.password} readOnly />
            </div>
            <div className="form-group">
              <label htmlFor="password_nueva">Nueva contraseña</label>
              <div className="login-password-wrap">
                <input
                  type={peekNuevaPassword ? 'text' : 'password'}
                  id="password_nueva"
                  name="password_nueva"
                  required
                  minLength={8}
                  value={newPasswordData.password_nueva}
                  onChange={handleNewPasswordChange}
                  placeholder="Mín. 8 caracteres, mayúsculas, minúsculas, números y especiales"
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label="Mantenga presionado para ver la nueva contraseña"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setPeekNuevaPassword(true);
                  }}
                  onTouchStart={(e) => {
                    e.preventDefault();
                    setPeekNuevaPassword(true);
                  }}
                  className="login-password-peek-btn"
                  style={peekButtonStyle}
                >
                  👁
                </button>
              </div>
            </div>
            <div className="form-group">
              <label htmlFor="confirmar_password">Confirmar nueva contraseña</label>
              <div className="login-password-wrap">
                <input
                  type={peekConfirmarPassword ? 'text' : 'password'}
                  id="confirmar_password"
                  name="confirmar_password"
                  required
                  value={newPasswordData.confirmar_password}
                  onChange={handleNewPasswordChange}
                  placeholder="Repita la nueva contraseña"
                  autoComplete="new-password"
                />
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label="Mantenga presionado para ver la confirmación de contraseña"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setPeekConfirmarPassword(true);
                  }}
                  onTouchStart={(e) => {
                    e.preventDefault();
                    setPeekConfirmarPassword(true);
                  }}
                  className="login-password-peek-btn"
                  style={peekButtonStyle}
                >
                  👁
                </button>
              </div>
            </div>
            <button type="submit" className="btn-primary login-submit" disabled={loading}>
              {loading ? 'Actualizando…' : 'Actualizar contraseña'}
            </button>
            <button
              type="button"
              className="login-back"
              onClick={() => {
                setShowPasswordExpiredForm(false);
                setError('');
              }}
            >
              Volver al login
            </button>
          </form>
        ) : (
          <form className="login-form" onSubmit={handleSubmit}>
            {error && (
              <div className="login-alert login-alert-error" role="alert">
                {error}
              </div>
            )}

            <div className="form-group">
              <label htmlFor="email">Correo electrónico</label>
              <input
                type="email"
                id="email"
                name="email"
                required
                value={formData.email}
                onChange={handleChange}
                placeholder="correo@ejemplo.com"
                autoComplete="username"
              />
            </div>

            <div className="form-group">
              <label htmlFor="password">Contraseña</label>
              <div className="login-password-wrap">
                <input
                  type={peekLoginPassword ? 'text' : 'password'}
                  id="password"
                  name="password"
                  required
                  value={formData.password}
                  onChange={handleChange}
                  placeholder="Ingrese su contraseña"
                  autoComplete="current-password"
                />
                <button
                  type="button"
                  tabIndex={-1}
                  aria-label="Mantenga presionado para ver la contraseña"
                  onMouseDown={(e) => {
                    e.preventDefault();
                    setPeekLoginPassword(true);
                  }}
                  onTouchStart={(e) => {
                    e.preventDefault();
                    setPeekLoginPassword(true);
                  }}
                  className="login-password-peek-btn"
                  style={peekButtonStyle}
                >
                  👁
                </button>
              </div>
            </div>

            <button type="submit" className="btn-primary login-submit" disabled={loading}>
              {loading ? 'Iniciando sesión…' : 'Iniciar sesión'}
            </button>
          </form>
        )}

        <details className="login-security">
          <summary>Controles de seguridad</summary>
          <ul>
            <li>Bloqueo después de 10 intentos fallidos</li>
            <li>Expiración de sesión: 30 minutos</li>
            <li>Requisitos de complejidad de contraseña</li>
            <li>Caducidad de contraseña: 91 días</li>
          </ul>
        </details>
      </div>
    </div>
  );
};

export default LoginForm;
