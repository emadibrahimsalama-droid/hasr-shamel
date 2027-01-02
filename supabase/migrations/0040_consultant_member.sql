-- 0040: a consultant account is created as a consultant, never as a member
--
-- `admin_create_member` was written when there were two working roles, and it
-- folded anything that was not «manager» into «member»:
--
--     v_role text := case when p_role = 'manager' then 'manager' else 'member' end;
--
-- So a caller that asked for «consultant» got a member back — with the company's
-- projects, the warehouse and the cost screens in reach — and nothing said so.
-- That is the one outcome this section must never produce, so the function now
-- takes the three roles it is allowed to create, refuses anything else out loud,
-- and returns the role it actually wrote.
--
-- «owner» is deliberately not creatable: the owner is the account that owns the
-- company, and a second one is not made from this panel.

drop function if exists public.admin_create_member(text, text, text, text);

create or replace function public.admin_create_member(
    p_username text,
    p_password text,
    p_job text default 'engineer',
    p_role text default 'member'
)
returns jsonb
language plpgsql
security definer
set search_path = public, auth, extensions
as $$
declare
    v_org uuid;
    v_username text := lower(btrim(coalesce(p_username, '')));
    v_email text;
    v_job text := case when p_job = 'storekeeper' then 'storekeeper' else 'engineer' end;
    v_role text;
    v_id uuid := gen_random_uuid();
begin
    if p_role not in ('member', 'manager', 'consultant') then
        raise exception 'الصلاحية لازم تكون عضو أو مدير أو استشاري' using errcode = '22023';
    end if;
    v_role := p_role;
    v_org := public.admin_guard(null);
    if not public.username_ok(v_username) then
        raise exception 'اسم المستخدم من 3 لـ20 حرف إنجليزي أو أرقام أو . _ -' using errcode = '22023';
    end if;
    if length(coalesce(p_password, '')) < 6 then
        raise exception 'كلمة السر لازم 6 حروف أو أرقام على الأقل' using errcode = '22023';
    end if;
    v_email := public.username_email(v_username);
    if exists (select 1 from auth.users u where lower(u.email) = v_email) then
        raise exception 'اسم المستخدم ده محجوز، اختار غيره' using errcode = '23505';
    end if;
    if exists (select 1 from public.profiles p where lower(p.username) = v_username) then
        raise exception 'اسم المستخدم ده محجوز، اختار غيره' using errcode = '23505';
    end if;

    insert into auth.users (
        instance_id, id, aud, role, email, encrypted_password,
        email_confirmed_at, created_at, updated_at,
        raw_app_meta_data, raw_user_meta_data,
        confirmation_token, recovery_token, email_change_token_new, email_change
    ) values (
        '00000000-0000-0000-0000-000000000000', v_id, 'authenticated', 'authenticated', v_email,
        crypt(p_password, gen_salt('bf')), now(), now(), now(),
        jsonb_build_object('provider', 'email', 'providers', jsonb_build_array('email')),
        jsonb_build_object('username', v_username),
        '', '', '', ''
    );

    insert into auth.identities (id, user_id, provider_id, identity_data, provider, last_sign_in_at, created_at, updated_at)
    values (
        v_id, v_id, v_id::text,
        jsonb_build_object('sub', v_id::text, 'email', v_email, 'email_verified', true),
        'email', now(), now(), now()
    );

    -- the signup trigger has already put a plain member row in place; this is
    -- the line that makes the account what the owner asked for
    insert into public.memberships (org_id, user_id, role, job)
    values (v_org, v_id, v_role, v_job)
    on conflict (org_id, user_id) do update set job = excluded.job, role = excluded.role;

    update public.profiles p set username = v_username where p.id = v_id;

    -- the row is read back: what the caller is told is what the database holds
    select m.role into v_role from public.memberships m
    where m.org_id = v_org and m.user_id = v_id;

    return jsonb_build_object('user_id', v_id, 'username', v_username, 'email', v_email, 'job', v_job, 'role', v_role);
end;
$$;

revoke all on function public.admin_create_member(text, text, text, text) from anon;
grant execute on function public.admin_create_member(text, text, text, text) to authenticated;

-- an existing account that becomes a consultant keeps nothing of the work: the
-- row is the role, and `is_org_member()` already answers false for it. This is
-- the same check the invitation path makes, so the two paths cannot drift.
create or replace function public.admin_set_member_role(p_user_id uuid, p_role text)
returns jsonb
language plpgsql
security definer
set search_path = public
as $$
declare
    v_org uuid;
    v_owns integer;
    v_role text;
begin
    if p_role not in ('manager', 'member', 'consultant') then
        raise exception 'الصلاحية لازم تكون عضو أو مدير أو استشاري' using errcode = '22023';
    end if;
    v_org := public.admin_guard(p_user_id);
    if p_role = 'consultant' then
        select count(*) into v_owns from public.projects p
        where p.owner_id = p_user_id and p.deleted_at is null;
        if v_owns > 0 then
            raise exception 'الحساب ده عنده مشاريع في الشركة؛ انقلها أو امسحها الأول قبل ما يبقى استشاري.' using errcode = '22023';
        end if;
    end if;
    update public.memberships m
    set role = p_role
    where m.org_id = v_org and m.user_id = p_user_id and m.role <> 'owner';
    select m.role into v_role from public.memberships m
    where m.org_id = v_org and m.user_id = p_user_id;
    return jsonb_build_object('ok', true, 'role', v_role);
end;
$$;

revoke all on function public.admin_set_member_role(uuid, text) from anon;
grant execute on function public.admin_set_member_role(uuid, text) to authenticated;
