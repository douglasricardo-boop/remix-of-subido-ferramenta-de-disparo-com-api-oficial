import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";

/** Nome, e-mail e foto de quem está logado. Configurações › Minha conta invalida ["meu-perfil"] ao salvar o nome. */
export function useMeuPerfil() {
  const { session } = useAuth();
  const uid = session?.user.id;
  return useQuery({
    queryKey: ["meu-perfil", uid],
    enabled: !!uid,
    queryFn: async () => {
      const { data, error } = await supabase.from("profiles").select("full_name, email, avatar_url").eq("id", uid!).maybeSingle();
      if (error) throw new Error(error.message);
      return data;
    },
  });
}

/** Até duas iniciais do nome (ou a primeira letra do e-mail) para a bolinha sem foto. */
export function iniciais(nome: string): string {
  const partes = nome.trim().split(/[\s@.]+/).filter(Boolean);
  return ((partes[0]?.[0] ?? "") + (nome.includes("@") ? "" : partes[1]?.[0] ?? "")).toUpperCase() || "?";
}
