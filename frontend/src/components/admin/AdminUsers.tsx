import { useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { KeyRound, Trash2, UserPlus } from "lucide-react";
import { apiDelete, apiGet, apiPost } from "@/lib/api";
import { EMAIL_DOMAIN, errorMessage, type AdminUserCreate, type Message, type UserOut } from "@/lib/types";
import { Label } from "@/components/ui/label";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";

function NewUserDialog() {
  const qc = useQueryClient();
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [pin, setPin] = useState("");

  const create = useMutation({
    mutationFn: (body: AdminUserCreate) => apiPost<UserOut>("/admin/users", body),
    onSuccess: (u) => {
      toast.success(`Usuário ${u.name} criado. Informe a senha a ele pessoalmente.`);
      qc.invalidateQueries({ queryKey: ["admin-users"] });
      setOpen(false);
      setName("");
      setEmail("");
      setPin("");
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const ok = name.trim().length >= 3 && email.trim().toLowerCase().endsWith(EMAIL_DOMAIN) && /^\d{4}$/.test(pin);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger render={<Button data-testid="admin-new-user-button" />}>
        <UserPlus className="size-4" /> Novo usuário
      </DialogTrigger>
      <DialogContent data-testid="admin-new-user-dialog">
        <DialogHeader>
          <DialogTitle>Novo usuário</DialogTitle>
          <DialogDescription>
            Professor, supervisor ou direção. A conta fica pronta para uso. A pessoa recebe um e-mail de boas-vindas, que não traz a senha.
          </DialogDescription>
        </DialogHeader>
        <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); create.mutate({ name, email, pin }); }}>
          <div className="space-y-1.5">
            <Label htmlFor="nu-name">Nome completo</Label>
            <Input id="nu-name" value={name} onChange={(e) => setName(e.target.value)} data-testid="admin-new-user-name-input" />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="nu-email">E-mail institucional</Label>
            <Input id="nu-email" type="email" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={`nome${EMAIL_DOMAIN}`} data-testid="admin-new-user-email-input" />
            {email && !email.trim().toLowerCase().endsWith(EMAIL_DOMAIN) && <p className="text-xs text-destructive">O e-mail deve terminar com {EMAIL_DOMAIN}</p>}
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="nu-pin">Senha de 4 números</Label>
            <Input id="nu-pin" inputMode="numeric" maxLength={4} value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} className="font-mono tracking-[0.5em] w-32" data-testid="admin-new-user-pin-input" />
          </div>
          <DialogFooter>
            <Button type="submit" disabled={!ok || create.isPending} data-testid="admin-new-user-submit">
              {create.isPending ? "Criando..." : "Criar usuário"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}

export default function AdminUsers() {
  const qc = useQueryClient();
  const [q, setQ] = useState("");
  const users = useQuery({ queryKey: ["admin-users"], queryFn: () => apiGet<UserOut[]>("/admin/users") });

  const onDone = (r: Message) => {
    toast.success(r.message);
    qc.invalidateQueries({ queryKey: ["admin-users"] });
    qc.invalidateQueries({ queryKey: ["admin-bookings"] });
  };
  const reset = useMutation({
    mutationFn: (id: string) => apiPost<Message>(`/admin/users/${id}/reset-pin`),
    onSuccess: onDone,
    onError: (e) => toast.error(errorMessage(e)),
  });
  const del = useMutation({
    mutationFn: (id: string) => apiDelete<Message>(`/admin/users/${id}`),
    onSuccess: onDone,
    onError: (e) => toast.error(errorMessage(e)),
  });

  const term = q.trim().toLowerCase();
  const rows = (users.data && !users.isError ? users.data : []).filter(
    (u) => !term || u.name.toLowerCase().includes(term) || u.email.includes(term),
  );

  return (
    <Card>
      <CardContent className="space-y-4">
        <div className="flex flex-col sm:flex-row gap-3 sm:items-center justify-between">
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar por nome ou e-mail" className="sm:max-w-sm" data-testid="admin-users-search" />
          <div className="flex items-center gap-3">
            <span className="text-sm text-muted-foreground" data-testid="admin-users-count">{users.data?.length ?? 0} usuários cadastrados</span>
            <NewUserDialog />
          </div>
        </div>
        <Table data-testid="admin-users-table">
          <TableHeader>
            <TableRow>
              <TableHead>Nome</TableHead>
              <TableHead>E-mail</TableHead>
              <TableHead>Senha</TableHead>
              <TableHead>Agend. futuros</TableHead>
              <TableHead className="text-right">Ações</TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            {users.isLoading && <TableRow><TableCell colSpan={5} className="text-muted-foreground">Carregando...</TableCell></TableRow>}
            {users.isError && <TableRow><TableCell colSpan={5} className="text-destructive">Não foi possível carregar.</TableCell></TableRow>}
            {!users.isLoading && !users.isError && rows.length === 0 && (
              <TableRow><TableCell colSpan={5} className="text-muted-foreground" data-testid="admin-users-empty">Nenhum usuário encontrado.</TableCell></TableRow>
            )}
            {rows.map((u) => (
              <TableRow key={u.id} data-testid={`admin-user-row-${u.id}`}>
                <TableCell className="font-medium">{u.name}</TableCell>
                <TableCell className="text-muted-foreground">{u.email}</TableCell>
                <TableCell>
                  {u.has_pin ? <Badge className="bg-green-100 text-green-800">Ativa</Badge> : <Badge variant="outline">Pendente</Badge>}
                </TableCell>
                <TableCell>{u.bookings_count}</TableCell>
                <TableCell className="text-right whitespace-nowrap">
                  <Button size="sm" variant="ghost" data-testid={`admin-user-reset-${u.id}`} disabled={reset.isPending}
                    onClick={() => window.confirm(`Redefinir a senha de ${u.name}?`) && reset.mutate(u.id)}>
                    <KeyRound className="size-4" /> Redefinir senha
                  </Button>
                  <Button size="sm" variant="ghost" className="text-destructive" data-testid={`admin-user-delete-${u.id}`} disabled={del.isPending}
                    onClick={() => window.confirm(`Excluir ${u.name} e seus agendamentos futuros?`) && del.mutate(u.id)}>
                    <Trash2 className="size-4" /> Excluir
                  </Button>
                </TableCell>
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </CardContent>
    </Card>
  );
}
