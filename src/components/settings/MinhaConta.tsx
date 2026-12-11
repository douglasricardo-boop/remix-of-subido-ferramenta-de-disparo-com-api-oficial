import { useEffect, useRef, useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { Camera, KeyRound, LogOut, Save, Trash2 } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { iniciais, useMeuPerfil } from "@/hooks/useMeuPerfil";
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { erroDaSenha } from "@/lib/erros";
import { avisarErro } from "@/lib/erros";

export default function MinhaConta() {
  const { session, papel, sair } = useAuth();
  const uid = session?.user.id;
  const qc = useQueryClient();

  const perfil = useMeuPerfil();

  const [nome, setNome] = useState("");
  useEffect(() => {
    if (perfil.data) setNome(perfil.data.full_name ?? "");
  }, [perfil.data]);

  const salvarNome = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.from("profiles").update({ full_name: nome.trim() || null }).eq("id", uid!);
      if (error) throw new Error(error.message);
    },
    onSuccess: () => {
      toast.success("Nome salvo.");
      void qc.invalidateQueries({ queryKey: ["meu-perfil"] });
      void qc.invalidateQueries({ queryKey: ["membros"] });
    },
    onError: (err) => avisarErro("Não foi possível salvar o nome.", err),
  });

  const [senha, setSenha] = useState("");
  const [confirmacao, setConfirmacao] = useState("");
  const problemaSenha =
    senha.length > 0 && senha.length < 8 ? "Use pelo menos 8 caracteres."
      : confirmacao.length > 0 && confirmacao !== senha ? "As senhas não são iguais."
        : null;

  // Um arquivo por pessoa ({uid}/foto), sobrescrito a cada troca; null tira a foto do perfil.
  const inputFoto = useRef<HTMLInputElement>(null);
  const trocarFoto = useMutation({
    mutationFn: async (arquivo: File | null) => {
      let url: string | null = null;
      if (arquivo) {
        if (!["image/jpeg", "image/png", "image/webp"].includes(arquivo.type)) throw new Error("Use uma imagem JPG, PNG ou WebP.");
        if (arquivo.size > 2 * 1024 * 1024) throw new Error("A foto pode ter até 2 MB.");
        const caminho = `${uid}/foto`;
        const { error } = await supabase.storage.from("avatars").upload(caminho, arquivo, { upsert: true, contentType: arquivo.type });
        if (error) throw new Error(error.message);
        // Mesmo caminho a cada troca: o ?v= fura o cache do navegador.
        url = `${supabase.storage.from("avatars").getPublicUrl(caminho).data.publicUrl}?v=${Date.now()}`;
      }
      const { error } = await supabase.from("profiles").update({ avatar_url: url }).eq("id", uid!);
      if (error) throw new Error(error.message);
    },
    onSuccess: (_, arquivo) => {
      toast.success(arquivo ? "Foto atualizada." : "Foto removida.");
      void qc.invalidateQueries({ queryKey: ["meu-perfil"] });
    },
    onError: (err) => avisarErro("Não foi possível trocar a foto.", err),
  });

  const trocarSenha = useMutation({
    mutationFn: async () => {
      const { error } = await supabase.auth.updateUser({ password: senha });
      if (error) throw new Error(erroDaSenha(error.message));
    },
    onSuccess: () => {
      toast.success("Senha trocada.");
      setSenha("");
      setConfirmacao("");
    },
    onError: (err) => avisarErro("Não foi possível trocar a senha.", err),
  });

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Perfil</CardTitle>
          <CardDescription>
            {papel === "admin" ? "Administrador" : "Equipe"} · {session?.user.email}
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <div className="flex items-center gap-4">
            <Avatar className="h-16 w-16">
              <AvatarImage src={perfil.data?.avatar_url ?? undefined} alt="Sua foto" className="object-cover" />
              <AvatarFallback className="text-lg">{iniciais(perfil.data?.full_name || session?.user.email || "")}</AvatarFallback>
            </Avatar>
            <div className="flex flex-wrap gap-2">
              <input
                ref={inputFoto}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                hidden
                onChange={(e) => {
                  const arquivo = e.target.files?.[0];
                  e.target.value = ""; // escolher o mesmo arquivo de novo também dispara
                  if (arquivo) trocarFoto.mutate(arquivo);
                }}
              />
              <Button type="button" variant="outline" size="sm" disabled={trocarFoto.isPending} onClick={() => inputFoto.current?.click()}>
                <Camera className="mr-2 h-4 w-4" />
                {trocarFoto.isPending ? "Enviando…" : perfil.data?.avatar_url ? "Trocar foto" : "Adicionar foto"}
              </Button>
              {perfil.data?.avatar_url && (
                <Button type="button" variant="ghost" size="sm" disabled={trocarFoto.isPending} onClick={() => trocarFoto.mutate(null)}>
                  <Trash2 className="mr-2 h-4 w-4" />
                  Remover
                </Button>
              )}
            </div>
          </div>
          <form
            className="flex flex-col gap-3 sm:flex-row sm:items-end"
            onSubmit={(e) => {
              e.preventDefault();
              salvarNome.mutate();
            }}
          >
            <div className="flex-1 space-y-1.5">
              <Label htmlFor="meu-nome">Nome</Label>
              <Input
                id="meu-nome"
                autoComplete="name"
                placeholder="Como a equipe vê você"
                value={nome}
                onChange={(e) => setNome(e.target.value)}
              />
            </div>
            <Button type="submit" disabled={salvarNome.isPending || nome.trim() === (perfil.data?.full_name ?? "")}>
              <Save className="mr-2 h-4 w-4" />
              Salvar
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Trocar senha</CardTitle>
          <CardDescription>Vale na próxima vez que você entrar; esta sessão continua aberta.</CardDescription>
        </CardHeader>
        <CardContent>
          <form
            className="space-y-3 sm:max-w-sm"
            onSubmit={(e) => {
              e.preventDefault();
              if (!problemaSenha && senha === confirmacao) trocarSenha.mutate();
            }}
          >
            {/* O gerenciador de senhas precisa saber de qual conta é a senha nova. */}
            <input type="email" autoComplete="username" value={session?.user.email ?? ""} readOnly hidden />
            <div className="space-y-1.5">
              <Label htmlFor="senha-nova">Nova senha</Label>
              <Input id="senha-nova" type="password" autoComplete="new-password" value={senha} onChange={(e) => setSenha(e.target.value)} />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="senha-confirmar">Repita a nova senha</Label>
              <Input id="senha-confirmar" type="password" autoComplete="new-password" value={confirmacao} onChange={(e) => setConfirmacao(e.target.value)} />
            </div>
            {problemaSenha && <p className="text-[0.8125rem] text-destructive">{problemaSenha}</p>}
            <Button
              type="submit"
              variant="outline"
              disabled={trocarSenha.isPending || !senha || senha !== confirmacao || !!problemaSenha}
            >
              <KeyRound className="mr-2 h-4 w-4" />
              Trocar senha
            </Button>
          </form>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Sessão</CardTitle>
          <CardDescription>Sai deste navegador.</CardDescription>
        </CardHeader>
        <CardContent>
          <Button variant="outline" onClick={() => void sair()}>
            <LogOut className="mr-2 h-4 w-4" />
            Sair
          </Button>
        </CardContent>
      </Card>
    </div>
  );
}
