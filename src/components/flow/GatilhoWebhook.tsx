import { useEffect, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { Copy, Loader2, Radio, RefreshCw } from "lucide-react";
import { format } from "date-fns";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import SeletorDeCampo from "./SeletorDeCampo";
import { achatarJson, SO_LEITURA, type Campo } from "./variaveis";

/** RPCs criadas por migração ainda não constam no `types.ts` gerado. */
const rpc = supabase.rpc.bind(supabase) as unknown as (
  fn: string, args?: Record<string, unknown>,
) => Promise<{ data: unknown; error: { message: string } | null }>;

const EXEMPLO = `{
  "telefone": "11999998888",
  "nome": "Maria",
  "empresa": "ACME"
}`;

/**
 * URL, instruções e mapeamento do gatilho Webhook, no card Início. A URL leva o
 * token do fluxo; o mapeamento diz qual caminho do JSON recebido vai para qual campo.
 */
export default function GatilhoWebhook({ flowId, mapeamento, onMapear, campos }: {
  flowId?: string;
  mapeamento: Record<string, string>;
  onMapear: (m: Record<string, string>) => void;
  campos: Campo[];
}) {
  const { ehAdmin } = useAuth();
  const queryClient = useQueryClient();
  const [confirmarRenovar, setConfirmarRenovar] = useState(false);
  // undefined = parado; string|null = ouvindo, com o horário da amostra que já existia.
  const [ouvindoDesde, setOuvindoDesde] = useState<string | null | undefined>(undefined);
  const ouvindo = ouvindoDesde !== undefined;
  const chave = ["flow-webhook-token", flowId];

  // A flow-webhook guarda a última chamada com token válido, em qualquer formato.
  const { data: amostra } = useQuery({
    queryKey: ["flow-webhook-amostra", flowId],
    enabled: !!flowId,
    refetchInterval: ouvindo ? 3000 : false,
    queryFn: async () => {
      const { data, error } = await supabase.from("flows")
        .select("webhook_amostra, webhook_amostra_em").eq("id", flowId!).maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  // Compara com a amostra anterior, não com o relógio daqui: o do servidor pode estar adiantado.
  useEffect(() => {
    if (ouvindo && amostra?.webhook_amostra_em && amostra.webhook_amostra_em !== ouvindoDesde) {
      setOuvindoDesde(undefined);
      toast.success("Chamada recebida: escolha o destino de cada campo");
    }
  }, [amostra, ouvindo, ouvindoDesde]);

  const linhas = achatarJson(amostra?.webhook_amostra ?? null);
  const caminhos = [...linhas.map((l) => l.caminho), ...Object.keys(mapeamento).filter((c) => !linhas.some((l) => l.caminho === c))];
  const exemploDe = (caminho: string) => linhas.find((l) => l.caminho === caminho)?.exemplo;

  // Destinos: os do contato que dá para gravar, os personalizados e os deste fluxo.
  const destinos = campos.filter((c) => c.grupo !== "Fluxo" && (c.chave === "telefone" || !SO_LEITURA.has(c.chave)));
  const mapear = (caminho: string, destino: string | undefined) => {
    const resto = { ...mapeamento };
    delete resto[caminho];
    onMapear(destino ? { ...resto, [caminho]: destino } : resto);
  };
  const usados = Object.values(mapeamento);
  const repetidos = [...new Set(usados.filter((d, i) => usados.indexOf(d) !== i))];

  const { data: token, isError } = useQuery({
    queryKey: chave,
    enabled: !!flowId && ehAdmin,
    queryFn: async () => {
      const { data, error } = await rpc("flow_webhook_token", { p_flow_id: flowId });
      if (error) throw new Error(error.message);
      return data as string;
    },
  });

  const url = token
    ? `https://${import.meta.env.VITE_SUPABASE_PROJECT_ID}.supabase.co/functions/v1/flow-webhook?flow=${flowId}&token=${token}`
    : "";

  const renovar = async () => {
    const { data, error } = await rpc("flow_webhook_token", { p_flow_id: flowId, p_renovar: true });
    setConfirmarRenovar(false);
    if (error) {
      toast.error("Não foi possível gerar uma nova URL");
      return;
    }
    queryClient.setQueryData(chave, data);
    toast.success("Nova URL gerada. A antiga parou de funcionar.");
  };

  return (
    <div className="space-y-3">
      <ul className="list-disc pl-4 space-y-1 text-[0.8125rem] text-muted-foreground">
        <li>Um formulário, CRM ou n8n chama esta URL com <strong className="font-medium text-foreground">POST</strong> e o contato entra no fluxo na hora.</li>
        <li>Sem mapeamento, o JSON precisa ter telefone e nome no primeiro nível; os outros campos viram variáveis. Com mapeamento, aceita qualquer formato.</li>
        <li>Contato novo entra em Contatos. Quem marcou opt-out é ignorado.</li>
        <li>Salve e ative o fluxo para a URL funcionar.</li>
      </ul>

      {!ehAdmin ? (
        <p className="text-[0.8125rem] text-muted-foreground">Só o administrador vê a URL do webhook.</p>
      ) : isError ? (
        <p className="text-[0.8125rem] text-destructive">Não foi possível carregar a URL do webhook.</p>
      ) : (
        <div className="space-y-1.5">
          <Label className="text-[0.8125rem]" htmlFor="url-webhook-fluxo">URL do webhook</Label>
          <div className="flex gap-1">
            <Input id="url-webhook-fluxo" readOnly value={url} placeholder="Gerando..." className="h-8 text-[0.8125rem] font-mono" />
            <Button
              variant="outline" size="icon" aria-label="Copiar URL do webhook" className="h-8 w-8 shrink-0"
              disabled={!url}
              onClick={() => { navigator.clipboard.writeText(url); toast.success("URL copiada"); }}
            >
              <Copy className="w-3.5 h-3.5" />
            </Button>
          </div>
          <p className="text-[0.8125rem] text-muted-foreground">Quem tiver esta URL coloca contatos no fluxo: guarde como uma senha.</p>
          {confirmarRenovar ? (
            <div className="flex items-center gap-2">
              <Button variant="destructive" size="sm" className="h-7 text-[0.8125rem]" onClick={renovar}>Gerar nova URL</Button>
              <Button variant="ghost" size="sm" className="h-7 text-[0.8125rem]" onClick={() => setConfirmarRenovar(false)}>Cancelar</Button>
            </div>
          ) : (
            <Button variant="link" size="sm" className="h-auto p-0 text-[0.8125rem] gap-1" disabled={!url} onClick={() => setConfirmarRenovar(true)}>
              <RefreshCw className="w-3 h-3" /> Gerar nova URL (a antiga para de funcionar)
            </Button>
          )}
        </div>
      )}

      <div className="space-y-2 pt-2 border-t border-border">
        <div className="flex items-center justify-between">
          <Label className="text-[0.8125rem]">Mapeamento dos campos</Label>
          {ouvindo ? (
            <Button variant="link" size="sm" className="h-auto p-0 text-[0.8125rem]" onClick={() => setOuvindoDesde(undefined)}>Parar</Button>
          ) : (
            <Button variant="outline" size="sm" className="h-7 text-[0.8125rem] gap-1" disabled={!flowId}
              onClick={() => setOuvindoDesde(amostra?.webhook_amostra_em ?? null)}>
              <Radio className="w-3 h-3" /> Ouvir teste
            </Button>
          )}
        </div>
        {ouvindo ? (
          <p className="flex items-center gap-1.5 text-[0.8125rem] text-muted-foreground">
            <Loader2 className="w-3 h-3 animate-spin" /> Aguardando uma chamada na URL…
          </p>
        ) : amostra?.webhook_amostra_em ? (
          <p className="text-[0.8125rem] text-muted-foreground">
            Última chamada recebida em {format(new Date(amostra.webhook_amostra_em), "dd/MM HH:mm")}
          </p>
        ) : (
          <p className="text-[0.8125rem] text-muted-foreground">
            Clique em Ouvir teste e mande uma chamada de exemplo do seu sistema para a URL: os campos aparecem aqui.
          </p>
        )}

        {caminhos.map((caminho) => (
          <div key={caminho} className="space-y-1 rounded-md border border-border p-2">
            <div className="flex items-baseline gap-2 min-w-0">
              <code className="text-[0.8125rem] font-mono truncate shrink-0 max-w-[60%]" title={caminho}>{caminho}</code>
              <span className="text-[0.8125rem] text-muted-foreground truncate" title={exemploDe(caminho)}>
                {exemploDe(caminho) ?? "(não veio na última chamada)"}
              </span>
            </div>
            <SeletorDeCampo
              valor={mapeamento[caminho]}
              onChange={(d) => mapear(caminho, d)}
              campos={destinos}
              textoVazio="Ignorar"
            />
          </div>
        ))}

        {Object.keys(mapeamento).length > 0 && !usados.includes("telefone") && (
          <p className="text-[0.8125rem] text-destructive">Escolha qual campo é o Telefone</p>
        )}
        {repetidos.map((d) => (
          <p key={d} className="text-[0.8125rem] text-destructive">
            Mais de um campo vai para {destinos.find((c) => c.chave === d)?.rotulo ?? d}
          </p>
        ))}
      </div>

      <div>
        <Label className="text-[0.8125rem]">Exemplo de corpo sem mapeamento (JSON)</Label>
        <pre className="mt-1 rounded-lg border border-border bg-muted/30 p-2 text-[0.8125rem] font-mono overflow-x-auto">{EXEMPLO}</pre>
      </div>
    </div>
  );
}
