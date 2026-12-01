// The live line between a person's phone and PC (Supabase Realtime broadcast): messages pass through, nothing is kept.
import { RealtimeClient, type RealtimeChannel } from "@supabase/supabase-js";
import { cardTopic } from "@/app/actions/card-topic";

export type Line = { send: (event: string, payload: Record<string, unknown>) => void; close: () => void };

/** Opens the person's line; null when they have none. `on` gets every message of the other devices. */
export async function openLine(on: (event: string, payload: Record<string, unknown>) => void): Promise<Line | null> {
  const topic = await cardTopic();
  if (!topic) return null;
  const client = new RealtimeClient(`${process.env.NEXT_PUBLIC_SUPABASE_URL!.replace(/^http/, "ws")}/realtime/v1`, {
    params: { apikey: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY! },
    worker: true, // the line stays open in a background tab
  });
  let channel: RealtimeChannel | null = null;
  let closed = false;
  let ready = false;
  const join = () => {
    if (closed) return;
    ready = false;
    channel = client.channel(topic, { config: { broadcast: { self: false } } });
    for (const event of ["card", "got"]) channel.on("broadcast", { event }, (m) => on(event, (m.payload ?? {}) as Record<string, unknown>));
    channel.subscribe((status) => {
      if (status === "SUBSCRIBED") ready = true;
      else if (status === "CHANNEL_ERROR" || status === "TIMED_OUT" || status === "CLOSED") {
        ready = false;
        if (!closed) {
          const old = channel;
          channel = null;
          if (old) void client.removeChannel(old);
          setTimeout(join, 4000);
        }
      }
    });
  };
  join();
  return {
    send: (event, payload) => {
      if (ready) void channel?.send({ type: "broadcast", event, payload });
    },
    close: () => {
      closed = true;
      if (channel) void client.removeChannel(channel);
      void client.disconnect();
    },
  };
}
