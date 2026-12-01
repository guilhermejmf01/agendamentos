import { useState } from "react";
import { useMutation } from "@tanstack/react-query";
import { toast } from "sonner";
import { KeyRound, MailCheck } from "lucide-react";
import { apiPost } from "@/lib/api";
import { EMAIL_DOMAIN, LAST_EMAIL_KEY, errorMessage, type Message } from "@/lib/types";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Button } from "@/components/ui/button";

export default function FirstAccess({ onDone }: { onDone?: () => void }) {
  const [step, setStep] = useState<1 | 2>(1);
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [pin, setPin] = useState("");
  const [pin2, setPin2] = useState("");

  const requestCode = useMutation({
    mutationFn: () => apiPost<Message>("/users/request-code", { name, email }),
    onSuccess: (r) => {
      toast.success(r.message);
      setStep(2);
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const setPinMut = useMutation({
    mutationFn: () => apiPost<Message>("/users/set-pin", { email, code, pin }),
    onSuccess: (r) => {
      toast.success(r.message);
      localStorage.setItem(LAST_EMAIL_KEY, email.trim().toLowerCase());
      setStep(1);
      setCode("");
      setPin("");
      setPin2("");
      onDone?.();
    },
    onError: (e) => toast.error(errorMessage(e)),
  });

  const emailOk = email.trim().toLowerCase().endsWith(EMAIL_DOMAIN);
  const pinOk = /^\d{4}$/.test(pin) && pin === pin2;

  return (
    <Card className="max-w-xl rise-in" data-testid="first-access-card">
      <CardHeader>
        <CardTitle className="font-heading text-2xl flex items-center gap-2">
          <KeyRound className="size-5 text-primary" /> Primeiro acesso / nova senha
        </CardTitle>
        <CardDescription>
          Crie sua senha de 4 números usando obrigatoriamente o e-mail institucional{" "}
          <strong className="text-foreground">{EMAIL_DOMAIN}</strong>. Esqueceu a senha? Repita este processo.
        </CardDescription>
      </CardHeader>
      <CardContent>
        {step === 1 ? (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              requestCode.mutate();
            }}
          >
            <div className="space-y-1.5">
              <Label htmlFor="fa-name">Nome completo</Label>
              <Input id="fa-name" data-testid="first-access-name-input" value={name} onChange={(e) => setName(e.target.value)} placeholder="Maria da Silva" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fa-email">E-mail institucional</Label>
              <Input id="fa-email" type="email" data-testid="first-access-email-input" value={email} onChange={(e) => setEmail(e.target.value)} placeholder={`nome${EMAIL_DOMAIN}`} />
              {email && !emailOk && (
                <p className="text-xs text-destructive" data-testid="first-access-email-error">
                  O e-mail deve terminar com {EMAIL_DOMAIN}
                </p>
              )}
            </div>
            <Button type="submit" className="w-full h-11" disabled={!emailOk || name.trim().length < 3 || requestCode.isPending} data-testid="first-access-send-code-button">
              <MailCheck className="size-4" /> {requestCode.isPending ? "Enviando..." : "Enviar código para meu e-mail"}
            </Button>
          </form>
        ) : (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              setPinMut.mutate();
            }}
          >
            <p className="text-sm text-muted-foreground" data-testid="first-access-code-sent-info">
              Enviamos um código de 6 dígitos para <strong className="text-foreground">{email}</strong>. Verifique sua caixa de entrada (e o spam).
            </p>
            <div className="space-y-1.5">
              <Label htmlFor="fa-code">Código de verificação</Label>
              <Input id="fa-code" inputMode="numeric" maxLength={6} data-testid="first-access-code-input" value={code} onChange={(e) => setCode(e.target.value.replace(/\D/g, ""))} className="font-mono tracking-[0.4em] text-lg" />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1.5">
                <Label htmlFor="fa-pin">Senha (4 números)</Label>
                <Input id="fa-pin" type="password" inputMode="numeric" maxLength={4} data-testid="first-access-pin-input" value={pin} onChange={(e) => setPin(e.target.value.replace(/\D/g, ""))} className="font-mono tracking-[0.5em]" />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="fa-pin2">Confirme a senha</Label>
                <Input id="fa-pin2" type="password" inputMode="numeric" maxLength={4} data-testid="first-access-pin-confirm-input" value={pin2} onChange={(e) => setPin2(e.target.value.replace(/\D/g, ""))} className="font-mono tracking-[0.5em]" />
              </div>
            </div>
            {pin2.length === 4 && pin !== pin2 && <p className="text-xs text-destructive">As senhas não coincidem</p>}
            <div className="flex gap-3">
              <Button type="button" variant="outline" onClick={() => setStep(1)} data-testid="first-access-back-button">Voltar</Button>
              <Button type="submit" className="flex-1 h-10" disabled={code.length !== 6 || !pinOk || setPinMut.isPending} data-testid="first-access-save-pin-button">
                {setPinMut.isPending ? "Salvando..." : "Criar minha senha"}
              </Button>
            </div>
          </form>
        )}
      </CardContent>
    </Card>
  );
}
