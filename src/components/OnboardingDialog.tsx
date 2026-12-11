import { useEffect, useState } from "react";
import type { ComponentType, ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import {
  ArrowLeft, ArrowRight, Check, CheckCircle2, Circle, FileText, KeyRound, Loader2, Smartphone, Users, Webhook,
} from "lucide-react";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useContacts } from "@/hooks/useContacts";
import { cn } from "@/lib/utils";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Badge } from "@/components/ui/badge";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { SubidoLogo } from "@/components/brand/subido-logo";
import { ProviderChoice } from "@/components/patterns/Integracoes";
import { AddInstanceDialog, EscolherCaminho } from "@/components/instances/AddInstanceDialog";
import { MetaWebhookSetup } from "@/components/instances/MetaWebhookSetup";
import ContactImportDialog from "@/components/contacts/ContactImportDialog";
import { SEGREDO, salvar, useChavesIA, useConfigIA } from "@/components/settings/InteligenciaArtificial";
import type { ComChave } from "@/components/settings/InteligenciaArtificial";
import { avisarErro, explicarErro } from "@/lib/erros";

/** RPCs criadas por migração ainda não constam no `types.ts` gerado. */
const rpc = supabase.rpc.bind(supabase) as unknown as (
  fn: string, args?: Record<string, unknown>,
) => Promise<{ data: unknown; error: { message: string } | null }>;

/**
 * O que falta para a plataforma disparar e receber respostas. O estado de cada
 * passo é lido do banco: o assistente e o card do Dashboard mostram o mesmo
 * progresso, e reabrir não recomeça do zero.
 */
export function useProgressoConfiguracao(enabled: boolean) {
  const navigate = useNavigate();
  const progresso = useQuery({
    queryKey: ["onboarding-progresso"],
    enabled,
    queryFn: async () => {
      const [canais, mensagens, templates, contatos, provedor] = await Promise.all([
        supabase.from("whatsapp_instances").select("provider_type").eq("is_active", true).eq("status", "connected"),
        // Toda mensagem recebida (Meta ou Zernio) passa pela deduplicação, mesmo de quem não é contato.
        supabase.from("webhook_message_dedup").select("message_id", { count: "exact", head: true }),
        // Só template aprovado dispara; pendente não conta.
        supabase.from("meta_templates").select("id", { count: "exact", head: true }).eq("status", "APPROVED"),
        supabase.from("contacts").select("id", { count: "exact", head: true }),
        supabase.from("app_settings").select("value").eq("key", "ia_provedor").maybeSingle(),
      ]);
      // Sem chave própria vale a IA do Lovable; escolher OpenAI ou Anthropic sem a chave cai nela também.
      const externo = provedor.data?.value === "openai" || provedor.data?.value === "anthropic" ? provedor.data.value : null;
      const ia = externo ? (await rpc("tem_secret", { p_service: SEGREDO[externo] })).data === true : true;
      return {
        canal: (canais.data?.length ?? 0) > 0,
        // Na Zernio o webhook se registra sozinho; só a API Oficial precisa colar URL e token na Meta.
        oficial: canais.data?.some((c) => c.provider_type === "official") ?? false,
        webhook: (mensagens.count ?? 0) > 0,
        template: (templates.count ?? 0) > 0,
        contatos: (contatos.count ?? 0) > 0,
        ia,
      };
    },
  });

  // `historia` abre o passo no assistente; `descricao` é o lembrete do card no Dashboard.
  const passos = [
    {
      id: "canal",
      titulo: "Configure o primeiro canal",
      historia: "É por esse número que as campanhas saem e as respostas chegam.",
      descricao:
        "Pela Zernio, com o login da Meta numa janela deles, ou com as credenciais da API Oficial (WABA ID, Phone Number ID e token permanente). A plataforma testa as credenciais na Meta antes de marcar o canal como conectado.",
      pronto: progresso.data?.canal ?? false,
      acao: () => navigate("/instances"),
      rotulo: "Ir para Canais",
    },
    {
      id: "webhook",
      titulo: "Receba as respostas",
      historia: "Sem o webhook a plataforma dispara mas não escuta: respostas, status de entrega e fluxos dependem dele.",
      descricao:
        "Sem o webhook nenhuma resposta, status de entrega ou fluxo funciona. Na API Oficial: em Canais › ⋮ › Configurações, salve o App Secret e cole a Callback URL e o Verify Token no Meta App Dashboard, assinando o campo messages. Depois mande \"oi\" do seu celular para o número: o passo fica pronto quando a mensagem chega. Na Zernio, o webhook é configurado sozinho.",
      pronto: progresso.data?.webhook ?? false,
      acao: () => navigate("/instances"),
      rotulo: "Ir para Canais",
    },
    {
      id: "contatos",
      titulo: "Importe seus contatos",
      historia: "São as pessoas que vão receber as campanhas. Uma planilha com nome e telefone já basta.",
      descricao: "Importe uma planilha ou cadastre manualmente para montar a primeira lista.",
      pronto: progresso.data?.contatos ?? false,
      acao: () => navigate("/contacts"),
      rotulo: "Ir para Contatos",
    },
    {
      id: "ia",
      titulo: "Configure a IA",
      historia:
        "A IA escreve os textos do card Gerar com IA nos fluxos. A do Lovable já vem inclusa; use sua própria chave se preferir OpenAI ou Anthropic.",
      descricao: "Você escolheu OpenAI ou Anthropic, mas falta a chave. Até lá, os fluxos usam a IA do Lovable.",
      pronto: progresso.data?.ia ?? false,
      acao: () => navigate("/settings?aba=apis"),
      rotulo: "Ir para APIs",
    },
    {
      id: "template",
      titulo: "Aprove um template",
      historia:
        "A Meta só deixa iniciar conversa com template aprovado. Em Templates você cria o primeiro ou sincroniza os que já existem no Gerenciador do WhatsApp.",
      descricao:
        "A API Oficial só inicia conversa com template aprovado pela Meta. Crie o primeiro, submeta e acompanhe o status em Templates.",
      pronto: progresso.data?.template ?? false,
      acao: () => navigate("/messages"),
      rotulo: "Ir para Templates",
    },
  ];

  return {
    passos,
    prontos: passos.filter((p) => p.pronto).length,
    carregado: progresso.isSuccess,
    // Falhou também libera: melhor abrir com tudo pendente do que não abrir.
    pendente: progresso.isPending,
    oficial: progresso.data?.oficial ?? false,
    atualizar: progresso.refetch,
  };
}

function ListaDePassos({ passos }: { passos: ReturnType<typeof useProgressoConfiguracao>["passos"] }) {
  return (
    <ul className="space-y-3">
      {passos.map((passo) => (
        <li key={passo.titulo} className="flex gap-3 rounded-[var(--via-radius-md)] border p-4">
          {passo.pronto ? (
            <CheckCircle2 className="mt-0.5 h-5 w-5 shrink-0 text-[var(--via-navy)]" />
          ) : (
            <Circle className="mt-0.5 h-5 w-5 shrink-0 text-[var(--via-text-soft)]" />
          )}
          <div className="min-w-0 flex-1">
            <p className="text-sm font-medium text-[var(--via-text-primary)]">{passo.titulo}</p>
            <p className="mt-1 text-[0.8125rem] text-muted-foreground">{passo.descricao}</p>
            {!passo.pronto ? (
              <Button variant="link" size="sm" className="mt-1 h-auto p-0" onClick={passo.acao}>
                {passo.rotulo}
              </Button>
            ) : null}
          </div>
        </li>
      ))}
    </ul>
  );
}

function Configurada() {
  return <Badge className="gap-1"><Check className="h-3 w-3" />configurada</Badge>;
}

/** Um item do passo: rótulo com ícone, selo "Configurada" quando pronto e o conteúdo embaixo. */
function Campo({ icone: Icone, rotulo, pronto, children }: {
  icone: ComponentType<{ className?: string }>; rotulo: string; pronto: boolean; children: ReactNode;
}) {
  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-sm font-medium text-foreground">
          <Icone className="h-4 w-4 text-primary" />
          {rotulo}
        </span>
        {pronto ? <Configurada /> : null}
      </div>
      {children}
    </div>
  );
}

// O texto do link é o próprio endereço: no preview do editor do Lovable a aba nova pode
// ser bloqueada pelo navegador, e assim dá para copiar e abrir por fora.
function LinkExterno({ href, children }: { href: string; children: ReactNode }) {
  return (
    <a href={href} target="_blank" rel="noopener noreferrer" className="font-medium text-primary underline underline-offset-2">
      {children}
    </a>
  );
}

/** Campo de chave como na tela de APIs: o valor vai para o Vault e nunca volta. */
function CampoDeChave({ servico, rotulo, salva, exemplo, ajuda, aoSalvar }: {
  servico: ComChave; rotulo: string; salva: boolean; exemplo: string; ajuda: ReactNode; aoSalvar: () => void;
}) {
  const qc = useQueryClient();
  const [valor, setValor] = useState("");
  const [salvando, setSalvando] = useState(false);

  async function salvarChave() {
    setSalvando(true);
    try {
      await salvar({}, { servico, valor });
      setValor("");
      toast.success("Chave guardada no Vault");
      qc.invalidateQueries({ queryKey: ["chaves-ia"] });
      qc.invalidateQueries({ queryKey: ["tem-chave-elevenlabs"] });
      aoSalvar();
    } catch (e) {
      avisarErro("Não foi possível guardar a chave.", e);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <Campo icone={KeyRound} rotulo={rotulo} pronto={salva}>
      <div className="flex gap-2">
        <Input
          id={`onboarding-chave-${servico}`}
          type="password"
          autoComplete="off"
          aria-label={rotulo}
          value={valor}
          onChange={(e) => setValor(e.target.value)}
          placeholder={salva ? "Cole uma nova para trocar" : exemplo}
        />
        <Button onClick={() => void salvarChave()} disabled={!valor.trim() || salvando} className="shrink-0">
          {salvando ? <Loader2 className="h-4 w-4 animate-spin" /> : "Salvar"}
        </Button>
      </div>
      <p className="text-[0.8125rem] text-muted-foreground">{ajuda}</p>
    </Campo>
  );
}

function PassoIA({ aoSalvar }: { aoSalvar: () => void }) {
  const qc = useQueryClient();
  const config = useConfigIA();
  const chaves = useChavesIA();
  if (config.isLoading || chaves.isLoading) return <p className="text-muted-foreground">Carregando…</p>;
  if (config.isError || chaves.isError) {
    return <p className="text-destructive">{explicarErro(config.error ?? chaves.error)}</p>;
  }
  const provedor = config.data?.ia_provedor || "lovable";
  const externo = provedor === "openai" || provedor === "anthropic" ? provedor : null;
  const temChave = chaves.data ?? { openai: false, anthropic: false, elevenlabs: false };

  async function trocarProvedor(novo: string) {
    // O modelo salvo é do provedor anterior: volta ao padrão do novo, como na tela de APIs.
    qc.setQueryData(["config-ia"], (antes: Record<string, string> | undefined) => ({ ...antes, ia_provedor: novo, ia_modelo: "" }));
    try {
      await salvar({ ia_provedor: novo, ia_modelo: "" });
    } catch (e) {
      avisarErro("Não foi possível trocar o provedor de IA.", e);
    }
    qc.invalidateQueries({ queryKey: ["config-ia"] });
    aoSalvar();
  }

  return (
    <>
      {/* Provedor é escolhido por cartão com o logo da marca, nunca por <select> de texto. */}
      <ProviderChoice
        rotulo="Provedor de IA"
        valor={provedor}
        onChange={(v) => void trocarProvedor(v)}
        opcoes={[
          { id: "lovable", marca: "lovable", nome: "IA do Lovable", estado: "inclusa, sem chave", pronto: true },
          { id: "openai", marca: "openai", nome: "OpenAI", estado: temChave.openai ? "chave salva" : "precisa da sua chave", pronto: temChave.openai },
          { id: "anthropic", marca: "anthropic", nome: "Anthropic (Claude)", estado: temChave.anthropic ? "chave salva" : "precisa da sua chave", pronto: temChave.anthropic },
        ]}
      />

      {externo === "openai" ? (
        <CampoDeChave
          servico="openai" rotulo="API Key da OpenAI" salva={temChave.openai} exemplo="sk-..." aoSalvar={aoSalvar}
          ajuda={<>Encontre sua chave em <LinkExterno href="https://platform.openai.com/api-keys">platform.openai.com/api-keys</LinkExterno>.</>}
        />
      ) : null}
      {externo === "anthropic" ? (
        <CampoDeChave
          servico="anthropic" rotulo="API Key da Anthropic" salva={temChave.anthropic} exemplo="sk-ant-..." aoSalvar={aoSalvar}
          ajuda={<>Encontre sua chave em <LinkExterno href="https://platform.claude.com/settings/keys">platform.claude.com/settings/keys</LinkExterno>.</>}
        />
      ) : null}

      <CampoDeChave
        servico="elevenlabs" rotulo="API Key da ElevenLabs (opcional)" salva={temChave.elevenlabs} exemplo="sk_..." aoSalvar={aoSalvar}
        ajuda={
          <>
            Só para o card Mensagem falar o áudio com voz da ElevenLabs. Encontre em{" "}
            <LinkExterno href="https://elevenlabs.io/app/settings/api-keys">elevenlabs.io/app/settings/api-keys</LinkExterno>.
          </>
        }
      />
    </>
  );
}

/** Montado só quando abre: as listas vêm do mesmo hook da tela de Contatos. */
function ImportarContatos({ aoFechar }: { aoFechar: () => void }) {
  const { lists } = useContacts();
  return <ContactImportDialog open onOpenChange={aoFechar} lists={lists} />;
}

type Progresso = ReturnType<typeof useProgressoConfiguracao>;

/**
 * Painel narrativo do assistente (DS SUBIDO): navy, com o que a pessoa vai
 * conseguir, os passos na vertical e "Sua conta X% pronta". A conta criada já
 * conta como passo, então a barra nunca começa no zero (endowed progress).
 */
function PainelNarrativo({ passos, atual, irPara }: { passos: Progresso["passos"]; atual: number; irPara: (i: number) => void }) {
  const prontos = passos.filter((p) => p.pronto).length;
  const pct = Math.round(((prontos + 1) / (passos.length + 1)) * 100);
  return (
    <aside
      data-on-dark
      className="relative flex flex-col gap-4 overflow-hidden p-5 text-white md:gap-6 md:p-6"
      style={{ background: "linear-gradient(165deg, var(--via-navy-deep) 0%, var(--via-navy) 55%, var(--via-blue) 130%)" }}
    >
      <div>
        <SubidoLogo height={24} animate="intro" tone="inverse" title="subido AI" />
        <DialogTitle className="mt-4 text-lg font-medium tracking-[-0.01em] text-white">
          Sua primeira campanha pela API Oficial
        </DialogTitle>
        <DialogDescription className="mt-1 hidden text-sm text-white/70 md:block">
          {passos.length} passos até disparar e ouvir as respostas. Dá para sair e voltar quando quiser.
        </DialogDescription>
      </div>

      {/* Celular: os passos viram uma linha de barrinhas */}
      <ol className="flex gap-2 md:hidden">
        {passos.map((p, i) => (
          <li key={p.id} className="flex-1">
            <button
              type="button"
              onClick={() => irPara(i)}
              aria-label={`Passo ${i + 1}: ${p.titulo}${p.pronto ? " (pronto)" : ""}`}
              aria-current={i === atual ? "step" : undefined}
              className={cn("h-1.5 w-full rounded-full", p.pronto || i === atual ? "bg-white" : "bg-white/25")}
            />
          </li>
        ))}
      </ol>

      <ol className="hidden flex-1 flex-col md:flex">
        {passos.map((p, i) => {
          const corrente = i === atual;
          return (
            <li key={p.id} className="relative pb-5 last:pb-0">
              {i < passos.length - 1 && (
                <span className="absolute left-[19px] top-10 h-[calc(100%-2.5rem)] w-0.5 rounded-full bg-white/15" />
              )}
              <button
                type="button"
                onClick={() => irPara(i)}
                aria-label={`Passo ${i + 1}: ${p.titulo}${p.pronto ? " (pronto)" : ""}`}
                aria-current={corrente ? "step" : undefined}
                className={cn(
                  "flex w-full items-center gap-3 rounded-[var(--via-radius-md)] p-1 text-left transition-colors",
                  corrente ? "bg-white/10" : "hover:bg-white/5",
                )}
              >
                <span
                  className={cn(
                    "flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-[0.8125rem] font-medium",
                    p.pronto
                      ? "bg-white text-[var(--via-navy)]"
                      : corrente
                        ? "bg-white/15 text-white ring-2 ring-white"
                        : "bg-white/10 text-white/70 ring-1 ring-white/20",
                  )}
                >
                  {p.pronto ? <Check className="h-4 w-4" /> : i + 1}
                </span>
                <span className="min-w-0">
                  <span className="block text-[0.6875rem] font-medium uppercase tracking-[0.08em] text-white/50">
                    Passo {i + 1}
                  </span>
                  <span className={cn("block truncate text-sm font-medium", corrente ? "text-white" : "text-white/80")}>
                    {p.titulo}
                  </span>
                </span>
              </button>
            </li>
          );
        })}
      </ol>

      <div className="hidden md:block">
        <div className="mb-1.5 flex items-center justify-between text-[0.8125rem] text-white/70">
          <span>Sua conta</span>
          <span className="font-medium text-white">{pct}% pronta</span>
        </div>
        <div className="h-2 overflow-hidden rounded-full bg-white/15">
          <div className="h-full rounded-full bg-white transition-[width] duration-700 ease-out" style={{ width: `${pct}%` }} />
        </div>
      </div>
    </aside>
  );
}

/**
 * Os passos, um por vez. Cada passo abre a tela de verdade (conectar canal,
 * importar planilha) por cima e volta para cá. Passo pendente tem "Pular este
 * passo"; feito, "Próximo". O último leva para Templates e conclui o onboarding.
 */
function Assistente({ progresso, aoFechar }: { progresso: Progresso; aoFechar: () => void }) {
  const navigate = useNavigate();
  const { passos, oficial, atualizar } = progresso;
  // Retoma no primeiro passo pendente; depois só anda quando a pessoa clica.
  const [atual, setAtual] = useState(() => Math.max(0, passos.findIndex((p) => !p.pronto)));
  const [subtela, setSubtela] = useState<null | "meta" | "zernio" | "contatos">(null);
  const passo = passos[atual];
  const ultimo = atual === passos.length - 1;
  const temCanal = passos.find((p) => p.id === "canal")?.pronto ?? false;

  // O passo do webhook fica pronto sozinho quando a primeira mensagem chega.
  useEffect(() => {
    if (passo.id !== "webhook" || passo.pronto || subtela) return;
    const timer = setInterval(() => void atualizar(), 5000);
    return () => clearInterval(timer);
  }, [passo.id, passo.pronto, subtela, atualizar]);

  function fecharSubtela() {
    setSubtela(null);
    void atualizar();
  }

  function concluir(destino?: string) {
    if (destino) navigate(destino);
    aoFechar();
  }

  return (
    <>
      <Dialog open={!subtela} onOpenChange={(aberto) => !aberto && aoFechar()}>
        <DialogContent className="block max-h-[calc(100dvh-1rem)] w-[calc(100%-1rem)] max-w-[920px] gap-0 overflow-hidden p-0 md:grid md:grid-cols-[272px_1fr]">
          <PainelNarrativo passos={passos} atual={atual} irPara={setAtual} />

          <div className="flex max-h-[calc(100dvh-1rem)] min-w-0 flex-col overflow-y-auto md:max-h-[min(720px,calc(100dvh-1rem))]">
          <header className="space-y-1.5 px-5 pt-6 pr-12 md:px-8 md:pt-8">
            <p className="text-[0.6875rem] font-medium uppercase tracking-[0.08em] text-[var(--via-text-muted)]">
              Passo {atual + 1} de {passos.length}
            </p>
            <h2 className="text-2xl font-medium tracking-[-0.02em] text-[var(--via-text-primary)]">{passo.titulo}</h2>
            <p className="text-sm text-[var(--via-text-muted)]">{passo.historia}</p>
          </header>

          <div className="flex-1 space-y-5 px-5 py-6 text-sm md:px-8">
            {passo.id === "canal" && (
              <Campo icone={Smartphone} rotulo="Número de WhatsApp" pronto={passo.pronto}>
                {passo.pronto ? (
                  <p className="text-muted-foreground">Seu número já está conectado. Para conectar outro, escolha abaixo.</p>
                ) : null}
                <EscolherCaminho onEscolher={setSubtela} />
              </Campo>
            )}

            {passo.id === "webhook" && (
              <Campo icone={Webhook} rotulo="Recebimento de mensagens" pronto={passo.pronto}>
                {passo.pronto ? (
                  <p className="text-muted-foreground">Mensagem recebida. Respostas, status de entrega e fluxos já funcionam.</p>
                ) : !temCanal ? (
                  <p className="text-muted-foreground">
                    Sem canal conectado não há onde receber mensagens. Volte ao passo anterior ou siga em frente.
                  </p>
                ) : (
                  <>
                    {oficial ? (
                      <MetaWebhookSetup />
                    ) : (
                      <p className="text-muted-foreground">Na Zernio o webhook já vem configurado. Falta só testar.</p>
                    )}
                    <p className="flex items-start gap-2 text-muted-foreground">
                      <Loader2 className="mt-0.5 h-4 w-4 shrink-0 animate-spin" />
                      Mande "oi" do seu celular para o número conectado. Este passo fica pronto sozinho quando a
                      mensagem chegar.
                    </p>
                  </>
                )}
              </Campo>
            )}

            {passo.id === "contatos" && (
              <Campo icone={Users} rotulo="Contatos" pronto={passo.pronto}>
                <p className="text-muted-foreground">
                  {passo.pronto
                    ? "Você já tem contatos na base. Dá para importar mais quando quiser."
                    : "Arquivo CSV com nome e telefone. Também dá para cadastrar à mão depois, em Contatos."}
                </p>
                <Button variant={passo.pronto ? "outline" : "default"} onClick={() => setSubtela("contatos")}>
                  Importar planilha
                </Button>
              </Campo>
            )}

            {passo.id === "ia" && <PassoIA aoSalvar={() => void atualizar()} />}

            {passo.id === "template" && (
              <Campo icone={FileText} rotulo="Template aprovado" pronto={passo.pronto}>
                <p className="text-muted-foreground">
                  {passo.pronto
                    ? "Você já tem um template aprovado pela Meta."
                    : "Ao seguir para Templates, o assistente se encerra. O status de aprovação aparece na própria lista."}
                </p>
              </Campo>
            )}
          </div>

          <div className="flex items-center justify-between gap-2 border-t border-[var(--via-border-soft)] px-5 py-4 md:px-8">
            {atual > 0 ? (
              <Button variant="ghost" className="gap-2" onClick={() => setAtual(atual - 1)}>
                <ArrowLeft className="h-4 w-4" />
                Voltar
              </Button>
            ) : (
              <span />
            )}
            {ultimo ? (
              <div className="flex gap-2">
                <Button variant="ghost" onClick={() => concluir()}>
                  {passo.pronto ? "Concluir" : "Pular e concluir"}
                </Button>
                <Button className="gap-2" onClick={() => concluir("/messages")}>
                  Ir para Templates
                  <ArrowRight className="h-4 w-4" />
                </Button>
              </div>
            ) : passo.pronto ? (
              <Button className="gap-2" onClick={() => setAtual(atual + 1)}>
                Próximo
                <ArrowRight className="h-4 w-4" />
              </Button>
            ) : (
              <Button variant="ghost" className="gap-2" onClick={() => setAtual(atual + 1)}>
                Pular este passo
                <ArrowRight className="h-4 w-4" />
              </Button>
            )}
          </div>
          </div>
        </DialogContent>
      </Dialog>

      {subtela === "meta" || subtela === "zernio" ? (
        <AddInstanceDialog open caminhoInicial={subtela} onOpenChange={fecharSubtela} />
      ) : null}
      {subtela === "contatos" ? <ImportarContatos aoFechar={fecharSubtela} /> : null}
    </>
  );
}

/**
 * Abre sozinho só no primeiro login do administrador: assim que aparece, o
 * perfil fica marcado e nos próximos logins não abre mais. Depois disso, só pelo
 * "Refazer onboarding" em Configurações › Sistema. Fechar no X ou concluir só
 * fecha; o progresso continua no Dashboard (FirstSteps ou faixa de configuração) até todos os passos ficarem prontos.
 */
export default function OnboardingDialog() {
  const { precisaOnboarding, ehAdmin } = useAuth();
  const [aberto, setAberto] = useState(false);
  const progresso = useProgressoConfiguracao(aberto);

  // Fica aberto pela sessão inteira, mesmo que o perfil seja relido (troca de token, volta de foco).
  useEffect(() => {
    if (!precisaOnboarding || !ehAdmin) return;
    setAberto(true);
    // Se falhar, abre de novo no próximo login: melhor repetir do que nunca mostrar.
    void rpc("marcar_onboarding_concluido");
  }, [precisaOnboarding, ehAdmin]);

  useEffect(() => {
    const reabrir = () => setAberto(true);
    window.addEventListener("refazer-onboarding", reabrir);
    return () => window.removeEventListener("refazer-onboarding", reabrir);
  }, []);

  // Espera o progresso para abrir já no primeiro passo pendente.
  if (!aberto || progresso.pendente) return null;
  return <Assistente progresso={progresso} aoFechar={() => setAberto(false)} />;
}

/** Todos os passos com o estado de cada um, prontos ou não — em Configurações › Sistema. */
export function ChecklistCompleto() {
  const { ehAdmin } = useAuth();
  const { passos, prontos, carregado } = useProgressoConfiguracao(ehAdmin);
  if (!carregado) return <p className="text-sm text-muted-foreground">Carregando…</p>;
  return (
    <div className="space-y-3">
      <p className="text-[0.8125rem] text-muted-foreground">{prontos} de {passos.length} prontos</p>
      <ListaDePassos passos={passos} />
    </div>
  );
}
