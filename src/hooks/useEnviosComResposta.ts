import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { buscarTodas } from "@/lib/paginar";
import { marcarRespostas } from "@/lib/taxaResposta";

type Envio = { id: string; campaign_id: string; status: string; sent_at: string; phone_number: string };

/** Todo envio de campanha, marcado com quem respondeu. O Dashboard, a lista de campanhas e o teste A/B leem daqui. */
// shortcut: traz todos os envios e mensagens para o navegador; com dezenas de milhares, contar numa view no banco.
export function useEnviosComResposta() {
  return useQuery({
    queryKey: ["envios-com-resposta"],
    queryFn: async () => {
      const [envios, recebidas] = await Promise.all([
        buscarTodas<Envio>((de, ate) =>
          supabase.from("broadcast_recipients").select("id, campaign_id, status, sent_at, phone_number")
            .not("sent_at", "is", null).order("sent_at").order("id").range(de, ate)),
        buscarTodas<{ phone: string; created_at: string }>((de, ate) =>
          supabase.from("webhook_message_dedup").select("phone, created_at")
            .order("created_at").order("message_id").range(de, ate)),
      ]);
      return marcarRespostas(envios, recebidas);
    },
  });
}

/** Quantas pessoas responderam a cada campanha. */
export function respostasPorCampanha(envios: { campaign_id: string; respondeu: boolean }[]): Map<string, number> {
  const porCampanha = new Map<string, number>();
  for (const e of envios) if (e.respondeu) porCampanha.set(e.campaign_id, (porCampanha.get(e.campaign_id) ?? 0) + 1);
  return porCampanha;
}
