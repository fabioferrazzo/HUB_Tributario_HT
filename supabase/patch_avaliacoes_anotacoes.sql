-- HUB Depto Tributário: Avaliações › Anotações da coordenação (04/12/2026)
-- O administrador anota recomendações a um colaborador durante o mês (texto, competência e colaborador),
-- consulta, edita, exclui e envia a anotação para as "Recomendações da coordenação" da avaliação
-- daquela competência, desde que o colaborador já a tenha salvo para a coordenação e ela ainda não
-- esteja finalizada (situação "Aguardando correção" ou "Em correção"). Enviar não muda a situação.
-- As anotações ficam guardadas por 90 dias, contados da criação, e depois são apagadas
-- (a limpeza roda sempre que a coordenação abre as anotações).
-- Depende do patch_avaliacoes_v4.sql. Rode no SQL Editor do Supabase (pode rodar mais de uma vez).

begin;

create table if not exists public.avd_anotacoes (
  id uuid primary key default gen_random_uuid(),
  colaborador_id uuid not null references public.profiles(id) on delete cascade,
  competencia text not null check (competencia ~ '^\d{4}-(0[1-9]|1[0-2])$'),
  texto text not null check (length(btrim(texto)) between 1 and 4000),
  criada_por uuid references public.profiles(id) on delete set null,
  criada_em timestamptz not null default now(),
  atualizada_em timestamptz not null default now(),
  enviada_em timestamptz,
  enviada_avaliacao uuid references public.avd_avaliacoes(id) on delete set null
);
create index if not exists avd_anotacoes_colab_idx on public.avd_anotacoes (colaborador_id, competencia);
create index if not exists avd_anotacoes_criada_idx on public.avd_anotacoes (criada_em);

alter table public.avd_anotacoes enable row level security;
revoke all on public.avd_anotacoes from anon, authenticated;

-- ---------------------------------------------------------------------------------------------
-- Auxiliares

create or replace function public.avd_anotacao_exigir_admin()
returns void language plpgsql stable security definer set search_path = public as $$
begin
  perform public.avd_usuario();
  if not public.is_admin() then raise exception 'Somente a coordenação acessa as anotações.'; end if;
end;
$$;

-- Anotação em JSON, com a situação da avaliação do colaborador naquela competência.
create or replace function public.avd_anotacao_json(n public.avd_anotacoes)
returns jsonb language sql stable security definer set search_path = public as $$
  select jsonb_build_object(
    'id', n.id,
    'colaboradorId', n.colaborador_id,
    'colaboradorNome', coalesce(nullif(btrim(p.nome), ''), p.email, ''),
    'competencia', n.competencia,
    'texto', n.texto,
    'criadaEm', n.criada_em,
    'atualizadaEm', n.atualizada_em,
    'expiraEm', n.criada_em + interval '90 days',
    'enviadaEm', n.enviada_em,
    'avaliacao', (
      select jsonb_build_object(
        'id', a.id,
        'status', a.status,
        'recomendacoes', (
          select count(*) from jsonb_array_elements_text(coalesce(a.coordenacao->'recomendacoes', '[]'::jsonb)) r
          where btrim(r) <> ''
        )
      )
      from public.avd_avaliacoes a
      where a.user_id = n.colaborador_id and a.competencia = n.competencia
    )
  )
  from public.profiles p
  where p.id = n.colaborador_id
$$;

-- ---------------------------------------------------------------------------------------------
-- Funções chamadas pelo HUB (somente administradores)

-- Lista as anotações (apaga antes as que passaram de 90 dias).
create or replace function public.avd_anotacoes_listar()
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform public.avd_anotacao_exigir_admin();
  delete from public.avd_anotacoes where criada_em < now() - interval '90 days';
  return coalesce((
    select jsonb_agg(public.avd_anotacao_json(n) order by n.competencia desc, n.criada_em desc)
    from public.avd_anotacoes n
  ), '[]'::jsonb);
end;
$$;

-- Cria (p_id nulo) ou edita uma anotação. Ao mudar o texto, o colaborador ou a competência
-- de uma anotação já enviada, ela volta a poder ser enviada.
create or replace function public.avd_anotacao_salvar(p_id uuid, p_colaborador uuid, p_competencia text, p_texto text)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  v_txt text := btrim(coalesce(p_texto, ''));
  n public.avd_anotacoes;
begin
  perform public.avd_anotacao_exigir_admin();
  if v_txt = '' then raise exception 'Escreva a anotação.'; end if;
  if length(v_txt) > 4000 then raise exception 'Anotação com mais de 4.000 caracteres.'; end if;
  if coalesce(p_competencia, '') !~ '^\d{4}-(0[1-9]|1[0-2])$' then raise exception 'Competência inválida.'; end if;
  if not exists (select 1 from public.profiles where id = p_colaborador and coalesce(active, true) and coalesce(role::text, '') <> 'admin') then
    raise exception 'Escolha um colaborador ativo.';
  end if;
  if p_id is null then
    insert into public.avd_anotacoes (colaborador_id, competencia, texto, criada_por)
    values (p_colaborador, p_competencia, v_txt, auth.uid())
    returning * into n;
  else
    update public.avd_anotacoes
    set colaborador_id = p_colaborador, competencia = p_competencia, texto = v_txt, atualizada_em = now(),
        enviada_em = case when texto = v_txt and colaborador_id = p_colaborador and competencia = p_competencia then enviada_em else null end,
        enviada_avaliacao = case when texto = v_txt and colaborador_id = p_colaborador and competencia = p_competencia then enviada_avaliacao else null end
    where id = p_id
    returning * into n;
    if not found then raise exception 'Anotação não encontrada (pode ter passado dos 90 dias).'; end if;
  end if;
  return public.avd_anotacao_json(n);
end;
$$;

create or replace function public.avd_anotacao_excluir(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
begin
  perform public.avd_anotacao_exigir_admin();
  delete from public.avd_anotacoes where id = p_id;
  return jsonb_build_object('ok', true);
end;
$$;

-- Envia a anotação para as recomendações da avaliação do colaborador na competência dela.
create or replace function public.avd_anotacao_enviar(p_id uuid)
returns jsonb language plpgsql security definer set search_path = public as $$
declare
  n public.avd_anotacoes;
  a public.avd_avaliacoes;
  v_recs jsonb;
  v_mes text;
begin
  perform public.avd_anotacao_exigir_admin();
  select * into n from public.avd_anotacoes where id = p_id for update;
  if not found then raise exception 'Anotação não encontrada (pode ter passado dos 90 dias).'; end if;
  v_mes := substr(n.competencia, 6, 2) || '/' || substr(n.competencia, 1, 4);
  select * into a from public.avd_avaliacoes where user_id = n.colaborador_id and competencia = n.competencia for update;
  if not found or a.status = 'rascunho' then
    raise exception 'O colaborador ainda não salvou a avaliação de % para a coordenação.', v_mes;
  end if;
  if a.status not in ('enviada', 'em_correcao') then
    raise exception 'A avaliação de % já foi finalizada. Reabra-a para incluir recomendações.', v_mes;
  end if;
  select coalesce(jsonb_agg(to_jsonb(btrim(r))), '[]'::jsonb) into v_recs
  from jsonb_array_elements_text(coalesce(a.coordenacao->'recomendacoes', '[]'::jsonb)) r
  where btrim(r) <> '';
  if v_recs @> jsonb_build_array(btrim(n.texto)) then
    raise exception 'Esta anotação já está nas recomendações da avaliação.';
  end if;
  if jsonb_array_length(v_recs) >= 5 then
    raise exception 'A avaliação de % já tem 5 recomendações (o máximo). Abra a correção e libere um espaço.', v_mes;
  end if;
  update public.avd_avaliacoes
  set coordenacao = jsonb_set(coalesce(coordenacao, '{}'::jsonb), '{recomendacoes}', v_recs || jsonb_build_array(btrim(n.texto))),
      corrigida_por = auth.uid(), updated_at = now()
  where id = a.id;
  perform public.avd_log(a.id, 'Incluiu recomendação das anotações', left(btrim(n.texto), 300));
  update public.avd_anotacoes set enviada_em = now(), enviada_avaliacao = a.id where id = n.id returning * into n;
  return public.avd_anotacao_json(n);
end;
$$;

-- ---------------------------------------------------------------------------------------------
-- Permissões

revoke all on function public.avd_anotacao_exigir_admin() from public, anon, authenticated;
revoke all on function public.avd_anotacao_json(public.avd_anotacoes) from public, anon, authenticated;
revoke all on function public.avd_anotacoes_listar() from public, anon;
revoke all on function public.avd_anotacao_salvar(uuid, uuid, text, text) from public, anon;
revoke all on function public.avd_anotacao_excluir(uuid) from public, anon;
revoke all on function public.avd_anotacao_enviar(uuid) from public, anon;
grant execute on function public.avd_anotacoes_listar() to authenticated;
grant execute on function public.avd_anotacao_salvar(uuid, uuid, text, text) to authenticated;
grant execute on function public.avd_anotacao_excluir(uuid) to authenticated;
grant execute on function public.avd_anotacao_enviar(uuid) to authenticated;

select pg_notify('pgrst', 'reload schema') as postgrest_schema_reload_requested;

commit;
