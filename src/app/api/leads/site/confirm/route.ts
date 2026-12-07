import { after } from "next/server";
import { allowedOrigin } from "@/features/form-leads/site-lead";
import { runQuizConfirm } from "@/features/quiz-confirm/server";

export const runtime = "nodejs";
export const maxDuration = 60;
export const dynamic = "force-dynamic";

/** She still has to press send once WhatsApp opens. Stays well inside maxDuration. */
const CHECK_AFTER_S = [8, 18, 32, 48];
const UUID = /^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/i;

/**
 * The site says "she tapped the WhatsApp button". Answers at once, then watches for her
 * message for under a minute. Whatever it misses, the daily /api/cron/capi picks up.
 *
 * Public like /api/leads/site, and harmless: a forged call only makes us look. The `Lead`
 * needs a real message in the clinic's WhatsApp.
 *
 * The body is JSON sent as text/plain: that skips the CORS preflight, which would not
 * survive the browser being sent to the background when WhatsApp opens.
 */
export async function POST(req: Request) {
  const origin = allowedOrigin(req.headers.get("origin"));
  if (!origin) return new Response(null, { status: 403 });
  const headers = { "Access-Control-Allow-Origin": origin, Vary: "Origin" };

  const id = await req.text().then((t) => (JSON.parse(t) as { id?: unknown }).id).catch(() => null);
  if (typeof id !== "string" || !UUID.test(id)) return new Response(null, { status: 400, headers });

  after(async () => {
    const start = Date.now();
    for (const second of CHECK_AFTER_S) {
      await new Promise((r) => setTimeout(r, Math.max(0, start + second * 1000 - Date.now())));
      try {
        const { pending, confirmed } = await runQuizConfirm(id);
        if (pending === 0 || confirmed > 0) return;
      } catch (err) {
        console.error(`[quiz-confirm] check failed for ${id}`, err);
      }
    }
  });
  return new Response(null, { status: 202, headers });
}
