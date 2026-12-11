import { useState, useMemo, useEffect } from "react";
import { Plus, Search, MoreVertical, Loader2, Megaphone, Eye, BarChart3, Copy, Trash2, Pencil } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { PageTitle } from "@/components/layout/PageTitle";
import { EmptyState } from "@/components/patterns/Estados";
import { Input } from "@/components/ui/input";
import { useBroadcasts, BroadcastCampaign } from "@/hooks/useBroadcasts";
import { useEnviosComResposta, respostasPorCampanha } from "@/hooks/useEnviosComResposta";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  Pagination, PaginationContent, PaginationItem, PaginationLink,
  PaginationNext, PaginationPrevious, PaginationEllipsis,
} from "@/components/ui/pagination";
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import CampaignWizard from "@/components/broadcasts/CampaignWizard";
import CampaignDetails from "@/components/broadcasts/CampaignDetails";

const tabFilters: Record<string, string[]> = {
  todos: [],
  executando: ["processing", "sending"],
  pausadas: ["paused"],
  cancelado: ["failed"],
  finalizadas: ["completed"],
  espera: ["waiting"],
  agendado: ["scheduled"],
  rascunho: ["draft"],
};

const ITEMS_PER_PAGE = 10;

export default function Campaigns() {
  const [search, setSearch] = useState("");
  const [activeTab, setActiveTab] = useState("todos");
  const [currentPage, setCurrentPage] = useState(1);
  const { campaigns: realCampaigns, isLoading, duplicateCampaign, deleteCampaign } = useBroadcasts();
  const [wizardOpen, setWizardOpen] = useState(false);
  const [editingDraft, setEditingDraft] = useState<BroadcastCampaign | null>(null);
  const [viewCampaign, setViewCampaign] = useState<BroadcastCampaign | null>(null);
  const [deleteId, setDeleteId] = useState<string | null>(null);

  const campaigns = realCampaigns;
  const { data: envios } = useEnviosComResposta();
  const respostas = useMemo(() => respostasPorCampanha(envios ?? []), [envios]);

  useEffect(() => {
    if (viewCampaign) {
      const updated = realCampaigns.find(c => c.id === viewCampaign.id);
      if (updated && updated.status !== viewCampaign.status) {
        setViewCampaign(updated);
      }
    }
  }, [realCampaigns]);

  const filtered = useMemo(() => {
    let result = campaigns;
    const statusFilter = tabFilters[activeTab];
    if (statusFilter && statusFilter.length > 0) {
      result = result.filter(c => statusFilter.includes(c.status));
    }
    if (search) {
      result = result.filter(c => c.name.toLowerCase().includes(search.toLowerCase()));
    }
    return result;
  }, [campaigns, activeTab, search]);

  const totalPages = Math.max(1, Math.ceil(filtered.length / ITEMS_PER_PAGE));
  const paginated = filtered.slice((currentPage - 1) * ITEMS_PER_PAGE, currentPage * ITEMS_PER_PAGE);

  const handleTabChange = (tab: string) => {
    setActiveTab(tab);
    setCurrentPage(1);
  };

  const handleSearchChange = (val: string) => {
    setSearch(val);
    setCurrentPage(1);
  };

  const activeCount = campaigns.filter(c => ['processing', 'sending'].includes(c.status)).length;

  const tabCounts = useMemo(() => {
    const counts: Record<string, number> = {};
    for (const [key, statuses] of Object.entries(tabFilters)) {
      counts[key] = statuses.length === 0 ? campaigns.length : campaigns.filter(c => statuses.includes(c.status)).length;
    }
    return counts;
  }, [campaigns]);

  if (wizardOpen || editingDraft) {
    return (
      <div className="fixed inset-0 z-50 bg-background">
        <CampaignWizard
          onClose={() => { setWizardOpen(false); setEditingDraft(null); }}
          onCampaignCreated={() => { setWizardOpen(false); setEditingDraft(null); }}
          editingCampaign={editingDraft}
        />
      </div>
    );
  }

  if (viewCampaign) {
    return (
      <div className="space-y-4 animate-fade-in-up">
        <CampaignDetails campaign={viewCampaign} onBack={() => setViewCampaign(null)} />
      </div>
    );
  }

  const renderPageNumbers = () => {
    const pages: React.ReactNode[] = [];
    const maxVisible = 5;
    let start = Math.max(1, currentPage - Math.floor(maxVisible / 2));
    const end = Math.min(totalPages, start + maxVisible - 1);
    if (end - start < maxVisible - 1) start = Math.max(1, end - maxVisible + 1);

    if (start > 1) {
      pages.push(
        <PaginationItem key={1}><PaginationLink onClick={() => setCurrentPage(1)} isActive={currentPage === 1}>1</PaginationLink></PaginationItem>
      );
      if (start > 2) pages.push(<PaginationItem key="start-ellipsis"><PaginationEllipsis /></PaginationItem>);
    }

    for (let i = start; i <= end; i++) {
      pages.push(
        <PaginationItem key={i}><PaginationLink onClick={() => setCurrentPage(i)} isActive={currentPage === i}>{i}</PaginationLink></PaginationItem>
      );
    }

    if (end < totalPages) {
      if (end < totalPages - 1) pages.push(<PaginationItem key="end-ellipsis"><PaginationEllipsis /></PaginationItem>);
      pages.push(
        <PaginationItem key={totalPages}><PaginationLink onClick={() => setCurrentPage(totalPages)} isActive={currentPage === totalPages}>{totalPages}</PaginationLink></PaginationItem>
      );
    }

    return pages;
  };

  return (
    <div className="space-y-6">
      <PageTitle
        eyebrow="Automação"
        title="Campanhas"
        description={`Templates aprovados para as suas listas, no ritmo do Motor de disparo.${campaigns.length > 0 ? ` ${campaigns.length} campanhas · ${activeCount} ativas.` : ""}`}
        className="mb-2"
        actions={
          // Lista vazia: a ação dominante é a do estado vazio; o botão do topo recua.
          <Button variant={campaigns.length === 0 ? "outline" : "default"} className="gap-2" onClick={() => setWizardOpen(true)}>
            <Plus className="w-4 h-4" /> Nova campanha
          </Button>
        }
      />

      {/* Sem nenhuma campanha, filtro e busca não têm o que filtrar: fica só o estado vazio. */}
      {campaigns.length > 0 && <>
      <Tabs value={activeTab} onValueChange={handleTabChange}>
        <TabsList className="h-auto flex-wrap">
          {[
            { value: "todos", label: "Todos" },
            { value: "executando", label: "Executando" },
            { value: "pausadas", label: "Pausadas" },
            { value: "cancelado", label: "Cancelado" },
            { value: "finalizadas", label: "Finalizadas" },
            { value: "espera", label: "Em espera" },
            { value: "agendado", label: "Agendado" },
            { value: "rascunho", label: "Rascunho" },
          ].map(tab => (
            <TabsTrigger key={tab.value} value={tab.value}>
              {tab.label} ({tabCounts[tab.value] ?? 0})
            </TabsTrigger>
          ))}
        </TabsList>
      </Tabs>

      <div className="flex gap-3">
        <div className="relative flex-1">
          <Search className="absolute left-3 top-1/2 -translate-y-1/2 w-4 h-4 text-muted-foreground" />
          <Input placeholder="Buscar campanhas pelo nome" value={search} onChange={(e) => handleSearchChange(e.target.value)} className="pl-10" />
        </div>
      </div>
      </>}

      {isLoading ? (
        <div className="flex justify-center p-8"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
      ) : filtered.length === 0 ? (
        search || activeTab !== "todos" ? (
          <EmptyState icon={Search} titulo="Nenhuma campanha encontrada" descricao="Tente outro nome ou outra aba." />
        ) : (
          <EmptyState
            icon={Megaphone}
            titulo="Nenhuma campanha ainda"
            descricao="Uma campanha manda um template aprovado para uma lista de contatos e mostra quem recebeu, leu e respondeu."
            acao={<Button onClick={() => setWizardOpen(true)}><Plus className="w-4 h-4" />Criar primeira campanha</Button>}
          />
        )
      ) : (
        <>
          <div className="ds-card overflow-x-auto rounded-[var(--via-radius-lg)]">
            <table className="w-full">
              <thead>
                <tr className="border-b bg-[var(--via-navy-04)]">
                  <th className="text-left text-[0.8125rem] font-medium text-muted-foreground px-4 py-3">Nome</th>
                  <th className="text-right text-[0.8125rem] font-medium text-muted-foreground px-4 py-3">Responderam</th>
                  <th className="text-right text-[0.8125rem] font-medium text-muted-foreground px-4 py-3">Enviados</th>
                  <th className="text-center text-[0.8125rem] font-medium text-muted-foreground px-4 py-3">Status</th>
                  <th className="text-left text-[0.8125rem] font-medium text-muted-foreground px-4 py-3">Criada em</th>
                  <th className="text-left text-[0.8125rem] font-medium text-muted-foreground px-4 py-3">Início</th>
                  <th className="w-20"></th>
                </tr>
              </thead>
              <tbody>
                {paginated.map((c) => {
                  const statusLabels: Record<string, string> = {
                    processing: "executando", sending: "executando", paused: "pausada",
                    completed: "finalizada", draft: "rascunho", failed: "cancelada",
                    waiting: "em espera", scheduled: "agendada",
                  };
                  // Selo sem semáforo: navy cheio = em andamento, navy suave = andou, cinza = parado, coral = falhou.
                  const statusVariant: Record<string, "default" | "secondary" | "destructive"> = {
                    completed: "default", scheduled: "default", failed: "destructive",
                  };
                  const emAndamento = c.status === "processing" || c.status === "sending";
                  const responderam = respostas.get(c.id) ?? 0;
                  return (
                    <tr
                      key={c.id}
                      className="border-b border-border/50 last:border-b-0 hover:bg-muted/20 transition-colors cursor-pointer"
                      onClick={() => c.status === 'draft' ? setEditingDraft(c) : setViewCampaign(c)}
                    >
                      <td className="px-4 py-3.5">
                        <span className="text-sm font-medium text-foreground">{c.name}</span>
                      </td>
                      {/* O resultado na lista: quem respondeu primeiro, sem precisar abrir o detalhe. */}
                      <td className="px-4 py-3.5 text-right tabular-nums">
                        {c.sent_count > 0 ? (
                          <span className="text-sm text-foreground">
                            {responderam.toLocaleString('pt-BR')}
                            <span className="text-muted-foreground"> · {(Math.round((responderam / c.sent_count) * 1000) / 10).toLocaleString('pt-BR')}%</span>
                          </span>
                        ) : <span className="text-sm text-muted-foreground">—</span>}
                      </td>
                      <td className="px-4 py-3.5 text-right tabular-nums">
                        <span className="text-sm text-foreground">{c.sent_count.toLocaleString('pt-BR')}</span>
                        <span className="text-sm text-muted-foreground"> de {c.total_recipients.toLocaleString('pt-BR')}</span>
                      </td>
                      <td className="px-4 py-3.5 text-center">
                        <Badge
                          variant={statusVariant[c.status] ?? "secondary"}
                          className={emAndamento ? "bg-[var(--via-navy)] text-white hover:bg-[var(--via-navy)]" : undefined}
                        >
                          {statusLabels[c.status] || c.status}
                        </Badge>
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="text-sm text-muted-foreground">
                          {new Date(c.created_at).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })}{' '}
                          {new Date(c.created_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}
                        </span>
                      </td>
                      <td className="px-4 py-3.5">
                        <span className="text-sm text-muted-foreground">
                          {c.started_at
                            ? `${new Date(c.started_at).toLocaleDateString('pt-BR', { day: '2-digit', month: '2-digit', year: 'numeric' })} ${new Date(c.started_at).toLocaleTimeString('pt-BR', { hour: '2-digit', minute: '2-digit' })}`
                            : '—'}
                        </span>
                      </td>
                      <td className="px-4 py-3.5" onClick={e => e.stopPropagation()}>
                        <div className="flex items-center gap-1 justify-end">
                          <Button variant="ghost" size="icon" aria-label="Ver resultados da campanha" className="h-8 w-8 text-muted-foreground hover:text-foreground" onClick={() => setViewCampaign(c)}>
                            <BarChart3 className="w-4 h-4" />
                          </Button>
                          <DropdownMenu>
                            <DropdownMenuTrigger asChild>
                              <Button variant="ghost" size="icon" aria-label="Mais ações da campanha" className="h-8 w-8 text-muted-foreground hover:text-foreground">
                                <MoreVertical className="w-4 h-4" />
                              </Button>
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onClick={() => setViewCampaign(c)}>
                                <Eye className="w-4 h-4 mr-2" />Visualizar
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => setViewCampaign(c)}>
                                <BarChart3 className="w-4 h-4 mr-2" />Estatísticas
                              </DropdownMenuItem>
                              <DropdownMenuItem onClick={() => duplicateCampaign.mutate(c)}>
                                <Copy className="w-4 h-4 mr-2" />Duplicar
                              </DropdownMenuItem>
                              {c.status === 'draft' && (
                                <DropdownMenuItem onClick={() => setEditingDraft(c)}>
                                  <Pencil className="w-4 h-4 mr-2" />Continuar edição
                                </DropdownMenuItem>
                              )}
                              <DropdownMenuSeparator />
                              <DropdownMenuItem className="text-destructive focus:text-destructive" onClick={() => setDeleteId(c.id)}>
                                <Trash2 className="w-4 h-4 mr-2" />Remover
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>

          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-2">
              <p className="text-[0.8125rem] text-muted-foreground">
                Mostrando {(currentPage - 1) * ITEMS_PER_PAGE + 1}–{Math.min(currentPage * ITEMS_PER_PAGE, filtered.length)} de {filtered.length}
              </p>
              <Pagination>
                <PaginationContent>
                  <PaginationItem>
                    <PaginationPrevious onClick={() => setCurrentPage(p => Math.max(1, p - 1))} className={currentPage === 1 ? "pointer-events-none opacity-50" : "cursor-pointer"} />
                  </PaginationItem>
                  {renderPageNumbers()}
                  <PaginationItem>
                    <PaginationNext onClick={() => setCurrentPage(p => Math.min(totalPages, p + 1))} className={currentPage === totalPages ? "pointer-events-none opacity-50" : "cursor-pointer"} />
                  </PaginationItem>
                </PaginationContent>
              </Pagination>
            </div>
          )}
        </>
      )}

      <AlertDialog open={!!deleteId} onOpenChange={(open) => !open && setDeleteId(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover campanha?</AlertDialogTitle>
            <AlertDialogDescription>Apaga a campanha, os destinatários e os resultados dela. Não dá para desfazer.</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Voltar</AlertDialogCancel>
            <AlertDialogAction onClick={() => { if (deleteId) { deleteCampaign.mutate(deleteId); setDeleteId(null); } }} className="bg-destructive text-destructive-foreground hover:bg-destructive/90">
              Remover campanha
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
