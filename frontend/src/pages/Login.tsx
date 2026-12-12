import { rememberedLoginKey } from '../utils/accessArea';
import { useState } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router-dom';
import {
  Eye,
  EyeOff,
  Package,
  LogIn,
  ShieldCheck,
  UserRound,
  Truck,
  LockKeyhole,
  ShoppingCart,
  Barcode,
  ChartNoAxesColumnIncreasing,
  Warehouse,
} from 'lucide-react';
import { useForm } from 'react-hook-form';
import { z } from 'zod';
import { zodResolver } from '@hookform/resolvers/zod';
import { useApp } from '../contexts/AppContext';
import { api } from '../services/api';
export function Login({
  reset = false,
  requestPortal = false,
}: {
  reset?: boolean;
  requestPortal?: boolean;
}) {
  const [visible, setVisible] = useState(false),
    [forgot, setForgot] = useState(false),
    [error, setError] = useState(''),
    [notice, setNotice] = useState('');
  const formArea = requestPortal ? 'pedidos' : 'gestao';
  const rememberedKey = rememberedLoginKey(requestPortal ? 'portal' : 'management');
  const [remember, setRemember] = useState(!!localStorage.getItem(rememberedKey));
  const { login } = useApp();
  const navigate = useNavigate();
  const [params] = useSearchParams();
  const schema: z.ZodType<any> = reset
    ? z.object({ password: z.string().min(12, 'Use pelo menos 12 caracteres.') })
    : forgot
      ? z.object({ email: z.string().email('Informe um e-mail válido.') })
      : z.object({
          login: z.string().min(1, 'Informe seu e-mail ou matrícula.'),
          password: z.string().min(1, 'Informe sua senha.'),
        });
  const {
    register,
    handleSubmit,
    formState: { errors, isSubmitting },
  } = useForm<any>({
    resolver: zodResolver(schema),
    defaultValues: { login: localStorage.getItem(rememberedKey) || '' },
  });
  const submit = async (data: any) => {
    setError('');
    setNotice('');
    try {
      if (reset) {
        const d = await api<{ message: string }>('/auth/reset-password', 'POST', {
          password: data.password,
          token: params.get('token'),
        });
        setNotice(d.message);
      } else if (forgot) {
        const d = await api<{ message: string }>('/auth/forgot-password', 'POST', data);
        setNotice(d.message);
      } else {
        await login(data.login, data.password);
        if (remember) localStorage.setItem(rememberedKey, data.login);
        else localStorage.removeItem(rememberedKey);
        navigate(requestPortal ? '/pedidos' : '/modulos');
      }
    } catch (e) {
      setError((e as Error).message);
    }
  };
  return (
    <main className={`login-page logistics-login${requestPortal ? ' request-login-page' : ' management-login'}`}>
      <div className={`login-shell${requestPortal ? ' request-login-shell' : ''}`}>
      <section className="logistics-brand" aria-label="Núcleo de Material e Patrimônio">
        <div className="logistics-brand-content">
          <div className="logistics-logo">
            <span
              className="logistics-gov-bahia-frame"
              role="img"
              aria-label="Governo do Estado da Bahia"
            />
            <img
              className="logistics-institutional-mark"
              src="/images/simbolo_fw.png"
              alt="Secretaria da Segurança Pública da Bahia — STELECOM"
              width={368}
              height={159}
            />
            <div className="logistics-brand-title">
              {!requestPortal && <span className="login-stock-icon"><Warehouse size={66} strokeWidth={1.5} /><Package size={28} strokeWidth={1.7} /><ShoppingCart size={23} strokeWidth={2} /></span>}
              <div>
                {!requestPortal && <span className="login-eyebrow">NÚCLEO DE MATERIAL E</span>}
                <strong>
                  {requestPortal ? 'Portal das coordenações' : <>PATRIMÔNIO</>}
                </strong>
              </div>
            </div>
          </div>
          {requestPortal && (
            <div className="request-login-intro">
              <span className="request-intro-eyebrow">PORTAL DE MATERIAIS · STELECOM</span>
              <h2>
                Do pedido à entrega,
                <br />
                <em>tudo em um só lugar.</em>
              </h2>
              <p>Solicite o que sua coordenação precisa e acompanhe a entrega com praticidade.</p>
            </div>
          )}
          {requestPortal && <div className="logistics-benefits">
            <div>
              <Package />
              <span>
                {requestPortal ? 'Solicitação' : 'Gestão'}
                <br />
                de materiais
              </span>
            </div>
            <div>
              <ShieldCheck />
              <span>
                {requestPortal ? 'Acompanhe' : 'Proteção'}
                <br />
                {requestPortal ? 'seus pedidos' : 'do patrimônio'}
              </span>
            </div>
            <div>
              <Truck />
              <span>
                {requestPortal ? 'Confirme' : 'Logística'}
                <br />
                {requestPortal ? 'o recebimento' : 'mais eficiente'}
              </span>
            </div>
          </div>}
        </div>
      </section>
      <section className="logistics-access" aria-labelledby="access-title">
        <div className="login-form logistics-card">
          {requestPortal && (
            <div className="request-access-icon">
              <ShieldCheck size={28} aria-hidden="true" />
            </div>
          )}
          {requestPortal && (
            <span className="request-login-label">
              <Package size={15} /> Acesso das coordenações
            </span>
          )}
          <h1 id="access-title">
            {reset
              ? 'Redefina sua senha'
              : forgot
                ? 'Recupere seu acesso'
                : requestPortal
                  ? 'Login de pedidos'
                  : 'Acesse sua conta'}
          </h1>
          <p>
            {reset
              ? 'Escolha uma senha com pelo menos 12 caracteres.'
              : forgot
                ? 'Informe seu e-mail para receber as instruções.'
                : requestPortal
                  ? 'Entre com o acesso de pedidos fornecido pelo almoxarifado. Depois, selecione sua coordenação para começar.'
                  : 'Informe seus dados para entrar no sistema.'}
          </p>
          <form
            id={`${formArea}-login-form`}
            name={`${formArea}-login`}
            onSubmit={handleSubmit(submit)}
          >
            {forgot ? (
              <label>
                E-mail
                <div className="logistics-input">
                  <UserRound size={20} aria-hidden="true" />
                  <input
                    type="email"
                    autoComplete="email"
                    placeholder="Digite seu e-mail"
                    {...register('email')}
                  />
                </div>
                {errors.email && (
                  <small className="field-error">{String(errors.email.message)}</small>
                )}
              </label>
            ) : (
              <>
                {!reset && (
                  <label>
                    Usuário
                    <div className="logistics-input">
                      <UserRound size={20} aria-hidden="true" />
                      <input
                        id={`${formArea}-username`}
                        autoComplete={`section-${formArea} username`}
                        placeholder="Digite seu usuário"
                        title="Utilize seu e-mail ou matrícula"
                        {...register('login')}
                      />
                    </div>
                    {errors.login && (
                      <small className="field-error">{String(errors.login.message)}</small>
                    )}
                  </label>
                )}
                <label>
                  {reset ? 'Nova senha' : 'Senha'}
                  <div className="password-field">
                    <LockKeyhole size={16} aria-hidden="true" />
                    <input
                      type={visible ? 'text' : 'password'}
                      id={`${formArea}-password`}
                      autoComplete={`section-${formArea} ${reset ? 'new-password' : 'current-password'}`}
                      placeholder="••••••••••"
                      {...register('password')}
                    />
                    <button
                      type="button"
                      aria-label={visible ? 'Ocultar senha' : 'Mostrar senha'}
                      onClick={() => setVisible((v) => !v)}
                    >
                      {visible ? <EyeOff size={20} /> : <Eye size={20} />}
                    </button>
                  </div>
                  {errors.password && (
                    <small className="field-error">{String(errors.password.message)}</small>
                  )}
                </label>
              </>
            )}
            {!forgot && !reset && (
              <div className="logistics-options">
                <label className="logistics-remember">
                  <input
                    type="checkbox"
                    checked={remember}
                    onChange={(e) => setRemember(e.target.checked)}
                  />
                  Lembrar de mim
                </label>
                <button
                  type="button"
                  className="text-button"
                  onClick={() => {
                    setForgot(true);
                    setError('');
                    setNotice('');
                  }}
                >
                  Esqueci minha senha
                </button>
              </div>
            )}
            {error && (
              <p role="alert" className="error-box">
                {error}
              </p>
            )}
            {notice && (
              <p role="status" className="success-box">
                {notice}
              </p>
            )}
            <button type="submit" className="primary" disabled={isSubmitting}>
              {isSubmitting
                ? 'Aguarde…'
                : reset
                  ? 'Atualizar senha'
                  : forgot
                    ? 'Enviar instruções'
                  : 'Entrar'}
              <LogIn size={18} />
            </button>
          </form>
          {reset ? (
            <Link className="logistics-back" to="/login">
              Voltar ao login
            </Link>
          ) : (
            forgot && (
              <button
                className="text-button logistics-back"
                onClick={() => {
                  setForgot(false);
                  setError('');
                  setNotice('');
                }}
              >
                Voltar ao login
              </button>
            )
          )}
        </div>
      </section>
      {!requestPortal && <div className="logistics-benefits login-benefits">
        <div><Package /><span>Controle<br />de Estoque</span></div>
        <div><ShoppingCart /><span>Movimentações</span></div>
        <div><Barcode /><span>Rastreabilidade</span></div>
        <div><ChartNoAxesColumnIncreasing /><span>Relatórios</span></div>
      </div>}
      <div className="logistics-security">
        <LockKeyhole size={13} aria-hidden="true" />
        <span>Acesso restrito a usuários autorizados</span>
      </div>
      </div>
      {!requestPortal && <div className="login-page-caption">Núcleo de Material e Patrimônio • Sistema de Almoxarifado</div>}
    </main>
  );
}
