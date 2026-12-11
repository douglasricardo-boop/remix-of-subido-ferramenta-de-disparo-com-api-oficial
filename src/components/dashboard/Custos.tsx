import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { Bar, BarChart, CartesianGrid, Legend, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { format } from "date-fns";
import { ptBR } from "date-fns/locale";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Kpi } from "@/components/patterns/Metricas";
import { buscarTodas } from "@/lib/paginar";
import { CATEGORIAS, NOME_CATEGORIA, calcularCustos, calcularCustosIa, lerPrecos, lerPrecosIa } from "@/lib/custos";

const NO_REMOVIDO = "card-removido";

// Os mesmos nomes que as edge functions gravam em uso_ia.funcao.
const NOME_USO: Record<string, string> = {
  fluxo_ia: "Fluxos · card de IA",
  fluxo_audio: "Fluxos · texto do áudio",
  fluxo_voz: "Fluxos · voz do áudio",
  variacoes: "Mensagens · variações e reescrita",
  mapear_colunas: "Contatos · mapear colunas do CSV",
};

const reais = (v: number) => v.toLocaleString("pt-BR", { style: "currency", currency: "BRL", maximumFractionDigits: 4 });
const numero = (v: number) => v.toLocaleString("pt-BR");

export default function Custos() {
  const { ehAdmin } = useAuth();
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["dashboard-custos"],
    queryFn: async () => {
      const [campanhas, nos, fluxos, templates, ajuste, envios, enviosDeFluxo, usosIa] = await Promise.all([
        supabase.from("broadcast_campaigns").select("id, name, template_name, template_language").eq("message_type", "template"),
        supabase.from("flow_nodes").select("id, flow_id, config").not("config->>template_name", "is", null),
        supabase.from("flows").select("id, name"),
        supabase.from("meta_templates").select("name, language, category"),
        supabase.from("app_settings").select("key, value").in("key", ["precos_meta", "precos_ia"]),
        // Falha não é cobrada.
        buscarTodas<{ campaign_id: string; sent_at: string; status: string }>((de, ate) =>
          supabase.from("broadcast_recipients").select("campaign_id, sent_at, status")
            .not("sent_at", "is", null).neq("status", "failed").order("sent_at").order("id").range(de, ate)),
        buscarTodas<{ node_id: string | null; created_at: string }>((de, ate) =>
          supabase.from("flow_execution_logs").select("node_id, created_at")
            .eq("action", "message_sent").eq("result->>type", "template").order("created_at").order("id").range(de, ate)),
        buscarTodas<{ created_at: string; funcao: string; modelo: string; tokens_entrada: number; tokens_saida: number; caracteres: number }>(
          (de, ate) => supabase.from("uso_ia").select("created_at, funcao, modelo, tokens_entrada, tokens_saida, caracteres")
            .order("created_at").order("id").range(de, ate)),
      ]);
      for (const r of [campanhas, nos, fluxos, templates, ajuste]) if (r.error) throw new Error(r.error.message);

      const nomeDoFluxo = new Map((fluxos.data ?? []).map((f) => [f.id, f.name]));
      const cardsDeTemplate = (nos.data ?? []).map((n) => {
        const config = n.config as { template_name?: string; template_language?: string };
        return { id: n.id, flow_id: n.flow_id, template_name: config.template_name ?? null, template_language: config.template_language || "pt_BR" };
      });
      const idsDosNos = new Set(cardsDeTemplate.map((n) => n.id));
      const ajustes = new Map((ajuste.data ?? []).map((a) => [a.key, a.value]));
      const precos = lerPrecos(ajustes.get("precos_meta"));
      const precosIa = lerPrecosIa(ajustes.get("precos_ia"));
      const meta = calcularCustos(
        [
          ...(campanhas.data ?? []).map((c) => ({ ...c, nome: c.name })),
          ...cardsDeTemplate.map((n) => ({ ...n, nome: `Fluxo ${nomeDoFluxo.get(n.flow_id) ?? ""} · ${n.template_name}` })),
          // Card apagado depois do envio: sem o template, conta como marketing.
          { id: NO_REMOVIDO, nome: "Fluxo · card removido", template_name: null, template_language: null },
        ],
        templates.data ?? [],
        [
          ...envios.map((e) => ({ origem: e.campaign_id, sent_at: e.sent_at, status: e.status })),
          ...enviosDeFluxo.map((l) => ({
            origem: l.node_id && idsDosNos.has(l.node_id) ? l.node_id : NO_REMOVIDO,
            sent_at: l.created_at,
          })),
        ],
        precos,
      );
      return { meta, ia: calcularCustosIa(usosIa, precosIa), precos, precosIa };
    },
  });

  if (isLoading) return <div className="glass-card p-8 text-center text-muted-foreground text-sm">Calculando custos...</div>;
  if (isError) return <div className="glass-card p-8 text-center text-destructive text-sm">{(error as Error).message}</div>;
  if (!data) return null;

  const { meta, ia } = data;
  const meses = [...new Set([...meta.porMes.map((m) => m.mes), ...ia.porMes.keys()])].sort();
  const porMes = meses.map((mes) => ({
    rotulo: format(new Date(`${mes}-01T12:00:00`), "MMM/yy", { locale: ptBR }),
    whatsapp: meta.porMes.find((m) => m.mes === mes)?.custo ?? 0,
    ia: ia.porMes.get(mes) ?? 0,
  }));
  const vazio = meta.porOrigem.length === 0 && ia.porUso.length === 0;

  return (
    <div className="space-y-6">
      <div className="space-y-1 text-[0.8125rem] text-muted-foreground">
        <p>
          WhatsApp: estimativa por mensagem de template enviada em campanhas e fluxos (
          {CATEGORIAS.map((c) => `${NOME_CATEGORIA[c].toLowerCase()} ${reais(data.precos[c])}`).join(", ")}). Onde o
          webhook confirma a entrega, só conta o que foi entregue, como a Meta cobra. O valor final está na fatura do
          Gerenciador de Negócios da Meta.
        </p>
        <p>
          IA: tokens de cada chamada × preço do modelo em dólar, a {reais(data.precosIa.dolar)} por US$. No gateway do
          Lovable o débito sai em créditos do workspace, ao preço do provedor; na ElevenLabs, dos créditos do plano.
        </p>
      </div>

      {vazio ? (
        <div className="glass-card p-8 text-center text-muted-foreground text-sm">
          Os custos aparecem aqui depois do primeiro template enviado ou da primeira chamada de IA.
        </div>
      ) : (
        <>
          <div className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-5 gap-4">
            <Kpi destaque label="Custo estimado total" value={reais(meta.total + ia.total)} />
            {CATEGORIAS.map((c) => (
              <Kpi key={c} label={NOME_CATEGORIA[c]} value={reais(meta.porCategoria[c])}
                detalhe={`${numero(meta.mensagensPorCategoria[c])} msgs`} />
            ))}
            <Kpi label="Inteligência artificial" value={reais(ia.total)}
              detalhe={`${numero(ia.porUso.reduce((s, u) => s + u.chamadas, 0))} chamadas`} />
          </div>

          <div className="glass-card p-5">
            <h3 className="text-sm font-semibold text-foreground mb-4">Custo por mês</h3>
            <ResponsiveContainer width="100%" height={280}>
              <BarChart data={porMes}>
                <CartesianGrid strokeDasharray="3 3" stroke="var(--via-data-grid)" vertical={false} />
                <XAxis dataKey="rotulo" stroke="var(--via-data-axis)" tick={{ fill: "var(--via-data-ink)", fontSize: 13 }} />
                <YAxis stroke="var(--via-data-axis)" tick={{ fill: "var(--via-data-ink)", fontSize: 13 }} tickFormatter={(v: number) => reais(v)} width={80} />
                <Tooltip
                  cursor={{ fill: "hsl(var(--muted))" }}
                  contentStyle={{
                    backgroundColor: "hsl(var(--popover))",
                    border: "1px solid hsl(var(--border))",
                    borderRadius: "8px",
                    fontSize: "13px",
                    color: "hsl(var(--popover-foreground))",
                  }}
                  formatter={(valor: number, nome: string) => [reais(valor), nome]}
                />
                <Legend wrapperStyle={{ fontSize: 13 }} />
                <Bar dataKey="whatsapp" name="WhatsApp (Meta)" stackId="custo" fill="var(--via-chart-ink)" barSize={24} />
                <Bar dataKey="ia" name="IA" stackId="custo" fill="var(--via-chart-3)" radius={[4, 4, 0, 0]} barSize={24} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          {meta.porOrigem.length > 0 && (
            <div className="glass-card p-5">
              <h3 className="text-sm font-semibold text-foreground mb-4">WhatsApp por campanha ou fluxo</h3>
              <table className="w-full text-sm">
                <thead>
                  <tr className="text-muted-foreground text-[0.8125rem] border-b border-border">
                    <th className="text-left py-2 font-medium">Origem</th>
                    <th className="text-left py-2 font-medium">Categoria</th>
                    <th className="text-right py-2 font-medium">Mensagens</th>
                    <th className="text-right py-2 font-medium">Custo</th>
                  </tr>
                </thead>
                <tbody>
                  {meta.porOrigem.map((o, i) => (
                    <tr key={o.id} className={i % 2 === 0 ? "bg-muted/20" : ""}>
                      <td className="py-2.5 px-1 text-foreground truncate max-w-[220px]">{o.nome}</td>
                      <td className="py-2.5 text-muted-foreground">{NOME_CATEGORIA[o.categoria]}</td>
                      <td className="py-2.5 text-right text-foreground">{numero(o.mensagens)}</td>
                      <td className="py-2.5 text-right text-foreground font-medium">{reais(o.custo)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}

          {ia.porUso.length > 0 && (
            <div className="glass-card p-5">
              <div className="flex flex-wrap items-baseline justify-between gap-2 mb-4">
                <h3 className="text-sm font-semibold text-foreground">IA por uso</h3>
                {ia.desde && (
                  <p className="text-[0.8125rem] text-muted-foreground">Registrado desde {format(new Date(ia.desde), "dd/MM/yyyy")}</p>
                )}
              </div>
              {ia.semPreco.length > 0 && (
                <p className="mb-3 text-[0.8125rem] text-destructive">
                  Sem preço cadastrado, não entra na soma: {ia.semPreco.join(", ")}.
                  {ehAdmin
                    ? <> Cadastre em <Link to="/settings?aba=precos" className="underline">Configurações › Preços</Link>.</>
                    : " Peça ao administrador para cadastrar."}
                </p>
              )}
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead>
                    <tr className="text-muted-foreground text-[0.8125rem] border-b border-border">
                      <th className="text-left py-2 font-medium">Uso</th>
                      <th className="text-left py-2 font-medium">Modelo</th>
                      <th className="text-right py-2 font-medium">Chamadas</th>
                      <th className="text-right py-2 font-medium">Consumo</th>
                      <th className="text-right py-2 font-medium">Custo</th>
                    </tr>
                  </thead>
                  <tbody>
                    {ia.porUso.map((u, i) => (
                      <tr key={`${u.funcao}|${u.modelo}`} className={i % 2 === 0 ? "bg-muted/20" : ""}>
                        <td className="py-2.5 px-1 text-foreground">{NOME_USO[u.funcao] ?? u.funcao}</td>
                        <td className="py-2.5 text-muted-foreground">{u.modelo}</td>
                        <td className="py-2.5 text-right text-foreground">{numero(u.chamadas)}</td>
                        <td className="py-2.5 text-right text-muted-foreground whitespace-nowrap">
                          {u.caracteres > 0
                            ? `${numero(u.caracteres)} caracteres`
                            : `${numero(u.entrada)} entrada · ${numero(u.saida)} saída`}
                        </td>
                        <td className="py-2.5 text-right text-foreground font-medium">{reais(u.custo)}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
