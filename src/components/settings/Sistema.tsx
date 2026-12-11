import { useQuery } from "@tanstack/react-query";
import { formatDistanceToNow } from "date-fns";
import { ptBR } from "date-fns/locale";
import { CheckCircle2, CircleAlert } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ChecklistCompleto } from "@/components/OnboardingDialog";

type StatusAgendador =
  | { existe: false }
  | { existe: true; ativo: boolean; ultima_execucao: string | null; ultimo_status: string | null };

export default function Sistema() {

  const agendador = useQuery({
    queryKey: ["status-agendador"],
    refetchInterval: 60_000,
    queryFn: async () => {
      const { data, error } = await supabase.rpc("status_agendador");
      if (error) throw new Error(error.message);
      return data as unknown as StatusAgendador;
    },
  });

  const a = agendador.data;
  // Roda a cada minuto: sem execução há mais de 5 min, está parado de fato.
  const atrasado = a?.existe && a.ultima_execucao ? Date.now() - new Date(a.ultima_execucao).getTime() > 5 * 60_000 : false;
  const rodando = !!a?.existe && a.ativo && !atrasado && a.ultimo_status !== "failed";

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Configuração inicial</CardTitle>
          <CardDescription>O que falta para disparar e receber respostas.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <ChecklistCompleto />
          <Button
            variant="link"
            size="sm"
            className="h-auto p-0 text-[0.8125rem] text-muted-foreground"
            // Reabre agora; sozinho, o assistente só aparece no primeiro login.
            onClick={() => window.dispatchEvent(new Event("refazer-onboarding"))}
          >
            Refazer onboarding
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Agendador</CardTitle>
          <CardDescription>
            Roda a cada minuto. Parado, param as campanhas em andamento, os prazos dos fluxos e a atualização do
            status dos templates.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-1">
          {agendador.isLoading ? (
            <p className="text-sm text-muted-foreground">Verificando…</p>
          ) : agendador.isError ? (
            <p className="text-sm text-destructive">{(agendador.error as Error).message}</p>
          ) : !a?.existe ? (
            <p className="flex items-center gap-2 text-sm"><CircleAlert className="h-4 w-4 shrink-0 text-destructive" />Agendador não instalado.</p>
          ) : (
            <>
              <p className="flex items-center gap-2 text-sm">
                {rodando
                  ? <><CheckCircle2 className="h-4 w-4 shrink-0 text-success" />Rodando</>
                  : <><CircleAlert className="h-4 w-4 shrink-0 text-destructive" />{a.ativo ? "Parado ou com erro" : "Desativado"}</>}
              </p>
              <p className="text-[0.8125rem] text-muted-foreground">
                {a.ultima_execucao
                  ? <>Última execução {formatDistanceToNow(new Date(a.ultima_execucao), { addSuffix: true, locale: ptBR })} ·{" "}
                    {a.ultimo_status === "succeeded" ? "ok" : <span className="text-destructive">{a.ultimo_status ?? "sem status"}</span>}</>
                  : "Nenhuma execução registrada."}
              </p>
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
