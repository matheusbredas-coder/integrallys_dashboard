-- 032: the "Mensagens prontas" column on /conversas, editable by staff.
--
-- Categories and the messages inside them. Two tables, not one, so a category
-- can exist before it has a message (staff create the category, then fill it).
-- Deleting a category deletes its messages.
--
-- Bodies may carry placeholders the app fills in before the text reaches the box:
-- {saudacao} (Bom dia / Boa tarde / Boa noite) and {nome} (her first name); "___"
-- is left for staff to fill by hand. See src/features/whatsapp-chat/quick-replies.ts.
--
-- Only the server (service role) reads and writes these; RLS on with no policies
-- keeps the public anon key out.

create table if not exists public.quick_reply_categories (
  id         uuid primary key default gen_random_uuid(),
  title      text not null,
  position   integer not null default 0,
  created_at timestamptz not null default now()
);

create table if not exists public.quick_replies (
  id          uuid primary key default gen_random_uuid(),
  category_id uuid not null references public.quick_reply_categories(id) on delete cascade,
  body        text not null,
  position    integer not null default 0,
  created_at  timestamptz not null default now()
);

create index if not exists quick_replies_category_idx on public.quick_replies (category_id, position);

alter table public.quick_reply_categories enable row level security;
alter table public.quick_replies enable row level security;
grant select, insert, update, delete on public.quick_reply_categories, public.quick_replies to service_role;

-- Start from the list the CRM shipped with (only on a fresh, empty table).
do $$
declare c uuid;
begin
  if exists (select 1 from public.quick_reply_categories) then return; end if;

  insert into public.quick_reply_categories (title, position) values ('Primeiro contato', 1) returning id into c;
  insert into public.quick_replies (category_id, body, position) values
    (c, '{saudacao}, {nome}! Sou a Gabriela da Clínica Integrallys. Posso te explicar como funciona a avaliação?', 1),
    (c, '{saudacao}, {nome}! Tentei te ligar agora, mas não consegui falar com você. Qual o melhor horário para eu te ligar?', 2);

  insert into public.quick_reply_categories (title, position) values ('Valores', 2) returning id into c;
  insert into public.quick_replies (category_id, body, position) values
    (c, 'Nossa promoção do botox é 4 por 2: você aplica em 4 regiões e paga só 2. O valor é de 10x de R$94,90 no cartão ou R$899,00 no pix.', 1);

  insert into public.quick_reply_categories (title, position) values ('Agendar', 3) returning id into c;
  insert into public.quick_replies (category_id, body, position) values
    (c, 'Vamos agendar a sua avaliação? Qual dia e período ficam melhor para você?', 1),
    (c, 'Tenho este horário disponível: ___ às ___. Posso reservar para você?', 2),
    (c, 'Pronto, sua avaliação ficou agendada para ___ às ___. Te esperamos aqui na clínica!', 3);

  insert into public.quick_reply_categories (title, position) values ('Endereço', 4) returning id into c;
  insert into public.quick_replies (category_id, body, position) values
    (c, 'Nosso endereço é R. Prof. Telmo de Souza Torres, 255 - Sl 206 - Praia da Costa, Vila Velha.', 1);
end $$;
