import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { format } from "date-fns";
import { toast } from "sonner";
import { Copy, RefreshCw, Trash2, UserMinus, UserPlus } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent,
  AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { erroDaEquipe } from "@/lib/erros";
import { avisarErro } from "@/lib/erros";

type Papel = "admin" | "member";

interface Membro {
  id: string;
  email: string | null;
  nome: string | null;
  papel: Papel;
  desde: string;
}

/** O convidado abre este link e cai no cadastro com o e-mail já preenchido. Sem o código, o cadastro não abre. */
const linkDoConvite = (email: string, codigo: string) =>
  `${window.location.origin}/login?convite=${encodeURIComponent(email)}&codigo=${codigo}`;

const DIA = 86_400_000;
const rotuloPapel = (p: Papel) => (p === "admin" ? "Administrador" : "Equipe");

export default function Equipe() {
  const { session } = useAuth();
  const qc = useQueryClient();
  const [email, setEmail] = useState("");
  const [papel, setPapel] = useState<Papel>("member");
  const [removendo, setRemovendo] = useState<Membro | null>(null);

  // Perfil e papel moram em tabelas diferentes; a RLS deixa o admin ler as duas.
  const membros = useQuery({
    queryKey: ["membros"],
    queryFn: async (): Promise<Membro[]> => {
      const [perfis, papeis] = await Promise.all([
        supabase.from("profiles").select("id, email, full_name, created_at"),
        supabase.from("user_roles").select("user_id, role"),
      ]);
      if (perfis.error) throw new Error(perfis.error.message);
      if (papeis.error) throw new Error(papeis.error.message);
      const admins = new Set(papeis.data.filter((r) => r.role === "admin").map((r) => r.user_id));
      return perfis.data
        .map((p) => ({
          id: p.id, email: p.email, nome: p.full_name, desde: p.created_at,
          papel: (admins.has(p.id) ? "admin" : "member") as Papel,
        }))
        .sort((a, b) => (a.papel === b.papel ? (a.nome ?? a.email ?? "").localeCompare(b.nome ?? b.email ?? "") : a.papel === "admin" ? -1 : 1));
    },
  });

  const convites = useQuery({
    queryKey: ["convites"],
    queryFn: async () => {
      const { data, error } = await supabase.from("invites").select("id,email,role,accepted_at,expires_at,codigo");
      if (error) throw new Error(error.message);
      return data;
    },
  });

  const atualizar = () => {
    void qc.invalidateQueries({ queryKey: ["membros"] });
    void qc.invalidateQueries({ queryKey: ["convites"] });
  };

  const alterarPapel = useMutation({
    mutationFn: async ({ id, novo }: { id: string; novo: Papel }) => {
      const { error } = await supabase.rpc("alterar_papel", { p_user: id, p_papel: novo });
      if (error) throw new Error(erroDaEquipe(error.message));
    },
    onSuccess: () => {
      toast.success("Papel alterado.");
      atualizar();
    },
    onError: (err) => avisarErro("Não foi possível alterar o papel.", err),
  });

  const removerAcesso = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.rpc("remover_acesso", { p_user: id });
      if (error) throw new Error(erroDaEquipe(error.message));
    },
    onSuccess: () => {
      toast.success("Acesso removido.");
      setRemovendo(null);
      atualizar();
    },
    onError: (err) => avisarErro("Não foi possível remover o acesso.", err),
  });

  const convidar = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("invites").insert({
        email: email.trim().toLowerCase(),
        role: papel,
        invited_by: session?.user.id ?? null,
      });
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Convite criado. Copie o link e envie para a pessoa.");
      setEmail("");
      void qc.invalidateQueries({ queryKey: ["convites"] });
    },
    onError: (err) => avisarErro("Não foi possível criar o convite.", err),
  });

  // Convite vale 7 dias: renovar recomeça a contagem.
  const renovar = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("invites")
        .update({ expires_at: new Date(Date.now() + 7 * DIA).toISOString() }).eq("id", id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Convite renovado por mais 7 dias.");
      void qc.invalidateQueries({ queryKey: ["convites"] });
    },
    onError: (err) => avisarErro("Não foi possível renovar o convite.", err),
  });

  const remover = useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from("invites").delete().eq("id", id);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Convite removido.");
      void qc.invalidateQueries({ queryKey: ["convites"] });
    },
    onError: (err) => avisarErro("Não foi possível remover o convite.", err),
  });

  // Convite aceito de quem já é membro só repete a lista de cima.
  const emailsDeMembros = new Set((membros.data ?? []).map((m) => m.email?.toLowerCase()));
  const convitesVisiveis = (convites.data ?? []).filter((c) => !(c.accepted_at && emailsDeMembros.has(c.email.toLowerCase())));

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Membros</CardTitle>
          <CardDescription>Quem entra nesta instalação e o que pode fazer. Só o administrador mexe em canais, equipe e chaves.</CardDescription>
        </CardHeader>
        <CardContent>
          {membros.isLoading ? (
            <p className="text-sm text-muted-foreground">Carregando membros…</p>
          ) : membros.isError ? (
            <p className="text-sm text-destructive">{(membros.error as Error).message}</p>
          ) : (
            <ul className="divide-y rounded-md border">
              {(membros.data ?? []).map((m) => {
                const souEu = m.id === session?.user.id;
                return (
                  <li key={m.id} className="flex flex-col gap-2 px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
                    <div className="min-w-0">
                      <p className="flex items-center gap-2 truncate text-sm">
                        <span className="truncate">{m.nome || m.email}</span>
                        {souEu && <Badge variant="secondary" className="px-1.5 py-0 text-[10px] font-normal">você</Badge>}
                      </p>
                      <p className="truncate text-[0.8125rem] text-muted-foreground">
                        {m.nome ? `${m.email} · ` : ""}desde {format(new Date(m.desde), "dd/MM/yyyy")}
                      </p>
                    </div>
                    {souEu ? (
                      <span className="text-[0.8125rem] text-muted-foreground">{rotuloPapel(m.papel)}</span>
                    ) : (
                      <div className="flex shrink-0 items-center gap-1">
                        <Select
                          value={m.papel}
                          disabled={alterarPapel.isPending}
                          onValueChange={(v) => alterarPapel.mutate({ id: m.id, novo: v as Papel })}
                        >
                          <SelectTrigger className="h-8 w-40" aria-label={`Papel de ${m.nome || m.email}`}>
                            <SelectValue />
                          </SelectTrigger>
                          <SelectContent>
                            <SelectItem value="member">Equipe</SelectItem>
                            <SelectItem value="admin">Administrador</SelectItem>
                          </SelectContent>
                        </Select>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          aria-label={`Remover acesso de ${m.nome || m.email}`}
                          onClick={() => setRemovendo(m)}
                        >
                          <UserMinus className="h-4 w-4" />
                        </Button>
                      </div>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Convites</CardTitle>
          <CardDescription>
            O cadastro fica aberto só até a primeira conta, que vira administradora. Depois disso, quem entra é
            quem você convidar aqui — uma conta criada sem convite não enxerga nenhuma tela.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <form
            className="flex flex-col gap-3 sm:flex-row sm:items-end"
            onSubmit={(e) => {
              e.preventDefault();
              convidar.mutate();
            }}
          >
            <div className="flex-1 space-y-1.5">
              <Label htmlFor="convite-email">E-mail</Label>
              <Input
                id="convite-email"
                type="email"
                autoComplete="off"
                placeholder="pessoa@empresa.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="convite-papel">Papel</Label>
              <Select value={papel} onValueChange={(v) => setPapel(v === "admin" ? "admin" : "member")}>
                <SelectTrigger id="convite-papel" className="w-full sm:w-40">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="member">Equipe</SelectItem>
                  <SelectItem value="admin">Administrador</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <Button type="submit" disabled={convidar.isPending || email.trim().length === 0}>
              <UserPlus className="mr-2 h-4 w-4" />
              Convidar
            </Button>
          </form>

          {convites.isLoading ? (
            <p className="text-sm text-muted-foreground">Carregando convites…</p>
          ) : convitesVisiveis.length > 0 ? (
            <ul className="divide-y rounded-md border">
              {convitesVisiveis.map((c) => (
                <li key={c.id} className="flex flex-col gap-2 px-3 py-2 sm:flex-row sm:items-center sm:justify-between">
                  <div className="min-w-0">
                    <p className="truncate text-sm">{c.email}</p>
                    <p className="text-[0.8125rem] text-muted-foreground">
                      {rotuloPapel(c.role)} · {c.accepted_at ? "acesso ativo" : "aguardando cadastro"}
                      {!c.accepted_at && (() => {
                        const dias = Math.ceil((new Date(c.expires_at).getTime() - Date.now()) / DIA);
                        return dias > 0 ? ` · expira em ${dias} ${dias === 1 ? "dia" : "dias"}` : " · expirado";
                      })()}
                    </p>
                  </div>
                  <div className="flex shrink-0 items-center gap-1">
                    {!c.accepted_at && (
                      <>
                        <Button
                          type="button"
                          variant="ghost"
                          size="sm"
                          onClick={() => {
                            void navigator.clipboard.writeText(linkDoConvite(c.email, c.codigo));
                            toast.success("Link do convite copiado.");
                          }}
                        >
                          <Copy className="mr-1 h-4 w-4" />
                          Copiar link
                        </Button>
                        <Button type="button" variant="ghost" size="sm" disabled={renovar.isPending} onClick={() => renovar.mutate(c.id)}>
                          <RefreshCw className="mr-1 h-4 w-4" />
                          Renovar
                        </Button>
                      </>
                    )}
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      aria-label={`Remover convite de ${c.email}`}
                      disabled={remover.isPending}
                      onClick={() => remover.mutate(c.id)}
                    >
                      <Trash2 className="h-4 w-4" />
                    </Button>
                  </div>
                </li>
              ))}
            </ul>
          ) : (
            <p className="text-sm text-muted-foreground">Nenhum convite pendente.</p>
          )}
        </CardContent>
      </Card>

      <AlertDialog open={!!removendo} onOpenChange={(aberto) => !aberto && setRemovendo(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Remover o acesso de {removendo?.nome || removendo?.email}?</AlertDialogTitle>
            <AlertDialogDescription>
              A pessoa para de enxergar a plataforma na hora, mesmo com a sessão aberta. Para voltar, ela precisa de
              um convite novo. Campanhas, fluxos e contatos que ela criou continuam aqui.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>Cancelar</AlertDialogCancel>
            <AlertDialogAction
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              disabled={removerAcesso.isPending}
              onClick={(e) => {
                e.preventDefault();
                if (removendo) removerAcesso.mutate(removendo.id);
              }}
            >
              Remover acesso
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}
