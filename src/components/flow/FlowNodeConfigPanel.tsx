import { type Node } from "@xyflow/react";
import { X, Trash2, Info, Plus } from "lucide-react";
import { Link } from "react-router-dom";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import { useBroadcasts } from "@/hooks/useBroadcasts";
import { useFlows } from "@/hooks/useFlows";
import { MediaUploader } from "@/components/wizard/MediaUploader";
import { supabase } from "@/integrations/supabase/client";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import GatilhoWebhook from "./GatilhoWebhook";
import InserirVariavel from "./InserirVariavel";
import SeletorDeCampo from "./SeletorDeCampo";
import { camposDisponiveis, chaveValida, SO_LEITURA } from "./variaveis";
import { novoIdDeCaminho, type ConfigDoCard, type DadosDoCard } from "./tiposDeCard";
import { avisarErro } from "@/lib/erros";

/** RPCs criadas por migração ainda não constam no `types.ts` gerado. */
const rpc = supabase.rpc.bind(supabase) as unknown as (
  fn: string, args?: Record<string, unknown>,
) => Promise<{ data: unknown; error: { message: string } | null }>;

const OPERADORES = [
  { valor: "contem", rotulo: "Contém" },
  { valor: "igual", rotulo: "É igual a" },
  { valor: "comeca", rotulo: "Começa com" },
  { valor: "preenchido", rotulo: "Está preenchido" },
];

type Ramo = { id: string; nome: string; peso: number | "" };
type Caso = { id: string; operador?: string; valor?: string };
type Componente = { type?: string; format?: string; text?: string; mediaUrl?: string; buttons?: { type?: string; text?: string }[] };

const MODELO_CORPO_HTTP = `{
  "nome": "{{nome}}",
  "telefone": "{{telefone}}",
  "origem": "whatsapp"
}`;

// O servidor troca {{campo}} pelo valor; aqui um 0 no lugar basta para conferir a forma.
const corpoHttpValido = (modelo: string) => {
  try {
    JSON.parse(modelo.replace(/\{\{\w+\}\}/g, "0"));
    return true;
  } catch {
    return false;
  }
};

interface Props {
  node: Node;
  allNodes?: Node[];
  onUpdate: (nodeId: string, config: ConfigDoCard) => void;
  onDelete: (nodeId: string) => void;
  onClose: () => void;
}

export default function FlowNodeConfigPanel({ node, allNodes, onUpdate, onDelete, onClose }: Props) {
  const nodeType = (node.data as DadosDoCard).type || "message";
  const config: ConfigDoCard = (node.data as DadosDoCard).config || {};
  const flowId = (node.data as DadosDoCard).flowId;
  const { campaigns } = useBroadcasts();
  const { data: flows = [] } = useFlows();
  const queryClient = useQueryClient();
  const modo: string = config.content_type ?? "template";

  const { data: metaTemplates = [] } = useQuery({
    queryKey: ['meta-templates'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('meta_templates')
        .select('*')
        .order('created_at', { ascending: false });
      if (error) throw error;
      return data;
    },
  });

  // Chaves de custom_fields que já existem nos contatos: viram opção nos seletores de campo.
  const { data: personalizados = [] } = useQuery({
    queryKey: ['campos-personalizados'],
    queryFn: async () => {
      const { data, error } = await supabase.rpc('campos_personalizados');
      if (error) throw error;
      return data ?? [];
    },
  });
  const campos = camposDisponiveis(personalizados, allNodes ?? []);
  const pelaVoz = modo === "audio" && (config.audio_fonte === "voz" || config.audio_fonte === "voz_ia");

  // A chave fica no Vault: aqui só dá para saber se existe, para avisar antes de o fluxo falhar.
  const { data: temElevenLabs } = useQuery({
    queryKey: ['tem-chave-elevenlabs'],
    enabled: pelaVoz,
    queryFn: async () => {
      const { data, error } = await rpc('tem_secret', { p_service: 'elevenlabs:api_key' });
      if (error) throw new Error(error.message);
      return data === true;
    },
  });

  const set = (key: string, value: unknown) => {
    onUpdate(node.id, { ...config, [key]: value });
  };

  const extractBodyText = (components: unknown): string => {
    if (!Array.isArray(components)) return '';
    const body = components.find((c: Componente) => c.type === 'BODY');
    return body?.text || '';
  };

  // Trocar de modo limpa as chaves do outro: o executor decide pelo que está no config.
  const trocarModo = (novo: string) => {
    const {
      template_id, template_name, template_language, template_variables, header_media, botoes,
      ramificar_botoes, media_url, file_name, content, audio_fonte, ...resto
    } = config;
    const manterTexto = novo !== "template" && modo !== "template" && content;
    onUpdate(node.id, { ...resto, content_type: novo, ...(manterTexto ? { content } : {}) });
  };

  // {{1}}, {{2}}… do corpo, na ordem que a Meta espera os parâmetros.
  const variaveisDoCorpo = (texto: string) =>
    [...new Set([...texto.matchAll(/\{\{(\d+)\}\}/g)].map((m) => m[1]))].sort((a, b) => Number(a) - Number(b));

  return (
    <div className="w-[300px] border-l bg-background p-4 overflow-y-auto shrink-0 space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-semibold text-sm">Configurar card</h3>
        <Button variant="ghost" size="icon" aria-label="Fechar painel" className="h-7 w-7" onClick={onClose}>
          <X className="w-4 h-4" />
        </Button>
      </div>

      {/* Common label */}
      <div>
        <Label className="text-[0.8125rem]">Rótulo</Label>
        <Input
          value={config.label || ""}
          onChange={(e) => set("label", e.target.value)}
          placeholder="Nome do card"
          className="h-8"
        />
      </div>

      {/* Type-specific fields */}
      {nodeType === "message" && (
        <div className="space-y-3">
          <div>
            <Label className="text-[0.8125rem]">Tipo de mensagem</Label>
            <Select value={modo} onValueChange={trocarModo}>
              <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="template">Template aprovado</SelectItem>
                <SelectItem value="text">Texto</SelectItem>
                <SelectItem value="image">Imagem</SelectItem>
                <SelectItem value="document">Documento (PDF)</SelectItem>
                <SelectItem value="audio">Áudio</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {modo === "template" ? (<>
            <div>
              <Label className="text-[0.8125rem]">Template de mensagem</Label>
              <Select
                value={config.template_id || ""}
                onValueChange={(v) => {
                  const tpl = metaTemplates.find((t) => t.id === v);
                  if (tpl) {
                    const bodyText = extractBodyText(tpl.components);
                    const componentes = Array.isArray(tpl.components) ? tpl.components as Componente[] : [];
                    const header = componentes.find((c) => c?.type === 'HEADER');
                    const botoes = (componentes.find((c) => c?.type === 'BUTTONS')?.buttons ?? [])
                      .filter((b) => b?.type === 'QUICK_REPLY' && b.text)
                      .map((b) => String(b.text));
                    // Vai como template: texto livre só chega a quem falou com o número nas últimas 24 h.
                    onUpdate(node.id, {
                      ...config,
                      template_id: tpl.id,
                      template_name: tpl.name,
                      template_language: tpl.language || 'pt_BR',
                      content: bodyText,
                      content_type: "template",
                      template_variables: variaveisDoCorpo(bodyText).map(() => ''),
                      header_media: header && ['IMAGE', 'VIDEO', 'DOCUMENT'].includes(header.format) && header.mediaUrl
                        ? { type: header.format, url: header.mediaUrl }
                        : null,
                      botoes,
                    });
                  }
                }}
              >
                <SelectTrigger className="h-8"><SelectValue placeholder="Selecione um template" /></SelectTrigger>
                <SelectContent>
                  {metaTemplates.length === 0 && (
                    <SelectItem value="__empty" disabled>Nenhum template criado</SelectItem>
                  )}
                  {metaTemplates.map((t) => (
                    <SelectItem key={t.id} value={t.id} disabled={t.status !== 'APPROVED'}>
                      {t.name}
                      <span className="ml-2 text-muted-foreground text-[0.8125rem]">
                        ({t.status === 'APPROVED' ? t.category : t.status === 'REJECTED' ? 'Rejeitado' : 'Aguardando aprovação da Meta'})
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>

            {config.template_id && config.content && (
              <div className="rounded-lg border border-border bg-muted/30 p-3 space-y-1">
                <p className="text-[0.8125rem] font-medium text-muted-foreground">Preview</p>
                <p className="text-[0.8125rem] text-foreground whitespace-pre-wrap line-clamp-6">{config.content}</p>
              </div>
            )}

            {config.template_id && variaveisDoCorpo(config.content || '').map((n, i) => {
              const mudar = (v: string) => {
                const valores = [...(config.template_variables ?? [])];
                valores[i] = v;
                set("template_variables", valores);
              };
              return (
                <div key={n}>
                  <div className="flex items-center justify-between">
                    <Label htmlFor={`tpl-var-${node.id}-${i}`} className="text-[0.8125rem]">Variável {`{{${n}}}`}</Label>
                    <InserirVariavel alvoId={`tpl-var-${node.id}-${i}`} valor={config.template_variables?.[i] ?? ''} onChange={mudar} campos={campos} />
                  </div>
                  <Input
                    id={`tpl-var-${node.id}-${i}`}
                    value={config.template_variables?.[i] ?? ''}
                    onChange={(e) => mudar(e.target.value)}
                    placeholder="Ex.: {{nome}}"
                    className="h-8"
                  />
                </div>
              );
            })}
            {config.template_id && variaveisDoCorpo(config.content || '').length > 0 && (
              <p className="text-[0.8125rem] text-muted-foreground">
                Clique em Variável para usar um campo do contato, como o nome ou um campo personalizado.
              </p>
            )}

            {!config.template_id && (
              <p className="text-[0.8125rem] text-muted-foreground">Selecione um template para configurar esta mensagem.</p>
            )}
          </>) : (<>
            {modo === "audio" && (
              <div>
                <Label className="text-[0.8125rem]">Origem do áudio</Label>
                <Select
                  value={config.audio_fonte || "arquivo"}
                  onValueChange={(v) => {
                    const { media_url, file_name, ...resto } = config;
                    onUpdate(node.id, { ...resto, audio_fonte: v });
                  }}
                >
                  <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="arquivo">Arquivo (MP3 ou OGG)</SelectItem>
                    <SelectItem value="voz">ElevenLabs: eu escrevo o texto</SelectItem>
                    <SelectItem value="voz_ia">ElevenLabs: a IA escreve o texto</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            )}
            {modo !== "text" && !pelaVoz && (
              <MediaUploader
                headerType={modo === "image" ? "IMAGE" : modo === "document" ? "DOCUMENT" : "AUDIO"}
                mediaUrl={config.media_url}
                fileName={config.file_name}
                onUpload={(media_url, file_name) => onUpdate(node.id, { ...config, media_url, file_name })}
                onRemove={() => {
                  const { media_url, file_name, ...resto } = config;
                  onUpdate(node.id, resto);
                }}
              />
            )}
            {(modo !== "audio" || pelaVoz) && (
              <div>
                <div className="flex items-center justify-between">
                  <Label htmlFor={`msg-texto-${node.id}`} className="text-[0.8125rem]">
                    {modo === "text" ? "Texto" : config.audio_fonte === "voz" ? "Texto que a voz vai falar"
                      : config.audio_fonte === "voz_ia" ? "O que a IA deve dizer" : "Legenda (opcional)"}
                  </Label>
                  <InserirVariavel alvoId={`msg-texto-${node.id}`} valor={config.content || ""} onChange={(v) => set("content", v)} campos={campos} />
                </div>
                <Textarea
                  id={`msg-texto-${node.id}`}
                  value={config.content || ""}
                  onChange={(e) => set("content", e.target.value)}
                  placeholder={config.audio_fonte === "voz_ia"
                    ? "Ex.: Agradeça {{primeiro_nome}} pelo interesse e convide para uma conversa amanhã"
                    : "Oi {{nome}}, {tudo bem|como vai}?"}
                  rows={modo === "text" || pelaVoz ? 4 : 2}
                />
                <p className="text-[0.8125rem] text-muted-foreground mt-1">
                  Clique em Variável para inserir um campo do contato. {'{a|b}'} sorteia uma das opções.
                </p>
                {pelaVoz && (
                  <p className="text-[0.8125rem] text-muted-foreground mt-1">
                    {config.audio_fonte === "voz_ia"
                      ? "A IA das Configurações escreve o texto e a ElevenLabs fala, na hora, para cada contato."
                      : "A ElevenLabs fala com a voz das Configurações, na hora, para cada contato."}
                  </p>
                )}
                {pelaVoz && temElevenLabs === false && (
                  <p className="text-[0.8125rem] text-destructive mt-1">
                    Falta a chave da ElevenLabs em{" "}
                    <Link to="/settings?aba=apis" className="underline">Configurações › APIs</Link>.
                  </p>
                )}
              </div>
            )}
            <div className="p-3 bg-muted/50 border border-border rounded-lg flex items-start gap-2">
              <Info className="w-4 h-4 text-muted-foreground mt-0.5 shrink-0" />
              <p className="text-[0.8125rem] text-muted-foreground">
                Só chega se o contato falou com o número nas últimas 24 h, como depois de "Esperar resposta" ou num
                fluxo que começa por mensagem recebida. Fora dessa janela, só template aprovado chega.
              </p>
            </div>
          </>)}

          <div className="flex items-center justify-between pt-2 border-t border-border">
            <div>
              <Label className="text-[0.8125rem]">Esperar resposta</Label>
              <p className="text-[0.8125rem] text-muted-foreground">Segue por "Respondeu" ou, no fim do prazo, por "Sem resposta"</p>
            </div>
            <Switch checked={!!config.wait_for_reply} onCheckedChange={(v) => set("wait_for_reply", v)} />
          </div>
          {config.wait_for_reply && (
            <div>
              <Label className="text-[0.8125rem]">Prazo (horas)</Label>
              <Input
                type="number"
                min={1}
                max={168}
                value={config.wait_timeout_hours ?? 24}
                onChange={(e) => set("wait_timeout_hours", e.target.value === "" ? "" : Math.min(168, Math.max(1, Number(e.target.value))))}
                className="h-8"
              />
            </div>
          )}
          {config.wait_for_reply && modo === "template" && config.botoes?.length > 0 && (
            <div className="flex items-center justify-between">
              <div>
                <Label className="text-[0.8125rem]">Um caminho por botão</Label>
                <p className="text-[0.8125rem] text-muted-foreground">Cada botão ganha uma saída; o resto segue por "Outra resposta"</p>
              </div>
              <Switch checked={!!config.ramificar_botoes} onCheckedChange={(v) => set("ramificar_botoes", v)} />
            </div>
          )}
        </div>
      )}

      {nodeType === "delay" && (
        <>
          <div className="flex gap-2">
            <div className="flex-1">
              <Label className="text-[0.8125rem]">Duração</Label>
              <Input
                type="number"
                value={config.duration || ""}
                onChange={(e) => set("duration", Number(e.target.value))}
                placeholder="5"
                className="h-8"
              />
            </div>
            <div className="flex-1">
              <Label className="text-[0.8125rem]">Unidade</Label>
              <Select value={config.unit || "minutes"} onValueChange={(v) => set("unit", v)}>
                <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="minutes">Minutos</SelectItem>
                  <SelectItem value="hours">Horas</SelectItem>
                  <SelectItem value="days">Dias</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>
          <div>
            <Label className="text-[0.8125rem]">Modo</Label>
            <Select value={config.wait_mode || "fixed"} onValueChange={(v) => set("wait_mode", v)}>
              <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="fixed">Tempo fixo</SelectItem>
                <SelectItem value="reply_or_timeout">Aguardar resposta (ou timeout)</SelectItem>
              </SelectContent>
            </Select>
          </div>
        </>
      )}

      {nodeType === "trigger" && (
        <>
          <div>
            <Label className="text-[0.8125rem]">Tipo de gatilho</Label>
            <Select value={config.trigger_type || "message_received"} onValueChange={(v) => set("trigger_type", v)}>
              <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="message_received">Mensagem recebida</SelectItem>
                <SelectItem value="keyword">Palavra-chave</SelectItem>
                <SelectItem value="after_campaign">Resposta de campanha</SelectItem>
                <SelectItem value="webhook">Webhook (sistema externo)</SelectItem>
                <SelectItem value="manual">Manual</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {config.trigger_type === "keyword" && (
            <>
              <div>
                <Label className="text-[0.8125rem]">Palavra-chave</Label>
                <Input
                  value={config.keyword || ""}
                  onChange={(e) => set("keyword", e.target.value)}
                  placeholder="Ex: quero saber mais"
                  className="h-8"
                />
              </div>
              <div>
                <Label className="text-[0.8125rem]">Modo de comparação</Label>
                <Select value={config.match_mode || "contains"} onValueChange={(v) => set("match_mode", v)}>
                  <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="contains">Contém</SelectItem>
                    <SelectItem value="exact">Exato</SelectItem>
                    <SelectItem value="starts_with">Começa com</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </>
          )}

          {config.trigger_type === "webhook" && (
            <GatilhoWebhook
              flowId={flowId}
              mapeamento={config.mapeamento ?? {}}
              onMapear={(m) => set("mapeamento", m)}
              campos={campos}
            />
          )}

          {(config.trigger_type === "message_received" || config.trigger_type === "keyword" || config.trigger_type === "webhook" || !config.trigger_type) && (
            <>
              <div className="flex items-center justify-between pt-2 border-t border-border">
                <div>
                  <Label className="text-[0.8125rem]">Modo de teste</Label>
                  <p className="text-[0.8125rem] text-muted-foreground">Só dispara para um número específico</p>
                </div>
                <Switch
                  checked={!!config.test_mode}
                  onCheckedChange={(v) => set("test_mode", v)}
                />
              </div>
              {config.test_mode && (
                <div>
                  <Label className="text-[0.8125rem]">Número de teste</Label>
                  <Input
                    value={config.test_phone || ""}
                    onChange={(e) => set("test_phone", e.target.value)}
                    placeholder="5511999999999"
                    className="h-8"
                  />
                  <p className="text-[0.8125rem] text-muted-foreground mt-1">
                    Só este número ativa o fluxo
                  </p>
                </div>
              )}
            </>
          )}

          {config.trigger_type === "after_campaign" && (
            <div className="space-y-3">
              <div className="p-3 bg-muted/50 border border-border rounded-lg space-y-2">
                <div className="flex items-start gap-2">
                  <Info className="w-4 h-4 text-muted-foreground mt-0.5 shrink-0" />
                  <p className="text-[0.8125rem] text-muted-foreground">
                    Este fluxo será ativado quando um lead responder a uma campanha vinculada.
                  </p>
                </div>
              </div>

              <div>
                <Label className="text-[0.8125rem]">Vincular campanha</Label>
                <Select
                  value=""
                  onValueChange={async (campaignId) => {
                    const { error } = await supabase
                      .from("broadcast_campaigns")
                      .update({ flow_id: flowId })
                      .eq("id", campaignId);
                    if (error) {
                      avisarErro("Não foi possível vincular a campanha.", error);
                    } else {
                      toast.success("Campanha vinculada");
                      queryClient.invalidateQueries({ queryKey: ["broadcast-campaigns"] });
                    }
                  }}
                >
                  <SelectTrigger className="h-8"><SelectValue placeholder="Selecione uma campanha" /></SelectTrigger>
                  <SelectContent>
                    {campaigns
                      .filter((c) => !c.flow_id)
                      .map((c) => (
                        <SelectItem key={c.id} value={c.id}>
                          {c.name} ({c.total_recipients} dest.)
                        </SelectItem>
                      ))}
                    {campaigns.filter((c) => !c.flow_id).length === 0 && (
                      <SelectItem value="__none" disabled>Nenhuma campanha disponível</SelectItem>
                    )}
                  </SelectContent>
                </Select>
              </div>

              {(() => {
                const linkedCampaigns = campaigns.filter((c) => c.flow_id === flowId);
                if (linkedCampaigns.length > 0) {
                  return (
                    <div className="space-y-1">
                      <Label className="text-[0.8125rem]">Campanhas vinculadas</Label>
                      {linkedCampaigns.map((c) => (
                        <div key={c.id} className="flex items-center justify-between text-[0.8125rem] px-2 py-1.5 bg-background rounded border border-border">
                          <div className="flex items-center gap-2">
                            <span className="font-medium text-foreground">{c.name}</span>
                            <span className="text-muted-foreground">({c.total_recipients} dest.)</span>
                          </div>
                          <Button
                            variant="ghost"
                            size="icon" aria-label="Desvincular campanha"
                            className="h-5 w-5 shrink-0"
                            onClick={async () => {
                              const { error } = await supabase
                                .from("broadcast_campaigns")
                                .update({ flow_id: null })
                                .eq("id", c.id);
                              if (!error) {
                                toast.success("Campanha desvinculada");
                                queryClient.invalidateQueries({ queryKey: ["broadcast-campaigns"] });
                              }
                            }}
                          >
                            <X className="w-3 h-3" />
                          </Button>
                        </div>
                      ))}
                    </div>
                  );
                }
                return (
                  <p className="text-[0.8125rem] text-muted-foreground">Nenhuma campanha vinculada a este fluxo ainda.</p>
                );
              })()}

              <div>
                <Label className="text-[0.8125rem]">Delay antes de ativar (opcional)</Label>
                <div className="flex gap-2">
                  <Input
                    type="number"
                    value={config.delay_after || ""}
                    onChange={(e) => set("delay_after", Number(e.target.value))}
                    placeholder="0"
                    className="h-8 flex-1"
                  />
                  <Select value={config.delay_unit || "minutes"} onValueChange={(v) => set("delay_unit", v)}>
                    <SelectTrigger className="h-8 w-[100px]"><SelectValue /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="minutes">Min</SelectItem>
                      <SelectItem value="hours">Horas</SelectItem>
                      <SelectItem value="days">Dias</SelectItem>
                    </SelectContent>
                  </Select>
                </div>
              </div>
            </div>
          )}

          {(config.trigger_type === "message_received" || !config.trigger_type) && (
            <div>
              <Label className="text-[0.8125rem]">Filtro (opcional)</Label>
              <Input
                value={config.filter_keyword || ""}
                onChange={(e) => set("filter_keyword", e.target.value)}
                placeholder="Qualquer mensagem (vazio = todas)"
                className="h-8"
              />
            </div>
          )}

          <div>
            <Label className="text-[0.8125rem]">Descrição</Label>
            <Textarea
              value={config.description || ""}
              onChange={(e) => set("description", e.target.value)}
              placeholder="Ponto de entrada do fluxo"
              rows={2}
            />
          </div>
        </>
      )}

      {(nodeType === "condition" || nodeType === "switch") && (
        <div className="space-y-3">
          <div>
            <Label className="text-[0.8125rem]">Verificar</Label>
            <Select value={config.fonte || "resposta"} onValueChange={(v) => set("fonte", v)}>
              <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="resposta">Última resposta do contato</SelectItem>
                <SelectItem value="campo">Campo do contato</SelectItem>
                <SelectItem value="tag">Tag do contato</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {config.fonte === "campo" && (
            <div>
              <Label className="text-[0.8125rem]">Campo</Label>
              <SeletorDeCampo valor={config.campo} onChange={(v) => set("campo", v)} campos={campos} />
              <CampoInvalido campo={config.campo} />
            </div>
          )}
          {nodeType === "switch" && (() => {
            const casos: Caso[] = config.casos ?? [];
            const mudar = (i: number, chave: keyof Caso, v: string) =>
              set("casos", casos.map((c, j) => (j === i ? { ...c, [chave]: v } : c)));
            return (<>
              <Label className="text-[0.8125rem]">Condições</Label>
              {casos.map((c, i) => (
                <div key={c.id} className="flex items-center gap-1.5">
                  {config.fonte !== "tag" && (
                    <Select value={c.operador || "contem"} onValueChange={(v) => mudar(i, "operador", v)}>
                      <SelectTrigger className="h-8 w-[112px] shrink-0" aria-label={`Regra da condição ${i + 1}`}><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {OPERADORES.map((o) => <SelectItem key={o.valor} value={o.valor}>{o.rotulo}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  )}
                  {(config.fonte === "tag" || c.operador !== "preenchido") && (
                    <Input
                      value={c.valor || ""}
                      onChange={(e) => mudar(i, "valor", e.target.value)}
                      placeholder={config.fonte === "tag" ? "Tag" : "Valor"}
                      aria-label={`Valor da condição ${i + 1}`}
                      className="h-8 min-w-0 flex-1"
                    />
                  )}
                  <Button
                    variant="ghost" size="icon" aria-label={`Remover condição ${i + 1}`} className="h-7 w-7 shrink-0 ml-auto"
                    disabled={casos.length <= 1}
                    onClick={() => set("casos", casos.filter((_, j) => j !== i))}
                  >
                    <X className="w-3.5 h-3.5" />
                  </Button>
                </div>
              ))}
              <Button
                variant="outline" size="sm" className="w-full"
                onClick={() => set("casos", [...casos, { id: novoIdDeCaminho(), operador: "contem", valor: "" }])}
              >
                <Plus className="w-4 h-4 mr-1" />Nova condição
              </Button>
              <p className="text-[0.8125rem] text-muted-foreground">
                Testa de cima para baixo e segue pela primeira que bater; se nenhuma bater, segue por "Nenhuma".
                {config.fonte !== "tag" && " Separe opções por vírgula."} Maiúsculas e acentos não fazem diferença.
              </p>
            </>);
          })()}
          {nodeType === "condition" && config.fonte !== "tag" && (
            <div>
              <Label className="text-[0.8125rem]">Regra</Label>
              <Select value={config.operador || "contem"} onValueChange={(v) => set("operador", v)}>
                <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {OPERADORES.map((o) => <SelectItem key={o.valor} value={o.valor}>{o.rotulo}</SelectItem>)}
                </SelectContent>
              </Select>
            </div>
          )}
          {nodeType === "condition" && (config.fonte === "tag" || config.operador !== "preenchido") && (
            <div>
              <Label className="text-[0.8125rem]">{config.fonte === "tag" ? "Tag" : "Valor"}</Label>
              <Input
                value={config.valor || ""}
                onChange={(e) => set("valor", e.target.value)}
                placeholder={config.fonte === "tag" ? "Ex.: vip" : "Ex.: sim, quero, s"}
                className="h-8"
              />
            </div>
          )}
          {nodeType === "condition" && (
            <p className="text-[0.8125rem] text-muted-foreground">
              {config.fonte !== "tag" && "Separe opções por vírgula. "}
              Maiúsculas e acentos não fazem diferença. Liga o próximo passo em "Sim" e em "Não".
            </p>
          )}
        </div>
      )}

      {nodeType === "randomizer" && (() => {
        const ramos: Ramo[] = config.ramos ?? [];
        const mudar = (i: number, chave: "nome" | "peso", v: string | number) =>
          set("ramos", ramos.map((r, j) => (j === i ? { ...r, [chave]: v } : r)));
        const soma = ramos.reduce((total, r) => total + (Number(r.peso) || 0), 0);
        return (
          <div className="space-y-3">
            <Label className="text-[0.8125rem]">Caminhos</Label>
            {ramos.map((r, i) => (
              <div key={r.id} className="flex items-center gap-1.5">
                <Input
                  value={r.nome}
                  onChange={(e) => mudar(i, "nome", e.target.value)}
                  aria-label={`Nome do caminho ${i + 1}`}
                  className="h-8 min-w-0 flex-1"
                />
                <div className="relative w-20 shrink-0">
                  <Input
                    type="number" min={0} max={100}
                    value={r.peso}
                    onChange={(e) => mudar(i, "peso", e.target.value === "" ? "" : Math.max(0, Number(e.target.value)))}
                    aria-label={`Porcentagem do caminho ${i + 1}`}
                    className="h-8 pr-6"
                  />
                  <span className="pointer-events-none absolute right-2 top-1/2 -translate-y-1/2 text-[0.8125rem] text-muted-foreground">%</span>
                </div>
                <Button
                  variant="ghost" size="icon" aria-label={`Remover caminho ${i + 1}`} className="h-7 w-7 shrink-0"
                  disabled={ramos.length <= 2}
                  onClick={() => set("ramos", ramos.filter((_, j) => j !== i))}
                >
                  <X className="w-3.5 h-3.5" />
                </Button>
              </div>
            ))}
            <Button
              variant="outline" size="sm" className="w-full"
              onClick={() => set("ramos", [...ramos, { id: novoIdDeCaminho(), nome: String.fromCharCode(65 + ramos.length), peso: 0 }])}
            >
              <Plus className="w-4 h-4 mr-1" />Novo caminho
            </Button>
            {soma !== 100 && (
              <p className="text-[0.8125rem] text-warning">
                A soma está em {soma}%. Funciona assim mesmo, na proporção, mas fica mais fácil de ler somando 100%.
              </p>
            )}
            <p className="text-[0.8125rem] text-muted-foreground">
              Cada contato segue por um caminho sorteado nessa proporção. Serve para testar duas mensagens (teste A/B) ou
              dividir os leads entre vendedores.
            </p>
          </div>
        );
      })()}

      {nodeType === "ai" && (
        <div className="space-y-3">
          <div>
            <div className="flex items-center justify-between">
              <Label htmlFor={`ia-prompt-${node.id}`} className="text-[0.8125rem]">O que a IA deve escrever</Label>
              <InserirVariavel alvoId={`ia-prompt-${node.id}`} valor={config.prompt || ""} onChange={(v) => set("prompt", v)} campos={campos} />
            </div>
            <Textarea
              id={`ia-prompt-${node.id}`}
              value={config.prompt || ""}
              onChange={(e) => set("prompt", e.target.value)}
              placeholder="Ex.: Escreva uma resposta curta e simpática para {{primeiro_nome}}, que disse: {{ultima_resposta}}"
              rows={5}
            />
          </div>
          <div>
            <Label className="text-[0.8125rem]">Salvar o resultado em</Label>
            <SeletorDeCampo
              valor={config.campo}
              onChange={(v) => set("campo", v)}
              campos={campos.filter((c) => !SO_LEITURA.has(c.chave))}
            />
            <CampoInvalido campo={config.campo} />
          </div>
          <p className="text-[0.8125rem] text-muted-foreground">
            Depois use {`{{${config.campo || "campo"}}}`} numa Mensagem. Usa o modelo de{" "}
            <Link to="/settings?aba=apis" className="underline">Configurações › APIs</Link>; sem chave
            lá, usa a IA do Lovable. Se a IA falhar, o fluxo segue e o campo fica como estava.
          </p>
        </div>
      )}

      {nodeType === "save_reply" && (
        <div className="space-y-3">
          <div>
            <Label className="text-[0.8125rem]">Campo</Label>
            <SeletorDeCampo
              valor={config.campo}
              onChange={(v) => set("campo", v)}
              campos={campos.filter((c) => !SO_LEITURA.has(c.chave))}
            />
            <CampoInvalido campo={config.campo} />
          </div>
          <p className="text-[0.8125rem] text-muted-foreground">
            Grava a última resposta do contato num campo dele. Depois use {`{{${config.campo || "campo"}}}`} nas mensagens.
            Para criar um campo, digite o nome na busca.
          </p>
          <p className="text-[0.8125rem] text-muted-foreground">
            Exemplo: Mensagem "Qual seu e-mail?" com Esperar resposta, depois Salvar em campo email.
          </p>
        </div>
      )}

      {nodeType === "http" && (
        <div className="space-y-3">
          <div>
            <Label className="text-[0.8125rem]">URL (https)</Label>
            <Input
              value={config.url || ""}
              onChange={(e) => set("url", e.target.value.trim())}
              placeholder="https://..."
              className="h-8"
            />
            {config.url && !config.url.startsWith("https://") && (
              <p className="text-[0.8125rem] text-destructive mt-1">A URL precisa começar com https://</p>
            )}
          </div>
          <div>
            <div className="flex items-center justify-between">
              <Label htmlFor={`http-corpo-${node.id}`} className="text-[0.8125rem]">Corpo (JSON, opcional)</Label>
              <div className="flex items-center gap-1">
                {!config.corpo && (
                  <Button variant="link" size="sm" className="h-auto p-0 text-[0.8125rem]" onClick={() => set("corpo", MODELO_CORPO_HTTP)}>
                    Usar modelo
                  </Button>
                )}
                <InserirVariavel
                  alvoId={`http-corpo-${node.id}`}
                  valor={config.corpo || ""}
                  onChange={(v) => set("corpo", v)}
                  campos={camposDisponiveis(personalizados, allNodes ?? [], true)}
                />
              </div>
            </div>
            <Textarea
              id={`http-corpo-${node.id}`}
              value={config.corpo || ""}
              onChange={(e) => set("corpo", e.target.value)}
              placeholder={MODELO_CORPO_HTTP}
              rows={6}
              className="font-mono text-[0.8125rem]"
            />
            {config.corpo && !corpoHttpValido(config.corpo) && (
              <p className="text-[0.8125rem] text-destructive mt-1">Não é um JSON válido</p>
            )}
          </div>
          <p className="text-[0.8125rem] text-muted-foreground">
            Envia um POST para um CRM, n8n ou Zapier. No corpo, clique em Variável para inserir um campo do contato;
            o valor entra como texto do JSON. Vazio, vão telefone, nome, fluxo_id, execucao_id e todas as variáveis.
            Se o sistema pedir token, coloque na URL. Se o envio falhar, o fluxo segue.
          </p>
        </div>
      )}

      {nodeType === "end" && (
        <div className="space-y-3">
          <div>
            <Label className="text-[0.8125rem]">Ao chegar aqui</Label>
            <Select value={config.acao || "encerrar"} onValueChange={(v) => set("acao", v)}>
              <SelectTrigger className="h-8"><SelectValue /></SelectTrigger>
              <SelectContent>
                <SelectItem value="encerrar">Encerrar o fluxo</SelectItem>
                <SelectItem value="outro_fluxo">Ir para outro fluxo</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {config.acao === "outro_fluxo" && (
            <>
              <div>
                <Label className="text-[0.8125rem]">Fluxo</Label>
                <Select value={config.flow_id || ""} onValueChange={(v) => set("flow_id", v)}>
                  <SelectTrigger className="h-8"><SelectValue placeholder="Selecione um fluxo" /></SelectTrigger>
                  <SelectContent>
                    {flows.filter((f) => f.id !== flowId).map((f) => (
                      <SelectItem key={f.id} value={f.id}>{f.name}</SelectItem>
                    ))}
                    {flows.filter((f) => f.id !== flowId).length === 0 && (
                      <SelectItem value="__none" disabled>Nenhum outro fluxo</SelectItem>
                    )}
                  </SelectContent>
                </Select>
              </div>
              <p className="text-[0.8125rem] text-muted-foreground">
                O contato começa o outro fluxo pelo primeiro card depois do Início, mesmo que ele esteja desativado.
              </p>
            </>
          )}
        </div>
      )}

      {/* Delete */}
      {nodeType !== "trigger" && (
        <Button
          variant="destructive"
          size="sm"
          className="w-full mt-4"
          onClick={() => onDelete(node.id)}
        >
          <Trash2 className="w-4 h-4 mr-2" />
          Remover Card
        </Button>
      )}
    </div>
  );
}

/** Card salvo antes do seletor pode ter um nome que o executor recusa. */
function CampoInvalido({ campo }: { campo?: string }) {
  if (!campo || chaveValida(campo)) return null;
  return <p className="text-[0.8125rem] text-destructive mt-1">Use letras, números e _, começando por letra.</p>;
}
