import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";
import { toast } from "sonner";
import { Activity, CheckCircle2, CircleAlert, Loader2, Smartphone } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useWhatsAppInstances, type WhatsAppInstance } from "@/hooks/useWhatsAppInstances";
import { invocar } from "@/lib/funcoes";
import { zernio } from "@/lib/zernio";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { MetaWebhookSetup } from "@/components/instances/MetaWebhookSetup";
import { StatusDoCanal } from "@/components/instances/WhatsAppInstancesManager";
import { LogoDoCanal } from "@/components/instances/LogoDoCanal";
import { avisarErro } from "@/lib/erros";

const QUALIDADE: Record<string, { rotulo: string; cor: string }> = {
  GREEN: { rotulo: "Verde", cor: "text-success" },
  YELLOW: { rotulo: "Amarela", cor: "text-warning" },
  RED: { rotulo: "Vermelha", cor: "text-destructive" },
};

function SimNao({ sim, textoSim, textoNao }: { sim: boolean; textoSim: string; textoNao: string }) {
  return sim ? (
    <p className="flex items-center gap-2 text-sm"><CheckCircle2 className="h-4 w-4 shrink-0 text-success" />{textoSim}</p>
  ) : (
    <p className="flex items-center gap-2 text-sm"><CircleAlert className="h-4 w-4 shrink-0 text-warning" />{textoNao}</p>
  );
}

export default function WhatsAppMeta() {
  const { ehAdmin } = useAuth();
  const navigate = useNavigate();
  const { instances, isLoading, refetch } = useWhatsAppInstances();
  const [testando, setTestando] = useState<string | null>(null);

  const conexoes = useQuery({
    queryKey: ["meta-connections"],
    queryFn: async () => {
      const { data, error } = await supabase.from("meta_connections").select("id, waba_id, phone_number_id, app_id");
      if (error) throw new Error(error.message);
      return new Map(data.map((c) => [c.id, c]));
    },
  });

  // Toda mensagem recebida (Meta ou Zernio) passa pela deduplicação: a mais recente diz se o webhook está vivo.
  const ultimaRecebida = useQuery({
    queryKey: ["ultima-mensagem-recebida"],
    queryFn: async () => {
      const { data, error } = await supabase.from("webhook_message_dedup")
        .select("created_at").order("created_at", { ascending: false }).limit(1).maybeSingle();
      if (error) throw new Error(error.message);
      return data?.created_at ?? null;
    },
  });

  const appSecret = useQuery({
    queryKey: ["meta-app-secret-salvo"],
    queryFn: async () => {
      const { data, error } = await supabase.rpc("tem_secret", { p_service: "meta:app_secret" });
      if (error) throw new Error(error.message);
      return data === true;
    },
  });

  const zernioStatus = useQuery({
    queryKey: ["zernio-status"],
    enabled: ehAdmin,
    queryFn: () => zernio<{ hasKey: boolean }>({ action: "status" }),
  });

  // Mesma chamada e mensagens do "Testar conexão" de Canais.
  const testarConexao = async (instance: WhatsAppInstance) => {
    setTestando(instance.id);
    try {
      const r = await invocar<{ ok: boolean; motivo?: string; phone_number?: string; verified_name?: string }>(
        "test-meta-connection", { instance_id: instance.id });
      if (r.ok) toast.success(`Conexão OK${r.verified_name ? ` — ${r.verified_name}` : ""}${r.phone_number ? ` (${r.phone_number})` : ""}`);
      else toast.error(r.motivo ?? "A Meta recusou as credenciais deste canal.");
    } catch (e) {
      avisarErro("Não foi possível testar a conexão.", e);
    } finally {
      setTestando(null);
      await refetch();
    }
  };

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-col gap-3 space-y-0 sm:flex-row sm:items-start sm:justify-between">
          <div className="space-y-1.5">
            <CardTitle>Números</CardTitle>
            <CardDescription>Os números de WhatsApp desta instalação e as credenciais da Meta de cada um.</CardDescription>
          </div>
          <Button variant="outline" size="sm" onClick={() => navigate("/instances")}>
            <Smartphone className="mr-2 h-4 w-4" />
            Gerenciar em Canais
          </Button>
        </CardHeader>
        <CardContent>
          {isLoading ? (
            <p className="text-sm text-muted-foreground">Carregando números…</p>
          ) : instances.length === 0 ? (
            <p className="text-sm text-muted-foreground">Nenhum número conectado. Conecte o primeiro em Canais.</p>
          ) : (
            <ul className="divide-y rounded-md border">
              {instances.map((i) => {
                const meta = i.provider_type !== "zernio";
                const conexao = i.meta_connection_id ? conexoes.data?.get(i.meta_connection_id) : undefined;
                const qualidade = QUALIDADE[String(i.metadata?.quality_rating ?? "").toUpperCase()];
                return (
                  <li key={i.id} className="space-y-2 px-3 py-3">
                    <div className="flex flex-wrap items-center gap-2">
                      <LogoDoCanal provedor={i.provider_type} className="w-4 h-4" />
                      <span className="text-sm font-medium">{i.name}</span>
                      <StatusDoCanal status={i.status} />
                      {i.is_default && <Badge variant="secondary" className="px-1.5 py-0 text-[10px] font-normal">Padrão</Badge>}
                    </div>
                    <p className="text-[0.8125rem] text-muted-foreground">
                      {meta ? "API Oficial da Meta" : "Zernio"}
                      {i.phone_number ? ` · ${i.phone_number}` : ""}
                      {i.metadata?.verified_name ? ` · ${i.metadata.verified_name}` : ""}
                      {qualidade && <> · qualidade <span className={qualidade.cor}>{qualidade.rotulo}</span></>}
                    </p>
                    {meta && conexao && (
                      <dl className="grid gap-x-4 gap-y-1 font-mono text-[0.8125rem] text-muted-foreground sm:grid-cols-3">
                        <div className="truncate"><dt className="inline font-sans">WABA ID </dt><dd className="inline">{conexao.waba_id}</dd></div>
                        <div className="truncate"><dt className="inline font-sans">Phone Number ID </dt><dd className="inline">{conexao.phone_number_id}</dd></div>
                        <div className="truncate"><dt className="inline font-sans">App ID </dt><dd className="inline">{conexao.app_id || "—"}</dd></div>
                      </dl>
                    )}
                    {meta && conexao && !conexao.app_id && (
                      <p className="text-[0.8125rem] text-warning">Sem App ID: mídia de template não sobe. Preencha em Canais › ⋮ › Configurações.</p>
                    )}
                    {meta && ehAdmin && (
                      <Button variant="ghost" size="sm" className="h-7 px-2 text-[0.8125rem]" disabled={testando === i.id} onClick={() => void testarConexao(i)}>
                        {testando === i.id ? <Loader2 className="mr-1 h-3.5 w-3.5 animate-spin" /> : <Activity className="mr-1 h-3.5 w-3.5" />}
                        Testar conexão
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Recebimento</CardTitle>
          <CardDescription>Sem o webhook funcionando, respostas, status de entrega e fluxos param.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-2">
          {ultimaRecebida.isSuccess && (
            <SimNao
              sim={!!ultimaRecebida.data}
              textoSim={`Última mensagem recebida ${ultimaRecebida.data ? formatDistanceToNow(new Date(ultimaRecebida.data), { addSuffix: true, locale: ptBR }) : ""}`}
              textoNao="Nenhuma mensagem recebida ainda: o webhook ainda não está entregando. Mande um oi do seu celular para o número para testar."
            />
          )}
          {appSecret.isSuccess && (
            <SimNao
              sim={appSecret.data}
              textoSim="App Secret da Meta salvo"
              textoNao="App Secret da Meta não salvo: o webhook da API Oficial recusa todos os eventos."
            />
          )}
        </CardContent>
      </Card>

      {/* O bloco já traz título e instruções; dentro de outro Card ficaria título duplo. */}
      {ehAdmin && <MetaWebhookSetup />}

      {ehAdmin && (
        <Card>
          <CardHeader className="flex flex-col gap-3 space-y-0 sm:flex-row sm:items-start sm:justify-between">
            <div className="space-y-1.5">
              <CardTitle className="flex items-center gap-2"><LogoDoCanal provedor="zernio" />Zernio</CardTitle>
              <CardDescription>Conexão pelo login da Meta, sem criar app nem token. O webhook é configurado sozinho.</CardDescription>
            </div>
            <Button variant="outline" size="sm" onClick={() => navigate("/instances")}>
              {zernioStatus.data?.hasKey ? "Trocar chave em Canais" : "Conectar em Canais"}
            </Button>
          </CardHeader>
          <CardContent>
            {zernioStatus.isLoading ? (
              <p className="text-sm text-muted-foreground">Verificando…</p>
            ) : zernioStatus.isError ? (
              <p className="text-sm text-destructive">{(zernioStatus.error as Error).message}</p>
            ) : (
              <SimNao
                sim={!!zernioStatus.data?.hasKey}
                textoSim="API key da Zernio guardada no Vault"
                textoNao="Nenhuma API key da Zernio salva (só precisa se for conectar pela Zernio)."
              />
            )}
          </CardContent>
        </Card>
      )}
    </div>
  );
}
