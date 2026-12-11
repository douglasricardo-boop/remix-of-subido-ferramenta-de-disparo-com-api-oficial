import { useState } from "react";
import { Braces } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { inserirNoCursor, type Campo } from "./variaveis";

const GRUPOS = ["Contato", "Campos personalizados", "Deste fluxo", "Fluxo"] as const;

/** Botão "Variável": escolhe um campo e põe {{chave}} no cursor do campo de texto `alvoId`. */
export default function InserirVariavel({ alvoId, valor, onChange, campos }: {
  alvoId: string;
  valor: string;
  onChange: (v: string) => void;
  campos: Campo[];
}) {
  const [aberto, setAberto] = useState(false);

  const inserir = (chave: string) => {
    const el = document.getElementById(alvoId) as HTMLInputElement | HTMLTextAreaElement | null;
    // O campo perde o foco ao abrir a lista, mas guarda onde estava o cursor.
    const { valor: novo, cursor } = inserirNoCursor(valor, el?.selectionStart ?? valor.length, el?.selectionEnd ?? valor.length, `{{${chave}}}`);
    onChange(novo);
    setAberto(false);
    requestAnimationFrame(() => {
      el?.focus();
      el?.setSelectionRange(cursor, cursor);
    });
  };

  return (
    <Popover open={aberto} onOpenChange={setAberto}>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="sm" className="h-6 px-1.5 gap-1 text-[0.8125rem] text-muted-foreground">
          <Braces className="w-3 h-3" /> Variável
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 p-0" onCloseAutoFocus={(e) => e.preventDefault()}>
        <Command>
          <CommandInput placeholder="Buscar campo" className="h-9 text-[0.8125rem]" />
          <CommandList>
            <CommandEmpty className="py-4 text-center text-[0.8125rem] text-muted-foreground">Nenhum campo</CommandEmpty>
            {GRUPOS.map((grupo) => {
              const doGrupo = campos.filter((c) => c.grupo === grupo);
              if (!doGrupo.length) return null;
              return (
                <CommandGroup key={grupo} heading={grupo}>
                  {doGrupo.map((c) => (
                    <CommandItem key={c.chave} value={`${c.rotulo} ${c.chave}`} onSelect={() => inserir(c.chave)} className="text-[0.8125rem]">
                      {c.rotulo}
                      <span className="ml-auto pl-2 font-mono text-[0.8125rem] text-muted-foreground truncate">{`{{${c.chave}}}`}</span>
                    </CommandItem>
                  ))}
                </CommandGroup>
              );
            })}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
