import { useEffect, useState } from "react";
import { toast } from "sonner";
import { api } from "@/api";
import { useExternalWallet } from "@/components/app/ConnectWallet";
import { shortAddress } from "@/wallet/external";

type Msg = { id: string; milestoneId: string; fromWallet: string; body: string; createdAt: string };

export function ContractThread({ milestoneId }: { milestoneId: string }) {
  const w = useExternalWallet();
  const [messages, setMessages] = useState<Msg[]>([]);
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async () => {
    try {
      setMessages(await api.listMessages(milestoneId));
    } catch {
      /* keep existing */
    }
  };

  useEffect(() => {
    void load();
    const t = setInterval(() => void load(), 5000);
    return () => clearInterval(t);
  }, [milestoneId]);

  return (
    <div className="rounded-[var(--radius-card)] border bg-surface p-4">
      <h2 className="text-xl">Messages</h2>
      <p className="mt-1 text-xs text-muted-foreground">A simple thread for this milestone. It polls every 5 seconds — not a live chat.</p>
      <ul className="mt-3 grid max-h-64 gap-2 overflow-y-auto">
        {messages.length === 0 && <li className="text-sm text-muted-foreground">No messages yet.</li>}
        {messages.map((m) => (
          <li key={m.id} className="rounded-[var(--radius-input)] border p-2 text-sm">
            <p className="font-mono text-[0.68rem] text-muted-foreground">{shortAddress(m.fromWallet)} · {m.createdAt.slice(0, 16).replace("T", " ")}</p>
            <p className="mt-1 whitespace-pre-wrap break-words">{m.body}</p>
          </li>
        ))}
      </ul>
      <form
        className="mt-3 grid gap-2"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!w.address || !body.trim()) return;
          setBusy(true);
          try {
            await api.postMessage({ milestoneId, fromWallet: w.address, body: body.trim() });
            setBody("");
            await load();
          } catch (err) {
            toast.error((err as Error).message);
          } finally {
            setBusy(false);
          }
        }}
      >
        <textarea value={body} onChange={(e) => setBody(e.target.value)} maxLength={2000} placeholder={w.address ? "Write a message…" : "Connect a wallet (or Try demo) to send"} className="min-h-20 rounded-[var(--radius-input)] border bg-background p-3 text-sm" />
        <button disabled={busy || !w.address || !body.trim()} className="min-h-11 w-fit rounded-full border px-5 text-sm hover:border-ink disabled:opacity-40">{busy ? "Sending…" : "Send"}</button>
      </form>
    </div>
  );
}
