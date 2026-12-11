import { useState } from "react";
import { ChevronsUpDown, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Command, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList } from "@/components/ui/command";
import { chaveValida, type Campo } from "./variaveis";

const GRUPOS = ["Contato", "Campos personalizados", "Deste fluxo"] as const;

/**
 * Escolhe um campo da lista ou cria um novo digitando o nome na busca.
 * Com `textoVazio`, aparece também a opção de deixar sem campo (ex.: "Ignorar").
 */
export default function SeletorDeCampo({ valor, onChange, campos, textoVazio }: {
  valor?: string;
  onChange: (v: string | undefined) => void;
  campos: Campo[];
  textoVazio?: string;
}) {
  const [aberto, setAberto] = useState(false);
  const [busca, setBusca] = useState("");
  const novo = busca.trim();
  const podeCriar = chaveValida(novo) && !campos.some((c) => c.chave === novo);

  const escolher = (v: string | undefined) => {
    onChange(v);
    setBusca("");
    setAberto(false);
  };

  return (
    <Popover open={aberto} onOpenChange={setAberto}>
      <PopoverTrigger asChild>
        <Button variant="outline" role="combobox" aria-expanded={aberto} className="h-8 w-full justify-between px-3 font-normal text-sm">
          <span className={valor ? "truncate" : "truncate text-muted-foreground"}>
            {valor ? campos.find((c) => c.chave === valor)?.rotulo ?? valor : textoVazio ?? "Escolha um campo"}
          </span>
          <ChevronsUpDown className="w-3.5 h-3.5 shrink-0 text-muted-foreground" />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-[268px] p-0">
        <Command>
          <CommandInput placeholder="Buscar ou criar campo" value={busca} onValueChange={setBusca} className="h-9 text-[0.8125rem]" />
          <CommandList>
            {!podeCriar && (
              <CommandEmpty className="py-3 px-3 text-[0.8125rem] text-muted-foreground">
                {novo && !chaveValida(novo) ? "Use letras, números e _, começando por letra." : "Nenhum campo"}
              </CommandEmpty>
            )}
            {textoVazio && (
              <CommandGroup>
                <CommandItem value="__vazio" onSelect={() => escolher(undefined)} className="text-[0.8125rem] text-muted-foreground">
                  {textoVazio}
                </CommandItem>
              </CommandGroup>
            )}
            {GRUPOS.map((grupo) => {
              const doGrupo = campos.filter((c) => c.grupo === grupo);
              if (!doGrupo.length) return null;
              return (
                <CommandGroup key={grupo} heading={grupo}>
                  {doGrupo.map((c) => (
                    <CommandItem key={c.chave} value={`${c.rotulo} ${c.chave}`} onSelect={() => escolher(c.chave)} className="text-[0.8125rem]">
                      {c.rotulo}
                      {c.rotulo !== c.chave && <span className="ml-auto pl-2 font-mono text-[0.8125rem] text-muted-foreground">{c.chave}</span>}
                    </CommandItem>
                  ))}
                </CommandGroup>
              );
            })}
            {podeCriar && (
              // O cmdk esconde grupo sem item que bata com a busca: o do campo novo fica sempre.
              <CommandGroup heading="Novo campo" forceMount>
                <CommandItem forceMount value={`__novo ${novo}`} onSelect={() => escolher(novo)} className="text-[0.8125rem]">
                  <Plus className="w-3 h-3 mr-1" /> Criar campo <span className="ml-1 font-mono">{novo}</span>
                </CommandItem>
              </CommandGroup>
            )}
          </CommandList>
        </Command>
      </PopoverContent>
    </Popover>
  );
}
