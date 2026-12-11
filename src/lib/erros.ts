import { toast } from "sonner";

// Os erros das RPCs, do Supabase Auth e do navegador chegam como texto técnico em inglês.

const TECNICOS: [RegExp, string][] = [
  [/failed to fetch|networkerror|load failed|network request failed/i, "Sem conexão com o servidor. Confira a internet e tente de novo."],
  [/jwt|refresh token|not authenticated|auth session missing/i, "Sua sessão expirou. Saia, entre de novo e repita."],
  [/permission denied|row-level security|not_authorized|forbidden/i, "Você não tem permissão para isso. Peça ao administrador da conta."],
  [/duplicate key|already exists|23505/i, "Já existe um item com esses dados. Mude o nome ou edite o que já existe."],
  [/foreign key|23503/i, "Isto está em uso em outro lugar. Remova primeiro o que depende dele."],
  [/rate limit|too many requests|only request this after/i, "Muitas tentativas seguidas. Espere um minuto e tente de novo."],
  [/timeout|timed out/i, "O servidor demorou para responder. Tente de novo em instantes."],
  [/payload too large|maximum allowed size/i, "O arquivo é grande demais. Use um arquivo menor."],
];

// Nossas validações e edge functions já respondem em português, com o motivo: esses passam direto.
const PORTUGUES = /[ãõçáéíóúâêôà]|\b(não|nao|de|da|das|dos|para|uma|esta|foi|sem)\b/i;

/** O motivo do erro em português e o que fazer, nunca o texto cru da API. */
export function explicarErro(e: unknown): string {
  const msg = (
    e instanceof Error ? e.message
      : typeof e === "object" && e !== null && "message" in e ? String(e.message)
        : String(e ?? "")
  ).trim();
  const tecnico = TECNICOS.find(([re]) => re.test(msg));
  if (tecnico) return tecnico[1];
  if (PORTUGUES.test(msg)) return msg;
  return "Tente de novo em instantes. Se continuar, fale com o suporte.";
}

/** Toast de erro: o que aconteceu no título; o motivo e o que fazer embaixo. */
export function avisarErro(titulo: string, e: unknown) {
  console.error(titulo, e);
  toast.error(titulo, { description: explicarErro(e) });
}

const DA_EQUIPE: Record<string, string> = {
  ultimo_admin: "A instalação precisa de pelo menos um administrador.",
  nao_remove_a_si_mesmo: "Você não pode remover o seu próprio acesso.",
  usuario_nao_encontrado: "Essa pessoa não tem mais acesso.",
  not_authorized: "Só o administrador pode fazer isto.",
};

/** Erro de alterar_papel / remover_acesso para a tela. */
export function erroDaEquipe(mensagem: string): string {
  const chave = Object.keys(DA_EQUIPE).find((k) => mensagem.includes(k));
  return chave ? DA_EQUIPE[chave] : explicarErro(mensagem);
}

/** Erro do supabase.auth.updateUser ao trocar a senha. */
export function erroDaSenha(mensagem: string): string {
  const m = mensagem.toLowerCase();
  if (m.includes("different from the old")) return "A nova senha precisa ser diferente da atual.";
  if (m.includes("reauthentication") || m.includes("recent login")) {
    return "Por segurança, saia, entre de novo e troque a senha logo em seguida.";
  }
  if (m.includes("weak") || m.includes("at least") || m.includes("pwned")) {
    return "Senha fraca: use pelo menos 8 caracteres, misturando letras e números.";
  }
  return explicarErro(mensagem);
}
