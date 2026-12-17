-- Aides communes aux tests SQL (db/tests/run.sh).
-- Aide : exécute sql sous le rôle donné et vérifie qu'une erreur dont le message contient attendu survient.
create or replace function pg_temp.doit_echouer(role_ text, sql text, attendu text, titre text)
returns void language plpgsql as $$
declare msg text;
begin
  begin
    execute format('set local role %I', role_);
    execute sql;
    reset role;
  exception when others then
    reset role;
    msg := sqlerrm;
    if position(attendu in msg) = 0 then
      raise exception 'ÉCHEC % : erreur « % » au lieu de « % »', titre, msg, attendu;
    end if;
    raise notice 'ok  %', titre;
    return;
  end;
  raise exception 'ÉCHEC % : aucune erreur', titre;
end $$;

create or replace function pg_temp.egal(obtenu anyelement, attendu anyelement, titre text)
returns void language plpgsql as $$
begin
  if obtenu is distinct from attendu then
    raise exception 'ÉCHEC % : obtenu %, attendu %', titre, obtenu, attendu;
  end if;
  raise notice 'ok  %', titre;
end $$;

