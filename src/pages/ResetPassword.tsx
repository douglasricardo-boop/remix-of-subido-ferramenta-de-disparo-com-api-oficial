import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { toast } from "sonner";
import { erroDaSenha } from "@/lib/erros";
import { Loader2, Lock } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/useAuth";
import { AuthShell } from "@/components/auth/AuthShell";
import { PalcoDisparos } from "@/components/auth/PalcoDisparos";

/** Destino do link de "Esqueci minha senha": o link já abre uma sessão de recuperação. */
export default function ResetPassword() {
  const { session, carregando } = useAuth();
  const navigate = useNavigate();
  const [senha, setSenha] = useState("");
  const [confirmar, setConfirmar] = useState("");
  const [enviando, setEnviando] = useState(false);

  async function salvar(e: React.FormEvent) {
    e.preventDefault();
    if (senha.length < 8) {
      toast.error("A senha precisa de pelo menos 8 caracteres");
      return;
    }
    if (senha !== confirmar) {
      toast.error("As senhas não conferem");
      return;
    }
    setEnviando(true);
    const { error } = await supabase.auth.updateUser({ password: senha });
    setEnviando(false);
    if (error) {
      toast.error("Não foi possível trocar a senha.", { description: erroDaSenha(error.message) });
      return;
    }
    toast.success("Senha alterada");
    navigate("/", { replace: true });
  }

  const expirado = !carregando && !session;
  const campo = (id: string, rotulo: string, valor: string, onChange: (v: string) => void, placeholder: string) => (
    <div className="lsf-field">
      <div className="lsf-label">
        <label htmlFor={id}>{rotulo}</label>
      </div>
      <div className="lsf-control">
        <Lock className="lsf-icon" size={18} />
        <input id={id} type="password" autoComplete="new-password" placeholder={placeholder}
          value={valor} onChange={(e) => onChange(e.target.value)} />
      </div>
    </div>
  );

  return (
    <AuthShell
      produto="Disparos WhatsApp"
      palco={<PalcoDisparos />}
      eyebrow="Redefinir senha"
      title={expirado ? "Este link expirou." : "Crie a senha nova."}
      lead={expirado ? 'Peça um novo link em "Esqueci minha senha", na tela de login.' : "Pelo menos 8 caracteres. Depois de salvar, você já entra."}
      trocaKey={expirado ? "expirado" : "senha"}
    >
      <div className="lsf-in" style={{ "--i": 4 } as React.CSSProperties}>
        {carregando ? (
          <Loader2 className="h-6 w-6 animate-spin text-muted-foreground" />
        ) : expirado ? (
          <button type="button" className="lsf-btn" onClick={() => navigate("/login")}>
            Voltar para o login
          </button>
        ) : (
          <form onSubmit={salvar} noValidate>
            {campo("nova-senha", "Nova senha (mínimo 8 caracteres)", senha, setSenha, "Crie uma senha")}
            {campo("confirmar-senha", "Confirme a nova senha", confirmar, setConfirmar, "Repita a senha")}
            <button type="submit" className="lsf-btn" disabled={enviando}>
              {enviando ? <Loader2 className="animate-spin" size={20} /> : "Salvar nova senha"}
            </button>
          </form>
        )}
      </div>
    </AuthShell>
  );
}
