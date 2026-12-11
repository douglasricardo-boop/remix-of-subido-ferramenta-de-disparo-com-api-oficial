import { useMemo } from "react";
import { useNavigate } from "react-router-dom";
import { Loader2, Megaphone } from "lucide-react";
import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { useProgressoConfiguracao } from "@/components/OnboardingDialog";
import { PageTitle } from "@/components/layout/PageTitle";
import { Kpi, KpiRow } from "@/components/patterns/Metricas";
import { FirstSteps, HomeHero } from "@/components/patterns/FirstSteps";
import { EmptyState, NextStep, SetupBanner } from "@/components/patterns/Estados";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs";
import {
  ComposedChart,
  Bar,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  Legend,
  ResponsiveContainer,
} from "recharts";
import { format, startOfWeek } from "date-fns";
import { useEnviosComResposta, respostasPorCampanha } from "@/hooks/useEnviosComResposta";
import { useFlows } from "@/hooks/useFlows";
import { oQueFazer } from "@/lib/oQueFazer";
import Custos from "@/components/dashboard/Custos";

function formatNumber(n: number): string {
  return n.toLocaleString("pt-BR");
}

// Gráficos no DS: série dominante em navy, a segunda um passo mais clara; eixo e grade recessivos.
const SERIE_1 = "var(--via-chart-ink)";
const SERIE_2 = "var(--via-chart-3)";
const eixo = { stroke: "var(--via-data-axis)", tick: { fill: "var(--via-data-ink)", fontSize: 13 } };
const dica = {
  backgroundColor: "var(--via-surface)",
  border: "1px solid var(--via-border-soft)",
  borderRadius: "var(--via-radius-md)",
  fontSize: "13px",
  color: "var(--via-text-primary)",
};

const renderLegend = () => {
  const items = [
    { label: "Envios", color: SERIE_1 },
    { label: "Entregues", color: SERIE_2 },
  ];
  return (
    <div className="flex items-center justify-center gap-6 pt-4">
      {items.map((item) => (
        <div key={item.label} className="flex items-center gap-2">
          <span className="w-3 h-3 rounded-sm" style={{ backgroundColor: item.color }} />
          <span className="text-[0.8125rem] text-[var(--via-text-muted)]">{item.label}</span>
        </div>
      ))}
    </div>
  );
};

export default function Dashboard() {
  const navigate = useNavigate();
  const { ehAdmin } = useAuth();
  const setup = useProgressoConfiguracao(ehAdmin);

  // Query: WhatsApp instances
  const { data: instances } = useQuery({
    queryKey: ["dashboard-instances"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("whatsapp_instances")
        .select("id, status, is_active")
        .eq("is_active", true); // canal removido vira is_active=false; não é "desconectado"
      if (error) throw error;
      return data ?? [];
    },
  });

  // Query: Contacts count
  const { data: contactCount } = useQuery({
    queryKey: ["dashboard-contacts-count"],
    queryFn: async () => {
      const { count, error } = await supabase
        .from("contacts")
        .select("*", { head: true, count: "exact" });
      if (error) throw error;
      return count ?? 0;
    },
  });

  const { data: envios, isPending: carregandoEnvios } = useEnviosComResposta();
  const { data: flows } = useFlows();

  // Por quinzena (chave numérica: ordenar "dd/MM" como texto embaralhava os meses)
  const displayChart = useMemo(() => {
    const groups = new Map<number, { envios: number; entregues: number; lidas: number; respondidos: number }>();
    (envios ?? []).forEach((r) => {
      const week = startOfWeek(new Date(r.sent_at), { weekStartsOn: 1 });
      const biweekTs = Math.floor(week.getTime() / (14 * 86400000));
      const g = groups.get(biweekTs) ?? { envios: 0, entregues: 0, lidas: 0, respondidos: 0 };
      g.envios++;
      if (r.status === "delivered" || r.status === "read") g.entregues++;
      if (r.status === "read") g.lidas++;
      if (r.respondeu) g.respondidos++;
      groups.set(biweekTs, g);
    });
    return [...groups.entries()]
      .sort(([a], [b]) => a - b)
      .map(([ts, vals]) => ({
        date: format(new Date(ts * 14 * 86400000), "dd/MM"),
        ...vals,
        taxa: Math.round((vals.respondidos / vals.envios) * 1000) / 10,
      }));
  }, [envios]);

  // Query: Broadcast campaigns for stats + top 5
  const { data: campaigns } = useQuery({
    queryKey: ["dashboard-campaigns"],
    queryFn: async () => {
      const { data, error } = await supabase
        .from("broadcast_campaigns")
        .select("id, name, status, sent_count, failed_count, total_recipients");
      if (error) throw error;
      return data ?? [];
    },
  });

  const allInstances = instances ?? [];
  const totalCreated = allInstances.length;
  const totalConnected = allInstances.filter((i) => i.status === "connected").length;
  const totalContacts = contactCount ?? 0;

  const totalEnvios = displayChart.reduce((s, p) => s + p.envios, 0);
  const totalEntregues = displayChart.reduce((s, p) => s + p.entregues, 0);
  const totalRespondidos = displayChart.reduce((s, p) => s + p.respondidos, 0);
  const pct = (parte: number, todo: number) => `${formatNumber(Math.round((parte / todo) * 1000) / 10)}%`;

  const allCampaigns = campaigns ?? [];
  const porStatus = [
    { label: "Executando", n: allCampaigns.filter((c) => c.status === "processing").length },
    { label: "Agendadas", n: allCampaigns.filter((c) => c.status === "scheduled").length },
    { label: "Pausadas", n: allCampaigns.filter((c) => c.status === "paused").length },
    { label: "Finalizadas", n: allCampaigns.filter((c) => c.status === "completed").length },
  ];
  const top5Campaigns = [...allCampaigns]
    .sort((a, b) => (b.sent_count ?? 0) - (a.sent_count ?? 0))
    .slice(0, 5);

  if (carregandoEnvios || (ehAdmin && setup.pendente)) {
    return (
      <div className="flex justify-center py-24">
        <Loader2 className="h-6 w-6 animate-spin text-[var(--via-text-soft)]" />
      </div>
    );
  }

  const proximo = setup.passos.find((p) => !p.pronto);
  const fazer = oQueFazer({
    canais: totalCreated,
    canaisConectados: totalConnected,
    respondidos: totalRespondidos,
    // Enquanto os fluxos carregam, não acusa "nenhum fluxo ativo".
    temFluxoAtivo: flows ? flows.some((f) => f.status === "active") : true,
    campanhas: allCampaigns,
    respostas: respostasPorCampanha(envios ?? []),
  });

  // Sem envio ainda, a home é o caminho até a primeira campanha (never ship a blank dashboard).
  if (totalEnvios === 0) {
    if (!ehAdmin) {
      return (
        <>
          <PageTitle eyebrow="Painel" title="Dashboard" description="Quanto você enviou, quanto chegou e quem respondeu." />
          <EmptyState
            icon={Megaphone}
            titulo="Nenhuma campanha enviada ainda"
            descricao="Envios, entregas e respostas aparecem aqui depois da primeira campanha."
            acao={<Button onClick={() => navigate("/campaigns")}>Criar campanha</Button>}
          />
        </>
      );
    }
    return (
      <div className="mx-auto max-w-3xl">
        <HomeHero
          titulo="Suas campanhas de WhatsApp, pela API Oficial."
          subtitulo="Conecte o número, importe os contatos e aprove um template. A primeira campanha sai daqui."
        />
        <FirstSteps
          passos={[
            // A conta criada já conta como passo: começar acima de zero aumenta a conclusão.
            { label: "Conta criada", detail: "", done: true },
            ...setup.passos.map((p) => ({
              label: p.titulo,
              detail: p.historia,
              done: p.pronto,
              acao: { label: p.rotulo, onClick: p.acao },
            })),
            {
              label: "Envie a primeira campanha",
              detail: "Escolha a lista e o template aprovado. Os números desta tela começam aí.",
              done: false,
              acao: { label: "Criar campanha", onClick: () => navigate("/campaigns") },
            },
          ]}
        />
      </div>
    );
  }

  return (
    <>
      <PageTitle eyebrow="Painel" title="Dashboard" description="Quanto você enviou, quanto chegou e quem respondeu." />

      <Tabs defaultValue="overview">
        <TabsList>
          <TabsTrigger value="overview">Visão geral</TabsTrigger>
          <TabsTrigger value="costs">Custos</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="mt-6 space-y-4">
          {/* Padrão F: o resultado (quem respondeu) é o primeiro número da tela. */}
          <KpiRow>
            <Kpi destaque label="Responderam" value={formatNumber(totalRespondidos)} detalhe={`${pct(totalRespondidos, totalEnvios)} dos envios`} />
            <Kpi label="Envios" value={formatNumber(totalEnvios)} />
            <Kpi label="Entregues" value={formatNumber(totalEntregues)} detalhe={`${pct(totalEntregues, totalEnvios)} dos envios`} />
            <Kpi label="Contatos" value={formatNumber(totalContacts)} />
          </KpiRow>

          {/* O que fazer: a ação mais urgente que os números pedem agora (uma só). */}
          {fazer && (
            <NextStep icon={fazer.icon} titulo={fazer.titulo} detalhe={fazer.detalhe} acao={fazer.acao} onAcao={() => navigate(fazer.rota)} />
          )}

          {ehAdmin && proximo && (
            <SetupBanner
              feitos={setup.prontos}
              total={setup.passos.length}
              // O passo pode ser pergunta ("O que você quer usar?"): aí não leva ponto.
              proximo={`Próximo: ${proximo.titulo.toLowerCase()}${proximo.titulo.endsWith("?") ? "" : "."} ${proximo.historia}`}
              onContinuar={proximo.acao}
            />
          )}

          {/* Campaign Chart */}
          <div className="ds-card rounded-[var(--via-radius-lg)] p-6">
            <h2 className="mb-4 text-base font-medium text-[var(--via-text-primary)]">Envios e entregas</h2>
            <ResponsiveContainer width="100%" height={320}>
              <ComposedChart data={displayChart}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--via-data-grid)" vertical={false} />
                <XAxis dataKey="date" {...eixo} />
                <YAxis {...eixo} allowDecimals={false} />
                <Tooltip cursor={{ fill: "var(--via-navy-04)" }} contentStyle={dica} />
                <Bar dataKey="envios" name="Envios" fill={SERIE_1} radius={[4, 4, 0, 0]} barSize={16} />
                <Bar dataKey="entregues" name="Entregues" fill={SERIE_2} radius={[4, 4, 0, 0]} barSize={16} />
                <Legend content={renderLegend} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          {/* Taxa de resposta: quem mandou mensagem depois de receber a campanha */}
          <div className="ds-card rounded-[var(--via-radius-lg)] p-6">
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-2">
              <h2 className="text-base font-medium text-[var(--via-text-primary)]">Taxa de resposta</h2>
              <p className="text-[0.8125rem] text-[var(--via-text-muted)]">
                {pct(totalRespondidos, totalEnvios)} no total · {formatNumber(totalRespondidos)} de {formatNumber(totalEnvios)} envios
              </p>
            </div>
            <ResponsiveContainer width="100%" height={260}>
              <ComposedChart data={displayChart}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--via-data-grid)" vertical={false} />
                <XAxis dataKey="date" {...eixo} />
                <YAxis {...eixo} allowDecimals={false} tickFormatter={(v: number) => `${v}%`} />
                <Tooltip
                  cursor={{ fill: "var(--via-navy-04)" }}
                  contentStyle={dica}
                  formatter={(valor: number, _nome, item) => [
                    `${formatNumber(valor)}% (${formatNumber(item.payload.respondidos)} de ${formatNumber(item.payload.envios)})`,
                    "Responderam",
                  ]}
                />
                <Bar dataKey="taxa" name="Taxa de resposta" fill={SERIE_1} radius={[4, 4, 0, 0]} barSize={16} />
              </ComposedChart>
            </ResponsiveContainer>
          </div>

          <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
            <div className="ds-card rounded-[var(--via-radius-lg)] p-6">
              <h2 className="mb-3 text-base font-medium text-[var(--via-text-primary)]">
                Campanhas <span className="text-[var(--via-text-muted)]">· {formatNumber(allCampaigns.length)}</span>
              </h2>
              <ul className="divide-y divide-[var(--via-border-soft)] text-sm">
                {porStatus.map((s) => (
                  <li key={s.label} className="flex items-center justify-between py-2.5">
                    <span className="text-[var(--via-text-body)]">{s.label}</span>
                    <span className="tabular-nums text-[var(--via-text-primary)]">{formatNumber(s.n)}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="ds-card rounded-[var(--via-radius-lg)] p-6">
              <h2 className="mb-3 text-base font-medium text-[var(--via-text-primary)]">Campanhas com mais envios</h2>
              <table className="w-full text-sm">
                <thead>
                  <tr className="border-b border-[var(--via-border-soft)] text-[0.8125rem] text-[var(--via-text-muted)]">
                    <th className="py-2 text-left font-medium">Campanha</th>
                    <th className="py-2 text-right font-medium">Envios</th>
                  </tr>
                </thead>
                <tbody>
                  {top5Campaigns.map((c) => (
                    <tr key={c.id} className="border-b border-[var(--via-border-soft)] last:border-0">
                      <td className="max-w-[240px] truncate py-2.5 text-[var(--via-text-primary)]">{c.name}</td>
                      <td className="py-2.5 text-right tabular-nums text-[var(--via-text-primary)]">
                        {formatNumber(c.sent_count ?? 0)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </TabsContent>

        <TabsContent value="costs" className="mt-6">
          <Custos />
        </TabsContent>
      </Tabs>
    </>
  );
}
