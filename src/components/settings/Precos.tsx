import { useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { supabase } from "@/integrations/supabase/client";
import { SettingsCard } from "@/components/patterns/Configuracoes";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { buscarTodas } from "@/lib/paginar";
import {
  CATEGORIAS, NOME_CATEGORIA, lerPrecos, lerPrecosIa, type Categoria, type Precos as TabelaMeta, type PrecosIa,
} from "@/lib/custos";
import { avisarErro } from "@/lib/erros";

const lerNumero = (texto: string) => Number(texto.trim().replace(",", "."));

export default function Precos() {
  const { data, isLoading, isError, error } = useQuery({
    queryKey: ["precos"],
    queryFn: async () => {
      const [ajuste, usos] = await Promise.all([
        supabase.from("app_settings").select("key, value").in("key", ["precos_meta", "precos_ia"]),
        buscarTodas<{ modelo: string }>((de, ate) =>
          supabase.from("uso_ia").select("modelo").order("created_at").order("id").range(de, ate)),
      ]);
      if (ajuste.error) throw new Error(ajuste.error.message);
      const ajustes = new Map((ajuste.data ?? []).map((a) => [a.key, a.value]));
      const precosIa = lerPrecosIa(ajustes.get("precos_ia"));
      const semPreco = [...new Set(usos.map((u) => u.modelo))]
        .filter((m) => !(m in precosIa.tokens) && !(m in precosIa.caracteres));
      return { precos: lerPrecos(ajustes.get("precos_meta")), precosIa, semPreco };
    },
  });

  if (isLoading) return <p className="text-sm text-muted-foreground">Carregando…</p>;
  if (isError) return <p className="text-sm text-destructive">{(error as Error).message}</p>;
  return (
    <div className="space-y-6">
      <AjustePrecos inicial={data!.precos} />
      <AjustePrecosIa inicial={data!.precosIa} semPreco={data!.semPreco} />
    </div>
  );
}

async function salvarAjuste(key: "precos_meta" | "precos_ia", valor: unknown): Promise<boolean> {
  const { error } = await supabase.from("app_settings").upsert(
    { key, value: JSON.stringify(valor), updated_at: new Date().toISOString() },
    { onConflict: "key" },
  );
  if (error) avisarErro("Não foi possível salvar os preços.", error);
  else toast.success("Preços atualizados.");
  return !error;
}

function useAoSalvar() {
  const qc = useQueryClient();
  return () => {
    void qc.invalidateQueries({ queryKey: ["precos"] });
    void qc.invalidateQueries({ queryKey: ["dashboard-custos"] });
  };
}

/** A Meta muda a tabela de tempos em tempos: o admin atualiza aqui, vale para a equipe toda. */
function AjustePrecos({ inicial }: { inicial: TabelaMeta }) {
  const aoSalvar = useAoSalvar();
  const [valores, setValores] = useState(() =>
    Object.fromEntries(CATEGORIAS.map((c) => [c, String(inicial[c])])) as Record<Categoria, string>,
  );
  const [salvando, setSalvando] = useState(false);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    const precos = Object.fromEntries(CATEGORIAS.map((c) => [c, lerNumero(valores[c])]));
    if (Object.values(precos).some((v) => !Number.isFinite(v) || v < 0)) {
      toast.error("Use números a partir de zero, como 0,3217.");
      return;
    }
    setSalvando(true);
    if (await salvarAjuste("precos_meta", precos)) aoSalvar();
    setSalvando(false);
  }

  return (
    <SettingsCard
      titulo="WhatsApp: preço por mensagem (R$)"
      apoio="Tabela da Meta para o Brasil. Atualize quando a Meta mudar os preços. Vale para a estimativa em Dashboards › Custos."
    >
      <form onSubmit={salvar} className="space-y-4">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
          {CATEGORIAS.map((c) => (
            <div key={c} className="space-y-1.5">
              <Label htmlFor={`preco-${c}`}>{NOME_CATEGORIA[c]}</Label>
              <Input id={`preco-${c}`} inputMode="decimal" value={valores[c]}
                onChange={(e) => setValores((v) => ({ ...v, [c]: e.target.value }))} />
            </div>
          ))}
        </div>
        <Button type="submit" disabled={salvando}>{salvando ? "Salvando..." : "Salvar preços"}</Button>
      </form>
    </SettingsCard>
  );
}

/** Preço de cada modelo em dólar e a cotação. Modelo novo (digitado em Configurações › APIs) aparece aqui sem preço. */
function AjustePrecosIa({ inicial, semPreco }: { inicial: PrecosIa; semPreco: string[] }) {
  const aoSalvar = useAoSalvar();
  const modelos = [...new Set([...Object.keys(inicial.tokens), ...semPreco])];
  const [dolar, setDolar] = useState(String(inicial.dolar));
  const [tokens, setTokens] = useState(() =>
    Object.fromEntries(modelos.map((m) => [m, (inicial.tokens[m] ?? ["", ""]).map(String)])) as Record<string, string[]>,
  );
  const [caracteres, setCaracteres] = useState(() =>
    Object.fromEntries(Object.entries(inicial.caracteres).map(([m, v]) => [m, String(v)])),
  );
  const [salvando, setSalvando] = useState(false);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    const valido = (v: number) => Number.isFinite(v) && v >= 0;
    const precos: PrecosIa = {
      dolar: lerNumero(dolar),
      // Modelo novo deixado em branco segue sem preço (e avisado em Dashboards › Custos), em vez de virar zero.
      tokens: Object.fromEntries(Object.entries(tokens)
        .filter(([, par]) => par.every((v) => v.trim() !== ""))
        .map(([m, par]) => [m, [lerNumero(par[0]), lerNumero(par[1])] as [number, number]])),
      caracteres: Object.fromEntries(Object.entries(caracteres).map(([m, v]) => [m, lerNumero(v)])),
    };
    const numeros = [...Object.values(precos.tokens).flat(), ...Object.values(precos.caracteres)];
    if (!(precos.dolar > 0) || !numeros.every(valido)) {
      toast.error("Use números a partir de zero, como 0,25, e uma cotação maior que zero.");
      return;
    }
    setSalvando(true);
    if (await salvarAjuste("precos_ia", precos)) aoSalvar();
    setSalvando(false);
  }

  return (
    <SettingsCard
      titulo="IA: preço por modelo (US$)"
      apoio="Preço de tabela dos provedores, por milhão de tokens. A cotação converte para reais."
    >
      <form onSubmit={salvar} className="space-y-4">
        <div className="max-w-[200px] space-y-1.5">
          <Label htmlFor="preco-dolar">Cotação do dólar (R$)</Label>
          <Input id="preco-dolar" inputMode="decimal" value={dolar} onChange={(e) => setDolar(e.target.value)} />
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-muted-foreground text-[0.8125rem] border-b border-border">
                <th className="text-left py-2 font-medium">Modelo</th>
                <th className="text-left py-2 font-medium px-2">Entrada (1M tokens)</th>
                <th className="text-left py-2 font-medium px-2">Saída (1M tokens)</th>
              </tr>
            </thead>
            <tbody>
              {modelos.map((m) => (
                <tr key={m}>
                  <td className="py-1.5 pr-2 text-foreground">{m}</td>
                  {[0, 1].map((i) => (
                    <td key={i} className="py-1.5 px-2">
                      <Input inputMode="decimal" aria-label={`${m}: ${i === 0 ? "entrada" : "saída"}`} value={tokens[m][i]}
                        onChange={(e) => setTokens((t) => ({ ...t, [m]: t[m].map((v, j) => (j === i ? e.target.value : v)) }))} />
                    </td>
                  ))}
                </tr>
              ))}
              {Object.keys(caracteres).map((m) => (
                <tr key={m}>
                  <td className="py-1.5 pr-2 text-foreground">{m} <span className="text-muted-foreground">(voz)</span></td>
                  <td className="py-1.5 px-2" colSpan={2}>
                    <div className="flex items-center gap-2">
                      <Input inputMode="decimal" className="max-w-[140px]" aria-label={`${m}: por mil caracteres`} value={caracteres[m]}
                        onChange={(e) => setCaracteres((c) => ({ ...c, [m]: e.target.value }))} />
                      <span className="text-[0.8125rem] text-muted-foreground">por mil caracteres</span>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <Button type="submit" disabled={salvando}>{salvando ? "Salvando..." : "Salvar preços"}</Button>
      </form>
    </SettingsCard>
  );
}
