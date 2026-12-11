import { useState } from "react";
import { Pause, Play, Activity, Loader2, Plus, Pencil, Trash2, Save } from "lucide-react";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Progress } from "@/components/ui/progress";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter } from "@/components/ui/dialog";
import { PageTitle } from "@/components/layout/PageTitle";
import { Kpi, KpiRow } from "@/components/patterns/Metricas";
import { useBroadcasts, BroadcastCampaign } from "@/hooks/useBroadcasts";
import { useDispatchProfiles, DispatchProfile, CreateProfileInput } from "@/hooks/useDispatchProfiles";

const emptyForm: CreateProfileInput = {
  name: "", description: "", delay_min_s: 30, delay_max_s: 50, batch_size: 20, pause_between_batches_min: 10, pause_between_batches_max: 15,
};

export default function Dispatch() {
  const { campaigns, isLoading: loadingCampaigns, pauseCampaign, resumeCampaign } = useBroadcasts();
  const { profiles, isLoading: loadingProfiles, createProfile, updateProfile, deleteProfile } = useDispatchProfiles();

  const [dialogOpen, setDialogOpen] = useState(false);
  const [editingProfile, setEditingProfile] = useState<DispatchProfile | null>(null);
  const [form, setForm] = useState<CreateProfileInput>({ ...emptyForm });
  const [deleteConfirm, setDeleteConfirm] = useState<string | null>(null);

  const activeCampaigns = campaigns.filter(c => ['processing', 'sending', 'paused'].includes(c.status));
  const todaySent = campaigns.reduce((sum, c) => sum + c.sent_count, 0);
  const todayTotal = campaigns.reduce((sum, c) => sum + c.total_recipients, 0);
  const deliveryRate = todayTotal > 0 ? ((todaySent / todayTotal) * 100).toFixed(1) : "0.0";
  const processingCount = campaigns.filter(c => ['processing', 'sending'].includes(c.status)).length;

  const openCreate = () => { setEditingProfile(null); setForm({ ...emptyForm }); setDialogOpen(true); };
  const openEdit = (p: DispatchProfile) => {
    setEditingProfile(p);
    setForm({ name: p.name, description: p.description, delay_min_s: p.delay_min_s, delay_max_s: p.delay_max_s, batch_size: p.batch_size, pause_between_batches_min: p.pause_between_batches_min, pause_between_batches_max: p.pause_between_batches_max });
    setDialogOpen(true);
  };

  const handleSave = async () => {
    if (!form.name.trim()) return;
    if (editingProfile) {
      await updateProfile.mutateAsync({ id: editingProfile.id, ...form });
    } else {
      await createProfile.mutateAsync(form);
    }
    setDialogOpen(false);
  };

  const handleDelete = async (id: string) => {
    await deleteProfile.mutateAsync(id);
    setDeleteConfirm(null);
  };

  const msgsPerDay = (p: CreateProfileInput) => {
    const avgDelay = (p.delay_min_s + p.delay_max_s) / 2;
    const batchTime = avgDelay * p.batch_size;
    const avgPause = ((p.pause_between_batches_min + p.pause_between_batches_max) / 2) * 60;
    const cycleTime = batchTime + avgPause;
    const hoursPerDay = 10;
    const cycles = (hoursPerDay * 3600) / cycleTime;
    return Math.round(cycles * p.batch_size);
  };

  return (
    <div className="space-y-6">
      <PageTitle
        eyebrow="Automação"
        title="Motor de disparo"
        description="O ritmo dos envios: perfis de velocidade e o que está saindo agora."
        className="mb-2"
      />

      {/* Sem destinatário ainda, não há o que medir: nada de KPI zerado. */}
      {todayTotal > 0 && (
        <KpiRow>
          <Kpi destaque label="Enviadas" value={todaySent.toLocaleString("pt-BR")} detalhe={`de ${todayTotal.toLocaleString("pt-BR")} destinatários`} />
          <Kpi label="Progresso dos envios" value={`${deliveryRate.replace(".", ",")}%`} detalhe="dos destinatários já receberam o envio" />
          <Kpi label="Em processamento" value={String(processingCount)} detalhe={`${activeCampaigns.length} ${activeCampaigns.length === 1 ? "campanha ativa ou pausada" : "campanhas ativas ou pausadas"}`} />
          <Kpi label="Perfis de velocidade" value={String(profiles.length)} detalhe="disponíveis ao criar campanha" />
        </KpiRow>
      )}

      {/* Profiles */}
      <Card>
        <CardHeader>
          <div className="flex items-center justify-between">
            <div>
              <CardTitle className="text-base">Perfis de velocidade</CardTitle>
              <CardDescription>Quanto mais devagar, menor o risco de bloqueio do número. Ficam disponíveis ao criar campanha.</CardDescription>
            </div>
            <Button className="gap-2" onClick={openCreate}><Plus className="w-4 h-4" />Novo perfil</Button>
          </div>
        </CardHeader>
        <CardContent>
          {loadingProfiles ? (
            <div className="flex justify-center p-6"><Loader2 className="w-5 h-5 animate-spin text-muted-foreground" /></div>
          ) : profiles.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-4">Nenhum perfil ainda. Crie um para escolher o ritmo de cada campanha.</p>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              {profiles.map(p => (
                <div key={p.id} className="ds-card group relative rounded-[var(--via-radius-lg)] p-5">
                  <div className="flex items-center justify-between mb-2">
                    <span className="font-medium text-[var(--via-text-primary)]">{p.name}</span>
                    <div className="flex items-center gap-1">
                      <Badge variant="secondary">~{msgsPerDay(p)}/dia</Badge>
                      {p.is_default && <Badge variant="outline">padrão</Badge>}
                    </div>
                  </div>
                  {p.description && <p className="text-[0.8125rem] text-muted-foreground mb-3">{p.description}</p>}
                  <div className="space-y-1.5 text-[0.8125rem] text-muted-foreground">
                    <div className="flex justify-between"><span>Intervalo</span><span className="text-foreground">{p.delay_min_s}-{p.delay_max_s}s</span></div>
                    <div className="flex justify-between"><span>Bloco</span><span className="text-foreground">{p.batch_size} msgs</span></div>
                    <div className="flex justify-between"><span>Pausa</span><span className="text-foreground">{p.pause_between_batches_min}-{p.pause_between_batches_max} min</span></div>
                  </div>
                  {!p.is_default && (
                    <div className="absolute top-2 right-2 flex gap-1 opacity-0 group-hover:opacity-100 transition-opacity">
                      <Button variant="ghost" size="icon" aria-label="Editar perfil" className="h-7 w-7" onClick={() => openEdit(p)}><Pencil className="w-3.5 h-3.5" /></Button>
                      <Button variant="ghost" size="icon" aria-label="Excluir perfil" className="h-7 w-7 text-destructive" onClick={() => setDeleteConfirm(p.id)}><Trash2 className="w-3.5 h-3.5" /></Button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>

      {/* Active dispatches */}
      <Card>
        <CardHeader>
          <CardTitle className="text-base">Disparos ativos</CardTitle>
          <CardDescription>{activeCampaigns.length} {activeCampaigns.length === 1 ? "campanha em andamento ou pausada" : "campanhas em andamento ou pausadas"}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {loadingCampaigns ? (
            <div className="flex justify-center p-8"><Loader2 className="w-6 h-6 animate-spin text-muted-foreground" /></div>
          ) : activeCampaigns.length === 0 ? (
            <p className="text-sm text-muted-foreground text-center py-6">Nada saindo agora. Campanhas em andamento ou pausadas aparecem aqui.</p>
          ) : (
            activeCampaigns.map((c) => {
              const progress = c.total_recipients > 0 ? (c.sent_count / c.total_recipients) * 100 : 0;
              const isRunning = ['processing', 'sending'].includes(c.status);
              return (
                <div key={c.id} className="ds-card rounded-[var(--via-radius-lg)] p-5">
                  <div className="flex items-center justify-between mb-3">
                    <div className="flex items-center gap-3">
                      {isRunning ? <Activity className="w-4 h-4 text-primary animate-pulse" /> : <Pause className="w-4 h-4 text-muted-foreground" />}
                      <span className="font-medium text-foreground">{c.name}</span>
                    </div>
                    <div className="flex items-center gap-2">
                      <span className="text-[0.8125rem] text-muted-foreground">
                        {c.delay_min_ms / 1000}-{c.delay_max_ms / 1000}s · Lote: {c.batch_size}
                      </span>
                      <Button variant="ghost" size="icon" aria-label={isRunning ? "Pausar campanha" : "Retomar campanha"} className="h-8 w-8" disabled={pauseCampaign.isPending || resumeCampaign.isPending}
                        onClick={() => isRunning ? pauseCampaign.mutate(c.id) : resumeCampaign.mutate(c.id)}>
                        {isRunning ? <Pause className="w-4 h-4" /> : <Play className="w-4 h-4" />}
                      </Button>
                    </div>
                  </div>
                  <Progress value={progress} className="h-2 mb-2" />
                  <div className="flex justify-between text-[0.8125rem] text-muted-foreground">
                    <span>{c.sent_count} de {c.total_recipients} enviadas{c.failed_count > 0 && ` · ${c.failed_count} falhas`}</span>
                    <span>{progress.toFixed(1)}% concluído</span>
                  </div>
                </div>
              );
            })
          )}
        </CardContent>
      </Card>

      {/* Create/Edit Profile Dialog */}
      <Dialog open={dialogOpen} onOpenChange={setDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{editingProfile ? 'Editar perfil' : 'Novo perfil de velocidade'}</DialogTitle>
          </DialogHeader>
          <div className="space-y-4">
            <div className="space-y-2">
              <label className="text-sm font-medium text-foreground">Nome</label>
              <Input value={form.name} onChange={e => setForm({ ...form, name: e.target.value })} placeholder="Ex: Super Conservador" />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium text-foreground">Descrição</label>
              <Input value={form.description} onChange={e => setForm({ ...form, description: e.target.value })} placeholder="Ex: Para números recém-criados" />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium text-foreground">Intervalo entre mensagens: {form.delay_min_s}-{form.delay_max_s}s</label>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <span className="text-[0.8125rem] text-muted-foreground">Mín: {form.delay_min_s}s</span>
                  <Slider value={[form.delay_min_s]} onValueChange={([v]) => setForm({ ...form, delay_min_s: v, delay_max_s: Math.max(v, form.delay_max_s) })} min={3} max={120} step={1} />
                </div>
                <div>
                  <span className="text-[0.8125rem] text-muted-foreground">Máx: {form.delay_max_s}s</span>
                  <Slider value={[form.delay_max_s]} onValueChange={([v]) => setForm({ ...form, delay_max_s: v, delay_min_s: Math.min(v, form.delay_min_s) })} min={3} max={180} step={1} />
                </div>
              </div>
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium text-foreground">Tamanho do bloco: {form.batch_size} msgs</label>
              <Slider value={[form.batch_size]} onValueChange={([v]) => setForm({ ...form, batch_size: v })} min={1} max={50} step={1} />
            </div>
            <div className="space-y-2">
              <label className="text-sm font-medium text-foreground">Pausa entre blocos: {form.pause_between_batches_min}-{form.pause_between_batches_max} min</label>
              <div className="grid grid-cols-2 gap-4">
                <div>
                  <span className="text-[0.8125rem] text-muted-foreground">Mín: {form.pause_between_batches_min} min</span>
                  <Slider value={[form.pause_between_batches_min]} onValueChange={([v]) => setForm({ ...form, pause_between_batches_min: v, pause_between_batches_max: Math.max(v, form.pause_between_batches_max) })} min={1} max={60} step={1} />
                </div>
                <div>
                  <span className="text-[0.8125rem] text-muted-foreground">Máx: {form.pause_between_batches_max} min</span>
                  <Slider value={[form.pause_between_batches_max]} onValueChange={([v]) => setForm({ ...form, pause_between_batches_max: v, pause_between_batches_min: Math.min(v, form.pause_between_batches_min) })} min={1} max={90} step={1} />
                </div>
              </div>
            </div>
            <div className="p-3 rounded-lg bg-secondary/50 border border-border">
              <span className="text-sm text-muted-foreground">Estimativa: </span>
              <span className="text-sm font-semibold text-foreground">~{msgsPerDay(form)} msgs/dia</span>
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDialogOpen(false)}>Cancelar</Button>
            <Button onClick={handleSave} disabled={!form.name.trim() || createProfile.isPending || updateProfile.isPending} className="gap-2">
              <Save className="w-4 h-4" />{editingProfile ? 'Salvar perfil' : 'Criar perfil'}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete confirm */}
      <Dialog open={!!deleteConfirm} onOpenChange={(open) => !open && setDeleteConfirm(null)}>
        <DialogContent className="sm:max-w-sm">
          <DialogHeader><DialogTitle>Excluir perfil?</DialogTitle></DialogHeader>
          <p className="text-sm text-muted-foreground">Campanhas novas deixam de poder usar este perfil. Não dá para desfazer.</p>
          <DialogFooter>
            <Button variant="outline" onClick={() => setDeleteConfirm(null)}>Cancelar</Button>
            <Button variant="destructive" onClick={() => deleteConfirm && handleDelete(deleteConfirm)} disabled={deleteProfile.isPending}>Excluir perfil</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
