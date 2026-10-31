-- 031: private bucket for files sent from the CRM chat (/conversas).
--
-- The browser uploads a photo, PDF or voice note straight here through a signed
-- upload URL (Server Actions cap bodies at 1MB and Vercel functions at ~4.5MB),
-- then the server hands Evolution a 1h signed URL to fetch it from. Private:
-- these are patients' before/after photos and documents. 50MB per file is the
-- Supabase free-plan ceiling.
insert into storage.buckets (id, name, public, file_size_limit)
values ('whatsapp-uploads', 'whatsapp-uploads', false, 52428800)
on conflict (id) do nothing;
