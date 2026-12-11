import { useEffect, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import { toast } from "sonner";
import { ArrowUpRight, Loader2, Lock, Mail } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { AuthShell } from "@/components/auth/AuthShell";
import { PalcoDisparos } from "@/components/auth/PalcoDisparos";
import { avisarErro } from "@/lib/erros";

/**
 * Entrada da plataforma no DS SUBIDO (AuthShell + palco do produto), com as abas
 * Entrar / Criar conta e a recuperação de senha. Enquanto ninguém é admin, a
 * primeira conta vira administradora; depois disso, cadastrar serve a quem foi
 * convidado — o `bootstrap_self()` desloga quem não tiver convite.
 */
// Só o aviso da demo: a moldura e os campos vêm do AuthShell do DS (auth.css).
const CSS = `
  .ac-remix-corner { position: fixed; top: 12px; right: 16px; display: flex; align-items: center; gap: 6px;
    background: var(--via-navy); color: var(--via-white); font-size: 13px; font-weight: 500;
    padding: 8px 14px; border-radius: 999px; box-shadow: 0 10px 22px -10px var(--via-shadow-ink-60);
    animation: ac-remix-nudge 1.6s ease-in-out infinite; z-index: 10; }
  @keyframes ac-remix-nudge { 0%, 100% { transform: translate(0, 0); } 50% { transform: translate(3px, -3px); } }
  @media (prefers-reduced-motion: reduce) { .ac-remix-corner { animation: none; } }
`;

const EMAIL_VALIDO = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export default function Login() {
  const { session, papel, carregando, entrar, criarConta, modoCadastro, modoDemo } = useAuth();
  const navigate = useNavigate();

  // O link de convite (/login?convite=<email>&codigo=<uuid>) já abre no cadastro com o e-mail convidado.
  const [searchParams] = useSearchParams();
  const convite = searchParams.get("convite") ?? "";
  const codigoConvite = searchParams.get("codigo") ?? undefined;
  const [painelCadastro, setPainelCadastro] = useState(!!convite); // false = entrar, true = cadastrar/recuperar
  const [recuperar, setRecuperar] = useState(false);
  const [cadastroAberto, setCadastroAberto] = useState(false);
  const [email, setEmail] = useState("");
  const [senha, setSenha] = useState("");
  const [emailCadastro, setEmailCadastro] = useState(convite);
  const [senhaCadastro, setSenhaCadastro] = useState("");
  const [emailRecuperar, setEmailRecuperar] = useState("");
  const [enviando, setEnviando] = useState(false);
  // Na instalação de demonstração, quem chega pela página da Solução no Lovable
  // precisa clicar em Remix (fora deste iframe), não se cadastrar aqui. Quem tem
  // link de convite segue o fluxo normal. `?demo=1` simula a demo no dev.
  const [demo, setDemo] = useState(false);
  const instrucaoRemix = demo && !convite;

  // Só entra no painel depois que o bootstrap_self() liberou o papel: com a
  // sessão sozinha, quem não tinha acesso via o painel piscar e era deslogado.
  useEffect(() => {
    if (!carregando && session && papel) navigate("/", { replace: true });
  }, [carregando, session, papel, navigate]);

  useEffect(() => {
    if (import.meta.env.DEV && searchParams.get("demo") === "1") {
      setDemo(true);
      return;
    }
    let ativo = true;
    void modoDemo().then((d) => {
      if (ativo) setDemo(d);
    });
    return () => {
      ativo = false;
    };
  }, [modoDemo, searchParams]);

  useEffect(() => {
    let ativo = true;
    void modoCadastro().then((m) => {
      if (ativo) setCadastroAberto(m === "bootstrap");
    });
    return () => {
      ativo = false;
    };
  }, [modoCadastro]);

  const validar = (e: string, s?: string) => {
    if (!EMAIL_VALIDO.test(e)) {
      toast.error("E-mail inválido");
      return false;
    }
    if (s !== undefined && s.length < 8) {
      toast.error("A senha precisa de pelo menos 8 caracteres");
      return false;
    }
    return true;
  };

  async function handleEntrar(e: React.FormEvent) {
    e.preventDefault();
    if (!validar(email, senha)) return;
    setEnviando(true);
    try {
      await entrar(email, senha);
      toast.success("Bem-vindo de volta");
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Tente novamente.";
      toast.error("Não foi possível entrar", {
        description: msg === "Invalid login credentials" ? "E-mail ou senha incorretos." : msg,
      });
    } finally {
      setEnviando(false);
    }
  }

  async function handleCadastrar(e: React.FormEvent) {
    e.preventDefault();
    if (!validar(emailCadastro, senhaCadastro)) return;
    setEnviando(true);
    try {
      const { session: nova } = await criarConta(emailCadastro, senhaCadastro, codigoConvite);
      // Com a confirmação de e-mail desligada, o cadastro já devolve sessão e
      // o AuthProvider leva para o painel. Sem sessão, a tela não pode ficar muda.
      if (!nova) {
        toast.warning("Conta criada, mas o acesso não foi liberado", {
          description:
            "A confirmação de e-mail está ligada neste projeto. Desligue-a nas configurações de autenticação e entre com a mesma senha.",
        });
        setPainelCadastro(false);
        return;
      }
      toast.success(
        "Conta criada!",
        cadastroAberto ? { description: "Você é o administrador desta instalação." } : undefined,
      );
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Tente novamente.";
      // Quem caiu no bug antigo já tem conta no Auth: depois do convite, é só entrar.
      toast.error("Não foi possível criar a conta", {
        description: msg === "User already registered" ? "Este e-mail já tem conta. Use Entrar com a sua senha." : msg,
      });
    } finally {
      setEnviando(false);
    }
  }

  async function handleRecuperar(e: React.FormEvent) {
    e.preventDefault();
    if (!validar(emailRecuperar)) return;
    setEnviando(true);
    const { error } = await supabase.auth.resetPasswordForEmail(emailRecuperar, {
      redirectTo: `${window.location.origin}/reset-password`,
    });
    setEnviando(false);
    if (error) {
      avisarErro("Não foi possível enviar o e-mail.", error);
      return;
    }
    toast.success("E-mail enviado", { description: "Abra o link que chegou na sua caixa de entrada para criar a nova senha." });
    setRecuperar(false);
    setPainelCadastro(false);
  }

  const abrirCadastro = () => {
    setRecuperar(false);
    setPainelCadastro(true);
  };

  const modo = recuperar ? "recuperar" : painelCadastro ? "cadastrar" : "entrar";
  const cabecalho = {
    entrar: {
      eyebrow: "Entrar",
      title: "Entre na sua central de disparos.",
      lead: "Campanhas, templates e respostas do seu WhatsApp oficial, no mesmo lugar.",
    },
    cadastrar: cadastroAberto
      ? {
          eyebrow: "Primeiro acesso",
          title: "Configure a sua instalação.",
          lead: "Ainda não há administrador. A conta criada aqui vira a administradora.",
        }
      : {
          eyebrow: "Criar conta",
          title: "Crie sua conta.",
          lead: "O cadastro é por convite. Use o e-mail que o administrador convidou.",
        },
    recuperar: {
      eyebrow: "Recuperar senha",
      title: "Recupere o acesso.",
      lead: "Mandamos um link para o seu e-mail. Nele você cria a senha nova.",
    },
  }[modo];

  const campo = (props: {
    id: string; rotulo: string; tipo: "email" | "password"; valor: string; onChange: (v: string) => void;
    autoComplete: string; placeholder: string;
  }) => (
    <div className="lsf-field">
      <div className="lsf-label">
        <label htmlFor={props.id}>{props.rotulo}</label>
      </div>
      <div className="lsf-control">
        {props.tipo === "email" ? <Mail className="lsf-icon" size={18} /> : <Lock className="lsf-icon" size={18} />}
        <input
          id={props.id}
          type={props.tipo}
          autoComplete={props.autoComplete}
          placeholder={props.placeholder}
          value={props.valor}
          onChange={(e) => props.onChange(e.target.value)}
        />
      </div>
    </div>
  );

  return (
    <>
      <style>{CSS}</style>
      {instrucaoRemix && (
        <div className="ac-remix-corner" aria-hidden="true">
          Clique em Remix aqui em cima
          <ArrowUpRight className="h-4 w-4" />
        </div>
      )}
      <AuthShell
        produto="Disparos WhatsApp"
        eyebrow={cabecalho.eyebrow}
        title={cabecalho.title}
        lead={cabecalho.lead}
        trocaKey={modo}
        palco={<PalcoDisparos />}
      >
        {/* Na demo não há cadastro: a segunda aba vira as instruções do remix, abaixo do login. */}
        {!instrucaoRemix && !recuperar && (
          <div className="lsf-seg lsf-in" style={{ "--i": 4 } as React.CSSProperties} data-mode={painelCadastro ? "register" : "login"}
            role="tablist" aria-label="Entrar ou criar conta">
            <span className="lsf-seg-thumb" aria-hidden="true" />
            <button type="button" role="tab" aria-selected={!painelCadastro} onClick={() => setPainelCadastro(false)}>
              Entrar
            </button>
            <button type="button" role="tab" aria-selected={painelCadastro} onClick={abrirCadastro}>
              {cadastroAberto ? "Criar administrador" : "Criar conta"}
            </button>
          </div>
        )}

        <div className="lsf-in" style={{ "--i": 5 } as React.CSSProperties}>
          {modo === "entrar" && (
            <form onSubmit={handleEntrar} noValidate>
              {campo({ id: "login-email", rotulo: "E-mail", tipo: "email", valor: email, onChange: setEmail, autoComplete: "email", placeholder: "voce@empresa.com" })}
              {campo({ id: "login-senha", rotulo: "Senha", tipo: "password", valor: senha, onChange: setSenha, autoComplete: "current-password", placeholder: "Sua senha" })}
              <button type="submit" className="lsf-btn" disabled={enviando}>
                {enviando ? <Loader2 className="animate-spin" size={20} /> : "Entrar"}
              </button>
              <button type="button" className="lsf-link" onClick={() => { setRecuperar(true); setPainelCadastro(true); }}>
                Esqueci minha senha
              </button>
            </form>
          )}

          {modo === "cadastrar" && (
            <form onSubmit={handleCadastrar} noValidate>
              {campo({ id: "cadastro-email", rotulo: "E-mail", tipo: "email", valor: emailCadastro, onChange: setEmailCadastro, autoComplete: "email", placeholder: "voce@empresa.com" })}
              {campo({ id: "cadastro-senha", rotulo: "Senha (mínimo 8 caracteres)", tipo: "password", valor: senhaCadastro, onChange: setSenhaCadastro, autoComplete: "new-password", placeholder: "Crie uma senha" })}
              <button type="submit" className="lsf-btn" disabled={enviando}>
                {enviando ? <Loader2 className="animate-spin" size={20} /> : cadastroAberto ? "Criar administrador" : "Criar conta"}
              </button>
            </form>
          )}

          {modo === "recuperar" && (
            <form onSubmit={handleRecuperar} noValidate>
              {campo({ id: "recuperar-email", rotulo: "E-mail", tipo: "email", valor: emailRecuperar, onChange: setEmailRecuperar, autoComplete: "email", placeholder: "voce@empresa.com" })}
              <button type="submit" className="lsf-btn" disabled={enviando}>
                {enviando ? <Loader2 className="animate-spin" size={20} /> : "Enviar link de recuperação"}
              </button>
              <button type="button" className="lsf-link" onClick={() => { setRecuperar(false); setPainelCadastro(false); }}>
                Voltar para o login
              </button>
            </form>
          )}

          {instrucaoRemix && (
            <div className="mt-6 rounded-[var(--via-radius-lg)] border border-[var(--via-border)] p-5 text-sm text-[var(--via-text-body)]">
              <p className="text-[0.6875rem] font-medium uppercase tracking-[0.08em] text-[var(--via-text-muted)]">Demonstração</p>
              <p className="mt-1 text-base font-medium text-[var(--via-text-primary)]">Quer usar no seu negócio?</p>
              <p className="mt-1 text-[var(--via-text-muted)]">Não crie conta aqui: esta é a demo. Faça o remix e tenha a sua versão.</p>
              <ol className="mt-3 list-decimal space-y-1.5 pl-5">
                <li>Clique em <b className="font-medium">Remix</b>, no canto superior direito da página.</li>
                <li>O Lovable cria uma cópia só sua, com banco de dados próprio.</li>
                <li>Abra a sua cópia e crie a conta lá: a primeira vira administradora.</li>
              </ol>
            </div>
          )}
        </div>
      </AuthShell>
    </>
  );
}
