import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { CheckCircle2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ProviderChoice } from "@/components/patterns/Integracoes";
import { avisarErro } from "@/lib/erros";

/** RPCs criadas por migração ainda não constam no `types.ts` gerado. */
const rpc = supabase.rpc.bind(supabase) as unknown as (
  fn: string, args?: Record<string, unknown>,
) => Promise<{ data: unknown; error: { message: string } | null }>;

// Os mesmos nomes de _shared/secrets.ts e da whitelist de salvar_chave_ia().
export const SEGREDO = { openai: "ia:openai:api_key", anthropic: "ia:anthropic:api_key", elevenlabs: "elevenlabs:api_key" };
export type ComChave = keyof typeof SEGREDO;

// Sugestões; o campo aceita qualquer modelo. O padrão é o que _shared/ia.ts usa com o campo vazio.
const MODELOS: Record<string, { padrao: string; sugestoes: string[] }> = {
  openai: { padrao: "gpt-5", sugestoes: ["gpt-5", "gpt-5-mini", "gpt-4.1-mini"] },
  anthropic: { padrao: "claude-opus-5-5", sugestoes: ["claude-opus-5-5", "claude-sonnet-5-5", "claude-haiku-5-5"] },
};

const CONFIGS = ["ia_provedor", "ia_modelo", "elevenlabs_voz"];

/** Também usada pelo onboarding, que salva só a chave (`valores` vazio). */
export async function salvar(valores: Record<string, string>, chave?: { servico: ComChave; valor: string }) {
  const agora = new Date().toISOString();
  if (Object.keys(valores).length) {
    const { error } = await supabase.from("app_settings")
      .upsert(Object.entries(valores).map(([key, value]) => ({ key, value, updated_at: agora })), { onConflict: "key" });
    if (error) throw new Error(error.message);
  }
  if (chave?.valor.trim()) {
    const { error: e } = await rpc("salvar_chave_ia", { p_servico: SEGREDO[chave.servico], p_valor: chave.valor });
    if (e) throw new Error(e.message.includes("chave_invalida") ? "Essa chave parece incompleta." : e.message);
  }
}

export function useConfigIA() {
  return useQuery({
    queryKey: ["config-ia"],
    queryFn: async () => {
      const { data, error } = await supabase.from("app_settings").select("key, value").in("key", CONFIGS);
      if (error) throw new Error(error.message);
      return Object.fromEntries(data.map((r) => [r.key, r.value])) as Record<string, string>;
    },
  });
}

/** Só diz se cada chave existe: o valor nunca sai do Vault. */
export function useChavesIA() {
  return useQuery({
    queryKey: ["chaves-ia"],
    queryFn: async () => {
      const pares = await Promise.all((Object.keys(SEGREDO) as ComChave[]).map(async (k) => {
        const { data, error } = await rpc("tem_secret", { p_service: SEGREDO[k] });
        if (error) throw new Error(error.message);
        return [k, data === true] as const;
      }));
      return Object.fromEntries(pares) as Record<ComChave, boolean>;
    },
  });
}

export default function InteligenciaArtificial() {
  const config = useConfigIA();
  const chaves = useChavesIA();

  if (config.isLoading || chaves.isLoading) return <p className="text-sm text-muted-foreground">Carregando…</p>;
  if (config.isError || chaves.isError) {
    return <p className="text-sm text-destructive">{((config.error ?? chaves.error) as Error).message}</p>;
  }
  return (
    <div className="space-y-6">
      <CardDoModelo inicial={config.data!} chaves={chaves.data!} />
      <CardDaVoz inicial={config.data!} temChave={chaves.data!.elevenlabs} />
    </div>
  );
}

function CardDoModelo({ inicial, chaves }: { inicial: Record<string, string>; chaves: Record<ComChave, boolean> }) {
  const qc = useQueryClient();
  const [provedor, setProvedor] = useState(inicial.ia_provedor || "lovable");
  const [modelo, setModelo] = useState(inicial.ia_modelo ?? "");
  const [chave, setChave] = useState("");
  const [salvando, setSalvando] = useState(false);
  const externo = provedor === "openai" || provedor === "anthropic" ? provedor : null;
  const alterado = provedor !== (inicial.ia_provedor || "lovable") || modelo !== (inicial.ia_modelo ?? "") || chave !== "";

  const aoSalvar = async () => {
    setSalvando(true);
    try {
      await salvar({ ia_provedor: provedor, ia_modelo: externo ? modelo.trim() : "" }, externo ? { servico: externo, valor: chave } : undefined);
      setChave("");
      toast.success("Configuração de IA salva");
      qc.invalidateQueries({ queryKey: ["config-ia"] });
      qc.invalidateQueries({ queryKey: ["chaves-ia"] });
    } catch (e) {
      avisarErro("Não foi possível salvar a configuração de IA.", e);
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Modelo de IA</CardTitle>
        <CardDescription>
          Usado pelo card Gerar com IA e pelo áudio da ElevenLabs com texto escrito pela IA. Sem chave, vale a IA do Lovable.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 max-w-2xl">
        {/* Provedor é escolhido por cartão com o logo da marca, nunca por <select> de texto. */}
        <ProviderChoice
          rotulo="Provedor"
          valor={provedor}
          onChange={(v) => { setProvedor(v); setModelo(""); setChave(""); }}
          opcoes={[
            { id: "lovable", marca: "lovable", nome: "IA do Lovable", estado: "padrão, sem chave", pronto: true },
            { id: "openai", marca: "openai", nome: "OpenAI", estado: chaves.openai ? "chave salva" : "precisa da sua chave", pronto: chaves.openai },
            { id: "anthropic", marca: "anthropic", nome: "Anthropic (Claude)", estado: chaves.anthropic ? "chave salva" : "precisa da sua chave", pronto: chaves.anthropic },
          ]}
        />
        {externo && (<>
          <CampoDeChave servico={externo} salva={chaves[externo]} valor={chave} onChange={setChave}
            exemplo={externo === "openai" ? "sk-..." : "sk-ant-..."} />
          <div>
            <Label htmlFor="ia-modelo" className="text-[0.8125rem]">Modelo</Label>
            <Input id="ia-modelo" list="ia-modelos" value={modelo} onChange={(e) => setModelo(e.target.value)}
              placeholder={MODELOS[externo].padrao} className="h-9" />
            <datalist id="ia-modelos">
              {MODELOS[externo].sugestoes.map((m) => <option key={m} value={m} />)}
            </datalist>
            <p className="text-[0.8125rem] text-muted-foreground mt-1">Escolha da lista ou digite outro. Vazio usa {MODELOS[externo].padrao}.</p>
          </div>
          {!chaves[externo] && !chave && (
            <p className="text-[0.8125rem] text-warning">Sem a chave, os fluxos continuam usando a IA do Lovable.</p>
          )}
        </>)}
        {/* Salvar só vira ação quando algo mudou: com dois cards na tela, só o editado fica navy. */}
        <Button onClick={aoSalvar} disabled={salvando || !alterado}>{salvando ? "Salvando…" : "Salvar modelo de IA"}</Button>
        {!alterado && <span className="ml-3 text-[0.8125rem] text-muted-foreground">Nada para salvar.</span>}
      </CardContent>
    </Card>
  );
}

function CardDaVoz({ inicial, temChave }: { inicial: Record<string, string>; temChave: boolean }) {
  const qc = useQueryClient();
  const [voz, setVoz] = useState(inicial.elevenlabs_voz ?? "");
  const [chave, setChave] = useState("");
  const [salvando, setSalvando] = useState(false);
  const alterado = voz !== (inicial.elevenlabs_voz ?? "") || chave !== "";

  const aoSalvar = async () => {
    setSalvando(true);
    try {
      await salvar({ elevenlabs_voz: voz.trim() }, { servico: "elevenlabs", valor: chave });
      setChave("");
      toast.success("ElevenLabs salva");
      qc.invalidateQueries({ queryKey: ["config-ia"] });
      qc.invalidateQueries({ queryKey: ["chaves-ia"] });
      qc.invalidateQueries({ queryKey: ["tem-chave-elevenlabs"] });
    } catch (e) {
      avisarErro("Não foi possível salvar a chave da ElevenLabs.", e);
    } finally {
      setSalvando(false);
    }
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Voz (ElevenLabs)</CardTitle>
        <CardDescription>
          No card Mensagem, o áudio pode ser falado pela ElevenLabs em vez de um arquivo. Chega como áudio MP3.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4 max-w-md">
        <CampoDeChave servico="elevenlabs" salva={temChave} valor={chave} onChange={setChave} exemplo="sk_..." />
        <div>
          <Label htmlFor="elevenlabs-voz" className="text-[0.8125rem]">Voice ID</Label>
          <Input id="elevenlabs-voz" value={voz} onChange={(e) => setVoz(e.target.value)}
            placeholder="Vazio = George, voz pronta" className="h-9 font-mono text-[0.8125rem]" />
          <p className="text-[0.8125rem] text-muted-foreground mt-1">
            Na ElevenLabs, abra Voices, escolha a voz e copie o Voice ID. Qualquer voz fala português.
          </p>
        </div>
        <Button onClick={aoSalvar} disabled={salvando || !alterado}>{salvando ? "Salvando…" : "Salvar voz"}</Button>
        {!alterado && <span className="ml-3 text-[0.8125rem] text-muted-foreground">Nada para salvar.</span>}
      </CardContent>
    </Card>
  );
}

function CampoDeChave({ servico, salva, valor, onChange, exemplo }: {
  servico: ComChave; salva: boolean; valor: string; onChange: (v: string) => void; exemplo: string;
}) {
  const qc = useQueryClient();
  const remover = async () => {
    const { error } = await rpc("delete_secret", { p_service: SEGREDO[servico] });
    if (error) {
      toast.error("Não foi possível remover a chave.");
      return;
    }
    toast.success("Chave removida");
    qc.invalidateQueries({ queryKey: ["chaves-ia"] });
    qc.invalidateQueries({ queryKey: ["tem-chave-elevenlabs"] });
  };

  return (
    <div>
      <Label htmlFor={`chave-${servico}`} className="text-[0.8125rem]">Chave da API</Label>
      <Input id={`chave-${servico}`} type="password" autoComplete="off" value={valor} onChange={(e) => onChange(e.target.value)}
        placeholder={salva ? "Cole uma nova para trocar" : exemplo} className="h-9" />
      {salva && (
        <p className="flex items-center gap-1.5 text-[0.8125rem] text-muted-foreground mt-1">
          <CheckCircle2 className="h-3.5 w-3.5 shrink-0 text-success" />Guardada no Vault.
          <Button variant="link" size="sm" className="h-auto p-0 text-[0.8125rem]" onClick={remover}>Remover</Button>
        </p>
      )}
    </div>
  );
}
