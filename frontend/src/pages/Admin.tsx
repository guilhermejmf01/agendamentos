import { useState } from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { toast } from "sonner";
import { KeyRound, LogOut, ShieldCheck } from "lucide-react";
import { apiGet, apiPost } from "@/lib/api";
import { beginSession, endSession } from "@/lib/session";
import { errorMessage, formatCPF, type Message, type TechOut } from "@/lib/types";
import SiteHeader from "@/components/SiteHeader";
import AdminBookings from "@/components/admin/AdminBookings";
import AdminUsers from "@/components/admin/AdminUsers";
import AdminWeek from "@/components/admin/AdminWeek";
import AdminBatchBooking from "@/components/admin/AdminBatchBooking";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

const PW_RULE = /^(?=.*[A-Za-z])(?=.*\d).{8,}$/;

function LoginCard() {
  const [mode, setMode] = useState<"login" | "code" | "set">("login");
  const [cpf, setCpf] = useState("");
  const [password, setPassword] = useState("");
  const [code, setCode] = useState("");
  const [newPw, setNewPw] = useState("");
  const [newPw2, setNewPw2] = useState("");

  const login = useMutation({
    mutationFn: () => apiPost<TechOut>("/auth/login", { cpf, password }),
    onSuccess: () => {
      // Clear any cached data, then hard-reload so /auth/me is fetched with the new cookie.
      beginSession();
      window.location.assign("/admin");
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const reqCode = useMutation({
    mutationFn: () => apiPost<Message>("/auth/request-code", { cpf }),
    onSuccess: (r) => {
      toast.success(r.message);
      setMode("set");
    },
    onError: (e) => toast.error(errorMessage(e)),
  });
  const setPw = useMutation({
    mutationFn: () => apiPost<Message>("/auth/set-password", { cpf, code, password: newPw }),
    onSuccess: (r) => {
      toast.success(r.message);
      setMode("login");
      setCode("");
      setNewPw("");
      setNewPw2("");
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const cpfOk = cpf.replace(/\D/g, "").length === 11;

  return (
    <Card className="w-full max-w-md shadow-xl rise-in" data-testid="admin-login-card">
      <CardHeader>
        <span className="grid place-items-center size-11 rounded-xl bg-brand text-white mb-2"><ShieldCheck className="size-5" /></span>
        <CardTitle className="font-heading text-2xl">Área do Técnico</CardTitle>
        <CardDescription>Acesso restrito aos técnicos em informática (Heberte e Guilherme).</CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="space-y-1.5">
          <Label htmlFor="adm-cpf">CPF</Label>
          <Input id="adm-cpf" inputMode="numeric" data-testid="admin-cpf-input" value={cpf} onChange={(e) => setCpf(formatCPF(e.target.value))} placeholder="000.000.000-00" className="font-mono" />
        </div>

        {mode === "login" && (
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); login.mutate(); }}>
            <div className="space-y-1.5">
              <Label htmlFor="adm-pw">Senha</Label>
              <Input id="adm-pw" type="password" data-testid="admin-password-input" value={password} onChange={(e) => setPassword(e.target.value)} />
            </div>
            <Button type="submit" className="w-full h-10" disabled={!cpfOk || !password || login.isPending} data-testid="admin-login-button">
              {login.isPending ? "Entrando..." : "Entrar"}
            </Button>
            <button type="button" className="text-sm text-primary hover:underline" onClick={() => setMode("code")} data-testid="admin-first-access-link">
              Primeiro acesso ou esqueci a senha
            </button>
          </form>
        )}

        {mode === "code" && (
          <div className="space-y-3">
            <p className="text-sm text-muted-foreground">Enviaremos um código para o e-mail cadastrado deste CPF.</p>
            <div className="flex gap-2">
              <Button variant="outline" onClick={() => setMode("login")} data-testid="admin-back-to-login-button">Voltar</Button>
              <Button className="flex-1" disabled={!cpfOk || reqCode.isPending} onClick={() => reqCode.mutate()} data-testid="admin-send-code-button">
                <KeyRound className="size-4" /> {reqCode.isPending ? "Enviando..." : "Enviar código"}
              </Button>
            </div>
          </div>
        )}

        {mode === "set" && (
          <form className="space-y-4" onSubmit={(e) => { e.preventDefault(); setPw.mutate(); }}>
            <div className="space-y-1.5">
              <Label htmlFor="adm-code">Código recebido por e-mail</Label>
              <Input id="adm-code" inputMode="numeric" maxLength={6} data-testid="admin-code-input" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className="font-mono tracking-[0.4em]" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="adm-newpw">Nova senha</Label>
              <Input id="adm-newpw" type="password" data-testid="admin-new-password-input" value={newPw} onChange={(e) => setNewPw(e.target.value)} />
              <p className={`text-xs ${newPw && !PW_RULE.test(newPw) ? "text-destructive" : "text-muted-foreground"}`}>
                Mínimo de 8 caracteres, com letras e números.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="adm-newpw2">Confirme a nova senha</Label>
              <Input id="adm-newpw2" type="password" data-testid="admin-new-password-confirm-input" value={newPw2} onChange={(e) => setNewPw2(e.target.value)} />
            </div>
            <div className="flex gap-2">
              <Button type="button" variant="outline" onClick={() => setMode("login")}>Voltar</Button>
              <Button type="submit" className="flex-1" disabled={code.length !== 6 || !PW_RULE.test(newPw) || newPw !== newPw2 || setPw.isPending} data-testid="admin-save-password-button">
                {setPw.isPending ? "Salvando..." : "Cadastrar senha"}
              </Button>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}

export default function Admin() {
  const me = useQuery({ queryKey: ["me"], queryFn: () => apiGet<TechOut>("/auth/me"), retry: false });
  const tech = me.data && !me.isError ? me.data : null;

  return (
    <div className="min-h-screen">
      <SiteHeader
        right={
          tech ? (
            <div className="flex items-center gap-3">
              <span className="hidden sm:block text-sm text-sky-100" data-testid="admin-logged-name">Técnico: {tech.name}</span>
              <Button variant="secondary" size="sm" onClick={() => endSession("/admin")} data-testid="admin-logout-button">
                <LogOut className="size-4" /> Sair
              </Button>
            </div>
          ) : undefined
        }
      />
      {!tech ? (
        <main className="max-w-7xl mx-auto px-4 py-16 flex justify-center">
          {me.isLoading ? <div className="h-72 w-full max-w-md rounded-xl bg-muted animate-pulse" /> : <LoginCard />}
        </main>
      ) : (
        <main className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-8 space-y-6">
          <div>
            <h1 className="font-heading text-3xl font-bold tracking-tight" data-testid="admin-dashboard-title">Painel de gerenciamento</h1>
            <p className="text-muted-foreground">Gerencie agendamentos e usuários cadastrados.</p>
          </div>
          <Tabs defaultValue="bookings" className="gap-6">
            <TabsList data-testid="admin-tabs">
              <TabsTrigger value="bookings" data-testid="admin-tab-bookings">Agendamentos</TabsTrigger>
              <TabsTrigger value="batch" data-testid="admin-tab-batch">Agendar vários horários</TabsTrigger>
              <TabsTrigger value="week" data-testid="admin-tab-week">Visão da semana</TabsTrigger>
              <TabsTrigger value="users" data-testid="admin-tab-users">Usuários</TabsTrigger>
            </TabsList>
            <TabsContent value="bookings"><AdminBookings /></TabsContent>
            <TabsContent value="batch"><AdminBatchBooking /></TabsContent>
            <TabsContent value="week"><AdminWeek /></TabsContent>
            <TabsContent value="users"><AdminUsers /></TabsContent>
          </Tabs>
        </main>
      )}
    </div>
  );
}
