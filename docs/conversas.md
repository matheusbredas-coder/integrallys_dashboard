# Conversas — the clinic's WhatsApp inside the CRM

`/conversas` lets the team read and answer leads from the CRM while the conversation really
happens on the clinic's WhatsApp (Evolution API v2.3.7, instance `Integrallys`). Text, photos,
videos, files and voice notes go both ways.

## Where the messages come from

**Evolution is the source of truth.** It already stores every message the clinic's number sends or
receives — the bot's, the ones typed on the phone, the CRM's. The CRM keeps no copy:

| what | how |
|---|---|
| chat list | `POST /chat/findChats`: the whole ~1.2k chats (~1.4MB, ~1s) at most every 2 min per server instance; in between only the 30 most recently updated (`take: 30`, ~35KB, ~0.2s), patched over it |
| one conversation | `POST /chat/findMessages` per JID, 50 per page, merged |
| photo / audio / file | `POST /chat/getBase64FromMediaMessage`, streamed by `/api/whatsapp/media/[id]` |
| send text | `POST /message/sendText` |
| send photo / video / file | browser → Storage bucket `whatsapp-uploads` (signed upload URL) → `POST /message/sendMedia` with a 1h signed URL |
| send voice note | same upload, then `POST /message/sendWhatsAppAudio` (Evolution re-encodes to ogg/opus) — recorded in the CRM, or any attached audio file (mp3, m4a, wav…) |

The page polls ONE route, `/api/whatsapp/poll`, every 3s (nothing while the tab is hidden): the
list plus the newest page of the open chat. The page sends the versions it already holds
(`?list=`, `?thread=`, a hash); anything unchanged comes back as its version alone, so a quiet
poll is a few bytes. `bot_leads` (who is a first-time writer) is cached 30s, form leads and
patients 60s. A new message shows up within ~3–6s. Older pages load through
`/api/whatsapp/thread?page=`.

Why it's built this cheap (measured 2026-10-30): the first version pulled the full 1.4MB chat
list every 4s and `bot_leads` every 4s — one tab open all day was ~550k Vercel requests, ~4h of
CPU and ~9GB of Supabase egress a month, at or over the free plans' caps (going over pauses the
whole CRM, lead intake included), plus a steady load on the VPS the bot shares. No Supabase Realtime — `bot_lead_messages` is readable with the public anon key, so a
browser subscription would expose conversations.

**One person, two JIDs.** WhatsApp files most of what a lead sends (and what staff type on the
phone) under `<lid>@lid`, and API sends under `<phone>@s.whatsapp.net`. The lid chat reveals her
number only through a message's `key.remoteJidAlt`. `chat-index.ts` joins the two from the chat
list; when the lid chat's last message lacks the alt, `data.ts` finds the lid through
`findMessages where key.remoteJidAlt = <phone>`. Numbers are matched by area code + last 8 digits
(`phone.ts`), which survives the missing 9th digit and every formatting in the DB.

## Who is in the list

`contacts.ts`: every `form_leads` row (Meta form, site quiz, WhatsApp ad), plus first-time
writers — a `bot_leads` row from the last 30 days that is not a confirmation target
(`origin = 'confirmation'`) and not a Gestek patient (`clientes_view.telefone`). Patients,
suppliers and staff stay out. `CONVERSAS_ALWAYS_SHOW` (comma-separated) adds numbers by hand, for
testing. The routes and actions refuse any number not in the list.

## Voice notes

Like WhatsApp (`composer.tsx`, `use-voice-recorder.ts`, `voice-note.tsx`):
- **Tap the mic**: records hands-free — bin, live bars, pause (stop and listen first), send.
- **Hold the mic**: records while held; let go sends, slide left cancels. The mic button stays the
  same DOM node idle and held, or a phone loses the finger mid-gesture. Under 1s held is dropped.
  Slide rules (2026-11-09): cancel at 30% of the row (min 80px); the button follows the finger and
  the hint never fades below 35%; letting go past HALF that distance cancels (it used to send what
  she was throwing away); the phone stealing the gesture (`pointercancel`/lost capture) after 20px
  of slide cancels, before that it switches to hands-free. Pointer captured on the button.
- **Attach an audio file**: goes as a voice note too (any caption follows as its own text), converted
  to WAV like a recording.
- **Playing**: one at a time, bars fill as it plays (tap/drag to jump), 1× / 1.5× / 2×. The bars are
  WhatsApp's own `audioMessage.waveform` (64 bytes, base64) when the phone sent one, otherwise made
  up from the message id. Safari gets `?audio=1` (mp4) since it can't play ogg/opus.

The mic is opened RAW (`echoCancellation`/`noiseSuppression`/`autoGainControl` all false) at 128 kbps:
with the browser's call-style cleanup on, the first live note had the gaps between words gated to
digital silence and sounded processed. Evolution's re-encode was checked and is transparent (same
loudness, opus 48 kHz ~97 kbps).

**Everything goes to Evolution as WAV** (`voice-wav.ts` + `wav.ts`, 2026-11-09): the browser decodes
its own recording, mixes to mono at 24 kHz, applies ONE fixed gain (loudest point → 0.9, at most ×16)
and writes 16-bit WAV (~2.9 MB/min). Why: iPhone Safari records *fragmented* MP4 and Evolution's
converter keeps only the first fragment — every iPhone note before this arrived as exactly 0.994s
(WhatsApp showed `0:00`) while the upload was 14–15s. Chrome's webm arrived whole but quiet (raw mic,
peaks around -30 dB). If decoding fails the original file goes, so a note is never lost.
Checked 2026-11-09: the 3 cut iPhone uploads convert in WebKit to their full length; a WAV sent to
the test number came back from WhatsApp at full length with `seconds` filled in.

**Ticks**: a message of ours with no status in Evolution shows ONE tick, not the clock. API sends
get no SERVER_ACK stored and DELIVERY_ACK can take minutes; the clock is only for the greyed-out
bubble still on its way.

## The bot

`/conversas` has no bot switch (Matheus removed it on 2026-10-30). Sending from the CRM doesn't
touch `bot_leads`; when the echo of a CRM send arrives, the bot treats it like a reply typed on
the phone and goes quiet for 24h (`applyHumanTakeover`). The bot as a whole is turned on and off
by the switch at the top of `/marketing` (`app_settings.bot_enabled`); off still sends the
day-before appointment confirmations.

## Mensagens prontas

The right-hand column. Click a message and it goes into the text box (`{saudacao}` and `{nome}`
filled in, `quick-replies.ts`); staff still press send. The pencil turns the same column into an
editor: rename/delete categories, rewrite/delete messages, add either; each field saves on blur.
Stored in `quick_reply_categories` / `quick_replies` (migration 032). Before 032 is applied the
column shows the built-in list read-only.

## Deploy checklist

1. Apply `db/migrations/031_whatsapp_uploads_bucket.sql` (without it, text works and every
   attachment fails with "Bucket not found").
2. Apply `db/migrations/032_quick_replies.sql` (without it, "Mensagens prontas" is read-only).
3. Deploy the CRM. No new env vars are required (it reuses `EVOLUTION_*`).

## Not done (on purpose)

No "mark as read" on the phone (the bot uses *unread* as a signal to staff), no groups, no
reactions / edits / deletes, no push notifications.
