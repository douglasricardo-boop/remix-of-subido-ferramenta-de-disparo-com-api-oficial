import { useEffect, useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Skeleton } from "@/components/ui/skeleton";
import { Plus, FileText, Pencil, Trash2, RefreshCw } from "lucide-react";
import { PageTitle } from "@/components/layout/PageTitle";
import { Kpi, KpiRow } from "@/components/patterns/Metricas";
import { EmptyState } from "@/components/patterns/Estados";
import { cn } from "@/lib/utils";
import { useNavigate, useLocation } from "react-router-dom";
import { supabase } from "@/integrations/supabase/client";
import type { Tables } from "@/integrations/supabase/types";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { toast } from "sonner";
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import WhatsAppPhonePreview from "@/components/messages/WhatsAppPhonePreview";
import { avisarErro } from "@/lib/erros";

type MetaTemplate = Tables<"meta_templates">;

const STATUS_MAP: Record<string, { label: string; variant: "default" | "secondary" | "destructive" | "outline" }> = {
  draft: { label: "Rascunho", variant: "secondary" },
  PENDING: { label: "Pendente", variant: "outline" },
  APPROVED: { label: "Aprovado", variant: "default" },
  REJECTED: { label: "Rejeitado", variant: "destructive" },
};

const CATEGORY_MAP: Record<string, string> = {
  MARKETING: "Marketing",
  UTILITY: "Utilidade",
  AUTHENTICATION: "Autenticação",
};

/** O template no celular, com o mesmo preview das campanhas. */
function PreviewDoTemplate({ template }: { template: MetaTemplate }) {
  const comps = (Array.isArray(template.components) ? template.components : []) as {
    type?: string; format?: string; text?: string; mediaUrl?: string; buttons?: { type: string; text: string }[];
  }[];
  const parte = (tipo: string) => comps.find((c) => c.type === tipo);
  const header = parte("HEADER");
  // O wizard guarda as amostras como { body_1, header_1 }; templates importados da Meta não têm.
  const amostras = (template.samples ?? {}) as Record<string, string>;
  const valores = Object.fromEntries(
    Object.entries(amostras).filter(([k]) => k.startsWith("body_")).map(([k, v]) => [k.slice(5), v]),
  );
  return (
    <WhatsAppPhonePreview
      content={parte("BODY")?.text ?? ""}
      messageType="template"
      variableValues={valores}
      templateHeaderText={header?.format === "TEXT"
        ? header.text?.replace(/\{\{(\d+)\}\}/g, (v: string, n: string) => amostras[`header_${n}`] || v)
        : undefined}
      templateHeaderMediaType={header?.format !== "TEXT" ? header?.format : undefined}
      templateHeaderMediaUrl={header?.mediaUrl}
      templateFooterText={parte("FOOTER")?.text}
      templateButtons={parte("BUTTONS")?.buttons ?? []}
    />
  );
}

export default function Messages() {
  const navigate = useNavigate();
  const location = useLocation();
  const [templates, setTemplates] = useState<MetaTemplate[]>([]);
  const [loading, setLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [aberto, setAberto] = useState<MetaTemplate | null>(null);

  const fetchTemplates = async () => {
    setLoading(true);
    const { data } = await supabase
      .from("meta_templates")
      .select("*")
      .order("created_at", { ascending: false });
    setTemplates(data ?? []);
    setLoading(false);
  };

  useEffect(() => {
    fetchTemplates();
  }, [location.key]);

  // Polling: sync pending template statuses with Meta every 30s
  useEffect(() => {
    const sync = () => {
      supabase.functions.invoke("sync-template-status").catch(console.error);
    };
    sync(); // run once immediately
    const interval = setInterval(sync, 30000);
    return () => clearInterval(interval);
  }, []);

  useEffect(() => {
    const channel = supabase
      .channel("meta-templates-realtime")
      .on(
        "postgres_changes",
        { event: "*", schema: "public", table: "meta_templates" },
        (payload) => {
          if (payload.eventType === "INSERT") {
            setTemplates((prev) => [payload.new as MetaTemplate, ...prev]);
          } else if (payload.eventType === "UPDATE") {
            const newT = payload.new as MetaTemplate;
            setTemplates((prev) => {
              const old = prev.find((t) => t.id === newT.id);
              if (old && old.status !== newT.status) {
                if (newT.status === "APPROVED") toast.success(`Template "${newT.name}" aprovado`);
                else if (newT.status === "REJECTED") toast.error(`Template "${newT.name}" rejeitado.`);
              }
              return prev.map((t) => (t.id === newT.id ? newT : t));
            });
          } else if (payload.eventType === "DELETE") {
            setTemplates((prev) => prev.filter((t) => t.id !== (payload.old as MetaTemplate).id));
          }
        }
      )
      .subscribe();

    return () => { supabase.removeChannel(channel); };
  }, []);

  const handleSync = async () => {
    setIsSyncing(true);
    // importar: traz também os templates criados direto no Gerenciador do WhatsApp
    const { data, error } = await supabase.functions.invoke("sync-template-status", { body: { importar: true } });
    await fetchTemplates();
    setIsSyncing(false);
    if (error) {
      const corpo = await (error as { context?: Response }).context?.json().catch(() => null);
      avisarErro("Não foi possível sincronizar com a Meta.", corpo?.error ?? error);
      return;
    }
    if (data?.falhas?.length) toast.error("Alguns templates não vieram da Meta", { description: data.falhas.join("\n") });
    else toast.success(data?.importados ? `${data.importados} template(s) importado(s) da Meta` : "Templates sincronizados");
  };

  const handleDelete = async (id: string) => {
    const { error } = await supabase.from("meta_templates").delete().eq("id", id);
    if (error) { avisarErro("Não foi possível excluir o template.", error); return; }
    toast.success("Template deletado");
  };

  const total = templates.length;
  const approved = templates.filter((t) => t.status === "APPROVED").length;
  const pending = templates.filter((t) => t.status === "PENDING" || t.status === "draft").length;
  const rejected = templates.filter((t) => t.status === "REJECTED").length;

  return (
    <div className="space-y-6">
      <PageTitle
        eyebrow="Automação"
        title="Templates"
        description="Mensagens aprovadas pela Meta: só com elas a API Oficial inicia uma conversa."
        className="mb-2"
        actions={
          <>
            <Button variant="outline" onClick={handleSync} disabled={isSyncing} className="gap-1.5">
              <RefreshCw className={cn("h-4 w-4", isSyncing && "animate-spin")} />
              Sincronizar com a Meta
            </Button>
            {/* Sem template, a ação dominante é a do estado vazio; o botão do topo recua. */}
            <Button variant={!loading && total === 0 ? "outline" : "default"} onClick={() => navigate("/templates/create")} className="gap-2">
              <Plus className="h-4 w-4" />
              Novo template
            </Button>
          </>
        }
      />

      {/* Sem template não há o que contar: nada de KPI zerado. Aprovado é o que dispara. */}
      {!loading && total > 0 && (
        <KpiRow>
          <Kpi destaque label="Aprovados" value={String(approved)} detalhe="prontos para disparar" />
          <Kpi label="Pendentes" value={String(pending)} detalhe="em análise ou rascunho" />
          <Kpi label="Rejeitados" value={String(rejected)} />
          <Kpi label="Total" value={String(total)} />
        </KpiRow>
      )}

      {!loading && templates.length === 0 ? (
        <EmptyState
          icon={FileText}
          titulo="Nenhum template ainda"
          descricao="A Meta só deixa iniciar conversa com template aprovado. Crie o primeiro aqui ou traga os que já existem no Gerenciador do WhatsApp."
          acao={
            <Button onClick={() => navigate("/templates/create")} className="gap-2">
              <Plus className="h-4 w-4" />
              Criar primeiro template
            </Button>
          }
        />
      ) : (
      <Card>
        <CardHeader className="pb-2">
          <CardTitle>Seus templates</CardTitle>
        </CardHeader>
        <CardContent>
          {loading ? (
            <div className="space-y-3">
              {[1, 2, 3].map((i) => (
                <Skeleton key={i} className="h-12 w-full" />
              ))}
            </div>
          ) : (
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Nome</TableHead>
                  <TableHead>Categoria</TableHead>
                  <TableHead>Status</TableHead>
                  <TableHead>Idioma</TableHead>
                  <TableHead>Score</TableHead>
                  <TableHead>Criado em</TableHead>
                  <TableHead></TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {templates.map((t) => {
                  const status = STATUS_MAP[t.status] ?? { label: t.status, variant: "outline" as const };
                  return (
                    <TableRow key={t.id} className="cursor-pointer" onClick={() => setAberto(t)}>
                      <TableCell className="font-medium">
                        {/* botão para abrir também pelo teclado; o clique sobe para a linha */}
                        <button type="button" className="text-left hover:underline">{t.name}</button>
                      </TableCell>
                      <TableCell>{CATEGORY_MAP[t.category] ?? t.category}</TableCell>
                      <TableCell>
                        <Badge variant={status.variant}>{status.label}</Badge>
                      </TableCell>
                      <TableCell>{t.language}</TableCell>
                      <TableCell>{t.validation_score != null ? `${t.validation_score}%` : "—"}</TableCell>
                      <TableCell>{format(new Date(t.created_at), "dd/MM/yyyy", { locale: ptBR })}</TableCell>
                      <TableCell className="flex gap-1" onClick={(e) => e.stopPropagation()}>
                        {t.status === 'draft' ? (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="gap-1.5 h-7 text-[0.8125rem]"
                            onClick={() => navigate(`/templates/${t.id}/edit`)}
                          >
                            <Pencil className="h-3 w-3" />
                            Continuar edição
                          </Button>
                        ) : (
                          <Button
                            variant="ghost"
                            size="sm"
                            className="gap-1.5 h-7 text-[0.8125rem]"
                            onClick={() => navigate(`/templates/${t.id}/edit`)}
                          >
                            <Pencil className="h-3 w-3" />
                            Editar
                          </Button>
                        )}
                        <Button
                          variant="ghost"
                          size="sm"
                          className="gap-1.5 h-7 text-[0.8125rem] text-destructive"
                          aria-label={`Excluir o template ${t.name}`}
                          onClick={() => handleDelete(t.id)}
                        >
                          <Trash2 className="h-3 w-3" />
                        </Button>
                      </TableCell>
                    </TableRow>
                  );
                })}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
      )}

      <Dialog open={!!aberto} onOpenChange={(abrir) => !abrir && setAberto(null)}>
        <DialogContent className="max-w-sm">
          <DialogHeader>
            <DialogTitle className="font-mono text-base">{aberto?.name}</DialogTitle>
            <DialogDescription>Como a mensagem aparece no WhatsApp.</DialogDescription>
          </DialogHeader>
          {aberto && <PreviewDoTemplate template={aberto} />}
        </DialogContent>
      </Dialog>
    </div>
  );
}
