import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { useNavigate } from "react-router-dom";
import type { ReactNode } from "react";
import type { Session } from "@supabase/supabase-js";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { avisarErro } from "@/lib/erros";

/**
 * Acesso à plataforma.
 *
 * O app não tinha login nenhum: quem abrisse a URL entrava no painel, e as 29
 * tabelas respondiam para a chave anônima. Agora toda sessão passa por
 * `bootstrap_self()`, que dá admin ao primeiro usuário e, dos demais, só cria
 * perfil e papel se houver convite aberto — sem perfil, nenhuma policy enxerga
 * a pessoa.
 */

export type Papel = "admin" | "member";
export type ModoCadastro = "bootstrap" | "closed";

interface AuthContextValue {
  readonly carregando: boolean;
  readonly session: Session | null;
  readonly papel: Papel | null;
  readonly ehAdmin: boolean;
  readonly precisaOnboarding: boolean;
  entrar(email: string, senha: string): Promise<void>;
  /** Devolve a sessão quando o cadastro já entra direto (autoconfirm ligado). `codigo` vem do link de convite. */
  criarConta(email: string, senha: string, codigo?: string): Promise<{ session: Session | null }>;
  sair(): Promise<void>;
  modoCadastro(): Promise<ModoCadastro>;
  /** Instalação original exibida na página da Solução no Lovable (ver 0116_modo_demo). */
  modoDemo(): Promise<boolean>;
  recarregarPerfil(): Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

/** RPCs criadas por migração ainda não constam no `types.ts` gerado. */
type ChamarRpc = (
  fn: string,
  args?: Record<string, unknown>,
) => Promise<{ data: unknown; error: { message: string } | null }>;

const rpc = supabase.rpc.bind(supabase) as unknown as ChamarRpc;

export function AuthProvider({ children }: { children: ReactNode }) {
  const [session, setSession] = useState<Session | null>(null);
  const [carregando, setCarregando] = useState(true);
  const [papel, setPapel] = useState<Papel | null>(null);
  const [precisaOnboarding, setPrecisaOnboarding] = useState(false);
  const navigate = useNavigate();

  const sair = useCallback(async () => {
    await supabase.auth.signOut();
    setPapel(null);
    setPrecisaOnboarding(false);
  }, []);

  const resolverPerfil = useCallback(
    async (ativa: Session | null) => {
      if (!ativa) {
        setPapel(null);
        setPrecisaOnboarding(false);
        return;
      }
      const { data, error } = await rpc("bootstrap_self");
      if (error) {
        avisarErro("Não foi possível carregar seu acesso.", error);
        await sair();
        return;
      }
      const resultado = data as { status?: string; role?: Papel } | null;
      if (resultado?.status !== "ok") {
        toast.error("Acesso apenas por convite", {
          description: "Peça ao administrador para convidar o seu e-mail.",
        });
        await sair();
        return;
      }
      setPapel(resultado.role ?? "member");

      // O job do pg_cron não sobrevive ao remix e depende da URL deste projeto:
      // o admin o recria a cada sessão (idempotente). Sem ele, esperas de fluxo
      // e campanhas interrompidas nunca retomam.
      if (resultado.role === "admin") {
        void rpc("garantir_agendador", { p_base_url: import.meta.env.VITE_SUPABASE_URL }).then(({ error: e }) => {
          if (e) toast.warning("Agendador de fluxos e campanhas não configurado", { description: e.message });
        });
      }

      const { data: perfil } = await supabase
        .from("profiles")
        .select("onboarded")
        .eq("id", ativa.user.id)
        .maybeSingle();
      setPrecisaOnboarding(perfil?.onboarded === false);
    },
    [sair],
  );

  useEffect(() => {
    let ativo = true;

    const { data: inscricao } = supabase.auth.onAuthStateChange((evento, nova) => {
      if (!ativo) return;
      setSession(nova);
      // O link de "Esqueci minha senha" pode cair na raiz (se o redirect não
      // estiver liberado no Auth): a troca de senha acontece em /reset-password.
      if (evento === "PASSWORD_RECOVERY") navigate("/reset-password", { replace: true });
      // resolverPerfil chama o banco; fora do callback para não travar o
      // listener do supabase-js.
      setTimeout(() => void resolverPerfil(nova), 0);
    });

    void supabase.auth.getSession().then(async ({ data }) => {
      if (!ativo) return;
      setSession(data.session);
      await resolverPerfil(data.session);
      setCarregando(false);
    });

    return () => {
      ativo = false;
      inscricao.subscription.unsubscribe();
    };
  }, [resolverPerfil, navigate]);

  const entrar = useCallback(async (email: string, senha: string) => {
    const { error } = await supabase.auth.signInWithPassword({ email, password: senha });
    if (error) throw new Error(error.message);
  }, []);

  const criarConta = useCallback(async (email: string, senha: string, codigo?: string) => {
    // Antes do signUp: criar a conta de quem não tem convite logava e o
    // bootstrap_self() deslogava em seguida.
    const { data: pode, error: erroConvite } = await rpc("pode_cadastrar", { p_email: email, p_codigo: codigo ?? null });
    if (erroConvite) throw new Error(erroConvite.message);
    if (pode !== true) {
      throw new Error("Convite não encontrado ou expirado. Abra o link que o administrador enviou, com o mesmo e-mail.");
    }

    const { data, error } = await supabase.auth.signUp({ email, password: senha });
    if (error) throw new Error(error.message);
    return { session: data.session };
  }, []);

  const modoCadastro = useCallback(async (): Promise<ModoCadastro> => {
    const { data, error } = await rpc("signup_mode");
    // Na dúvida, fechado: melhor esconder o cadastro do que oferecer uma conta
    // que o banco vai recusar.
    if (error) return "closed";
    return data === "bootstrap" ? "bootstrap" : "closed";
  }, []);

  const modoDemo = useCallback(async (): Promise<boolean> => {
    const { data, error } = await rpc("modo_demo");
    // Sem a função (migração não aplicada), segue como instalação normal.
    return !error && data === true;
  }, []);

  const recarregarPerfil = useCallback(async () => {
    await resolverPerfil(session);
  }, [resolverPerfil, session]);

  const valor = useMemo<AuthContextValue>(
    () => ({
      carregando,
      session,
      papel,
      ehAdmin: papel === "admin",
      precisaOnboarding,
      entrar,
      criarConta,
      sair,
      modoCadastro,
      modoDemo,
      recarregarPerfil,
    }),
    [carregando, session, papel, precisaOnboarding, entrar, criarConta, sair, modoCadastro, modoDemo, recarregarPerfil],
  );

  return <AuthContext.Provider value={valor}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth precisa estar dentro de <AuthProvider>");
  return ctx;
}
