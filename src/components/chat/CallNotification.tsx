import { Phone, X } from "lucide-react";
import { Button } from "@/components/ui/button";

type CallNotificationProps = {
  call: {
    id: string;
    channelId: string | null;
    conversationId: string | null;
    channelName: string | null;
    callerName: string;
    callerId: string;
    startedAt: string;
  };
  onAccept: () => void;
  onReject: () => void;
  onIgnore: () => void;
};

export function CallNotification({ call, onAccept, onReject }: CallNotificationProps) {
  return (
    <div className="fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-sm">
      <div role="dialog" aria-modal="true" aria-labelledby="incoming-call-title" className="w-full max-w-sm rounded-3xl border border-orange-200 bg-background p-6 text-center shadow-2xl sm:p-8">
        <div className="mx-auto mb-4 flex size-16 items-center justify-center rounded-full bg-orange-500/10 text-orange-700"><Phone className="size-7" /></div>
        <p className="mb-1 text-xs font-semibold uppercase tracking-[0.18em] text-orange-700">Incoming one-to-one call</p>
        <h2 id="incoming-call-title" className="mb-2 text-2xl font-bold">{call.callerName}</h2>
        <p className="mb-5 text-sm text-muted-foreground">Direct voice call</p>
        <div className="grid grid-cols-2 gap-3">
          <Button type="button" variant="outline" onClick={onReject} className="h-12 rounded-full border-destructive/30 text-destructive"><X className="mr-2 size-4" /> Decline</Button>
          <Button type="button" onClick={onAccept} className="h-12 rounded-full bg-green-600 text-white hover:bg-green-700"><Phone className="mr-2 size-4" /> Answer</Button>
        </div>
      </div>
    </div>
  );
}
