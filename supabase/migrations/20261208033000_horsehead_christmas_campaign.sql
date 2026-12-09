-- Standalone, no changes to lodging, checkout, taxes, payments or host fees.
create table public.horsehead_christmas_campaign (
  slug text primary key check (slug = 'horsehead-toys-for-tots'),
  visibility text not null default 'draft' check (visibility in ('draft','public','archived')),
  title text not null, story text not null, prize text not null,
  wrap_details text not null, beneficiary text not null,
  starts_at timestamptz not null, ends_at timestamptz not null,
  drawing_date date not null, deadline_approved boolean not null default false,
  donation_url text not null default 'https://www.toysfortots.org/Support%20Us/',
  logo_path text, photo_ids uuid[] not null default '{}', photo_paths text[] not null default '{}',
  free_approved boolean not null default false, rules text not null default '',
  rules_version integer not null default 1,
  result_update text not null default '', fundraising_update text not null default '',
  reported_donation_cents bigint check (reported_donation_cents between 0 and 100000000000),
  reported_gifts integer check (reported_gifts >= 0),
  updated_at timestamptz not null default now(), updated_by uuid,
  check (cardinality(photo_ids)=cardinality(photo_paths) and cardinality(photo_ids)<=8),
  check (starts_at < ends_at),
  check (drawing_date >= (ends_at at time zone 'America/Chicago')::date),
  check (not free_approved or (deadline_approved and length(trim(rules)) >= 100))
);
create table public.horsehead_christmas_entries (
  id uuid primary key default gen_random_uuid(),
  campaign_slug text not null references public.horsehead_christmas_campaign(slug),
  email_normalized text not null,
  rules_version integer not null, entered_at timestamptz not null default clock_timestamp(),
  unique (campaign_slug,email_normalized)
);
alter table public.horsehead_christmas_campaign enable row level security;
alter table public.horsehead_christmas_entries enable row level security;
revoke all on public.horsehead_christmas_campaign, public.horsehead_christmas_entries from public, anon, authenticated;
grant select,insert,update on public.horsehead_christmas_campaign to service_role;
grant select,insert on public.horsehead_christmas_entries to service_role;
-- The organizer-supplied flyer is the initial approved campaign media.
-- Informational launch only: no paid/free entries or payment routes enabled.
insert into public.horsehead_christmas_campaign(slug,visibility,title,story,prize,wrap_details,beneficiary,starts_at,ends_at,drawing_date)
values ('horsehead-toys-for-tots','public','Christmas Cabin Raffle & Gift Wrap Drive',
'It’s the season of giving! Horsehead Lake Lodge & Event Center is excited to once again host our annual Toys for Tots Fundraiser & Gift Wrap Supply Drive. We’re asking our community to come together this Christmas to bring a little extra joy to children and families right here in our area.

Our goal is to help parents create that special Christmas morning experience, from wrapping gifts and placing them under the tree to watching their little ones open them. Because every child deserves a little Christmas magic, and every parent deserves the joy of giving it to them.',
'The advertised prize is a two-night cabin stay at Horsehead Lake Lodge. The organizer states that 100% of raffle proceeds will go to Toys for Tots. Participants must be 18 or older. Specific cabin and redemption terms are subject to organizer confirmation. Online ticket sales are not currently available here.',
'We’re collecting wrapping paper, gift bags and tissue paper, tape, bows and ribbon, and gift tags. Drop supplies directly at Horsehead Lake Lodge & Event Center. If you can’t make it to the lodge, message the lodge to arrange a time to meet in town.

Confirmed additional drop-off locations:
Keeling Auto Sales — 1613 W Main St
Studio 138 — 138 W Main St

Additional locations will be shared when confirmed by the lodge.',
'According to the lodge, the local Toys for Tots program serves families throughout Johnson and Newton Counties, helping provide Christmas gifts for children who might otherwise go without. Donated toys must be new and unwrapped. During local distribution, parents select toys for their children. The gift wrap drive helps those parents take home the supplies they need to wrap their children’s gifts.

Direct donations through the official Toys for Tots website are separate from raffle entries; they do not confer any chance of winning.',
'2026-12-07 00:00:00 America/Chicago','2026-12-14 00:00:00 America/Chicago','2026-12-14');

-- Email verification is independent of platform accounts. The server sends a
-- short-lived code; only a keyed digest is stored. No donation information.
create table public.horsehead_christmas_challenges (
  email_normalized text primary key, code_digest text not null,
  ip_digest text not null, rules_version integer not null,
  requested_at timestamptz not null, expires_at timestamptz not null,
  attempts integer not null default 0 check (attempts between 0 and 5)
);
create index horsehead_challenge_ip_time on public.horsehead_christmas_challenges(ip_digest,requested_at);
alter table public.horsehead_christmas_challenges enable row level security;
revoke all on public.horsehead_christmas_challenges from public, anon, authenticated;
grant select,insert,update,delete on public.horsehead_christmas_challenges to service_role;

create function public.horsehead_issue_free_code(p_email text,p_digest text,p_ip_digest text,p_rules_version integer)
returns text language plpgsql security invoker set search_path='' as $$
declare c public.horsehead_christmas_campaign%rowtype; t timestamptz;
begin
  select * into c from public.horsehead_christmas_campaign where slug='horsehead-toys-for-tots' for update;
  t:=clock_timestamp();
  if not found or c.visibility <> 'public' or not c.free_approved or not c.deadline_approved or t<c.starts_at or t>=c.ends_at then return 'closed'; end if;
  if p_rules_version is distinct from c.rules_version then return 'rules_changed'; end if;
  if p_email is null or length(p_email) not between 3 and 254 or p_digest is null or length(p_digest)<>64 or p_ip_digest is null or length(p_ip_digest)<>64 then return 'invalid'; end if;
  if exists(select 1 from public.horsehead_christmas_entries where campaign_slug=c.slug and email_normalized=p_email) then return 'sent'; end if;
  if exists(select 1 from public.horsehead_christmas_challenges where email_normalized=p_email and requested_at>t-interval '60 seconds') then return 'limited'; end if;
  if (select count(*) from public.horsehead_christmas_challenges where ip_digest=p_ip_digest and requested_at>t-interval '1 hour')>=8 or
     (select count(*) from public.horsehead_christmas_challenges where requested_at>t-interval '1 hour')>=250 then return 'limited'; end if;
  -- Expired codes are not retained indefinitely.
  delete from public.horsehead_christmas_challenges where requested_at<t-interval '1 day';
  insert into public.horsehead_christmas_challenges(email_normalized,code_digest,ip_digest,rules_version,requested_at,expires_at,attempts)
    values(p_email,p_digest,p_ip_digest,p_rules_version,t,least(c.ends_at,t+interval '10 minutes'),0)
    on conflict(email_normalized) do update set code_digest=excluded.code_digest,ip_digest=excluded.ip_digest,rules_version=excluded.rules_version,requested_at=excluded.requested_at,expires_at=excluded.expires_at,attempts=0;
  return 'issued';
end $$;
revoke all on function public.horsehead_issue_free_code(text,text,text,integer) from public, anon, authenticated;
grant execute on function public.horsehead_issue_free_code(text,text,text,integer) to service_role;

create function public.horsehead_accept_free_entry(p_email text,p_digest text,p_rules_version integer)
returns text language plpgsql security invoker set search_path='' as $$
declare c public.horsehead_christmas_campaign%rowtype; v public.horsehead_christmas_challenges%rowtype; inserted uuid;
begin
  select * into c from public.horsehead_christmas_campaign where slug='horsehead-toys-for-tots' for update;
  if not found or c.visibility <> 'public' or not c.free_approved or not c.deadline_approved
      or clock_timestamp() < c.starts_at or clock_timestamp() >= c.ends_at then return 'closed'; end if;
  if p_rules_version is distinct from c.rules_version then return 'rules_changed'; end if;
  select * into v from public.horsehead_christmas_challenges where email_normalized=p_email for update;
  if not found or v.expires_at<=clock_timestamp() or v.attempts>=5 or v.rules_version<>c.rules_version then return 'invalid_code'; end if;
  if p_digest is distinct from v.code_digest then
    update public.horsehead_christmas_challenges set attempts=attempts+1 where email_normalized=p_email;
    return 'invalid_code';
  end if;
  insert into public.horsehead_christmas_entries(campaign_slug,email_normalized,rules_version)
    values(c.slug,p_email,c.rules_version) on conflict do nothing returning id into inserted;
  delete from public.horsehead_christmas_challenges where email_normalized=p_email;
  return case when inserted is null then 'already_entered' else 'entered' end;
end $$;
revoke all on function public.horsehead_accept_free_entry(text,text,integer) from public, anon, authenticated;
grant execute on function public.horsehead_accept_free_entry(text,text,integer) to service_role;

-- A one-time, independently approved draw; every verified entry has equal odds.
alter table public.horsehead_christmas_campaign add column winner_entry_id uuid references public.horsehead_christmas_entries(id), add column drawn_at timestamptz;
create function public.horsehead_draw_free_winner() returns text language plpgsql security invoker set search_path='' as $$
declare c public.horsehead_christmas_campaign%rowtype; selected uuid;
begin
  select * into c from public.horsehead_christmas_campaign where slug='horsehead-toys-for-tots' for update;
  if not found or c.visibility <> 'public' or not c.free_approved or not c.deadline_approved or clock_timestamp()<c.ends_at or (clock_timestamp() at time zone 'America/Chicago')::date<c.drawing_date then return 'not_ready'; end if;
  if c.winner_entry_id is not null then return 'already_drawn'; end if;
  select id into selected from public.horsehead_christmas_entries where campaign_slug=c.slug order by gen_random_uuid() limit 1;
  if selected is null then return 'no_entries'; end if;
  update public.horsehead_christmas_campaign set winner_entry_id=selected,drawn_at=clock_timestamp(),updated_at=clock_timestamp() where slug=c.slug;
  return 'drawn';
end $$;
revoke all on function public.horsehead_draw_free_winner() from public, anon, authenticated;
grant execute on function public.horsehead_draw_free_winner() to service_role;

-- Do not let an admin change the terms or entry window retroactively.
create function public.horsehead_freeze_campaign_terms() returns trigger language plpgsql security invoker set search_path='' as $$
begin
  if old.winner_entry_id is not null and (new.winner_entry_id,new.drawn_at) is distinct from (old.winner_entry_id,old.drawn_at) then raise exception 'The drawing result is locked'; end if;
  if exists(select 1 from public.horsehead_christmas_entries where campaign_slug=old.slug) and
     (new.rules,new.rules_version,new.starts_at,new.ends_at,new.drawing_date,new.prize,new.deadline_approved)
       is distinct from (old.rules,old.rules_version,old.starts_at,old.ends_at,old.drawing_date,old.prize,old.deadline_approved)
  then raise exception 'Campaign terms and dates are locked after the first entry'; end if;
  return new;
end $$;
revoke all on function public.horsehead_freeze_campaign_terms() from public, anon, authenticated;
create trigger horsehead_freeze_campaign_terms before update on public.horsehead_christmas_campaign
for each row execute function public.horsehead_freeze_campaign_terms();
