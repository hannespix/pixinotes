-- M611 (Teil 1 von 2): Schlankes Signal statt Zeilen-Mitschnitt — „im Konto hat sich etwas geändert".
--
-- EINGESPIELT am 18.12.2026 (Freigabe des Eigentümers), auf dem Server unter dem Namen `konto_signal`.
-- Teil 2 ist weiter nur vorbereitet.
--
-- Befund (Dezember 2026): `public.konto_dateien` steht in der Publikation `supabase_realtime`. Für jede Änderung an
-- einer Zeile liest der Realtime-Dienst den ganzen Datensatz aus dem Schreibprotokoll und rechnet ihn für jedes
-- lauschende Gerät um (`realtime.list_changes`: 30 499 Aufrufe, 6 GB Zwischenspeicher). Die App braucht davon nur vier
-- Angaben: Tabelle, Name der Zeile, Besitzer, Art der Änderung — den Inhalt liest sie danach ohnehin selbst
-- (lib/kontoSync.ts, `realtimeStarten`: eigene Zeilen zählen nur bei `umgebung.json`, fremde nur bei Board-Zeilen).
--
-- Seit M611 sind die Board-Zeilen klein (große Inhalte liegen im Dateispeicher), der Mitschnitt kostet damit schon
-- rund ein Tausendstel. Diese Migration nimmt ihn ganz aus dem Weg — in zwei Schritten, damit kein Gerät taub wird:
--
--   Teil 1 (diese Datei): Ein Auslöser an `konto_dateien` schickt nach jeder Änderung ein kleines Signal über
--     Realtime-Broadcast (`realtime.send`, rund 200 Byte) — an das Thema des Besitzers und, bei Board-Zeilen mit
--     Freigabe, an das Thema dieses Boards. Wer zuhören darf, regelt eine Richtlinie an `realtime.messages`.
--     Danach laufen BEIDE Wege nebeneinander: Geräte ab M611 treten den Signal-Themen bei (und hören weiter auf den
--     Mitschnitt), ältere hören nur auf den Mitschnitt. Doppelte Meldungen fasst die App ohnehin zusammen (400 ms).
--   Teil 2 (20261216110000_konto_dateien_aus_publikation.sql): `konto_dateien` aus der Publikation nehmen — erst,
--     wenn Teil 1 läuft und geprüft ist.
--
-- Die Themen:
--   konto:<user_id>                — Änderungen an der eigenen `umgebung.json` (sie macht einen neuen Stand gültig)
--   board:<user_id>:<board_id>     — Änderungen an einer Board-Zeile, die für andere Konten freigegeben ist
-- Nutzlast (Ereignis `konto`): { "name": <Zeilenname>, "user_id": <Besitzer>, "type": "INSERT" | "UPDATE" | "DELETE" }
--
-- Die App (ab M611) tritt den Themen als PRIVATEN Kanälen bei. Ohne diese Migration lehnt der Server den Beitritt ab
-- (keine Richtlinie); die App merkt sich das für die Sitzung und bleibt beim bisherigen Weg. Mit ihr bekommt sie die
-- Signale — nichts an der App muss umgeschaltet werden.
--
-- Sicherheit: Senden darf über diese Themen niemand außer der Datenbank (es gibt keine Richtlinie zum Einfügen in
-- `realtime.messages`). Lesen darf das eigene Thema nur der Besitzer, das Thema eines Boards nur ein Konto mit
-- Freigabe dafür. Das Signal trägt keinen Inhalt.
--
-- Ein Fehler beim Senden (Realtime nicht eingerichtet, Funktion fehlt) bricht das Schreiben der Zeile NIE ab — der
-- Auslöser fängt jede Ausnahme; die Geräte holen den Stand dann wie bisher über den Abruf alle zehn Sekunden.
--
-- Wiederholbar. Einspielen: Supabase Dashboard → SQL Editor → ausführen.
-- Prüfen danach: zwei Geräte mit demselben Konto und aktueller App; eine Änderung auf dem einen erscheint auf dem
--   anderen binnen ein, zwei Sekunden. In der Datenbank:
--     select count(*) from realtime.messages where topic like 'konto:%' and inserted_at > now() - interval '10 minutes';
-- Rückweg:
--   drop trigger if exists konto_dateien_signal on public.konto_dateien;
--   drop function if exists public.konto_dateien_signal();
--   drop policy if exists pixinotes_konto_signal_lesen on realtime.messages;

create or replace function public.konto_dateien_signal()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  z record;
  board text;
begin
  if tg_op = 'DELETE' then z := old; else z := new; end if;
  begin
    -- Die eigene Umgebung: erst sie macht einen neuen Stand gültig (Board-Zeilen allein sind noch im Fluss)
    if z.name = 'umgebung.json' then
      perform realtime.send(
        jsonb_build_object('name', z.name, 'user_id', z.user_id, 'type', tg_op),
        'konto', 'konto:' || z.user_id::text, true);
    elsif z.name like 'board-%.json' then
      board := substr(z.name, 7, length(z.name) - 11);
      -- nur, wenn jemand zuhören darf: ein Board ohne Freigabe braucht kein eigenes Signal
      if exists (select 1 from public.board_freigaben f where f.besitzer = z.user_id and f.board_id = board) then
        perform realtime.send(
          jsonb_build_object('name', z.name, 'user_id', z.user_id, 'type', tg_op),
          'konto', 'board:' || z.user_id::text || ':' || board, true);
      end if;
    end if;
  exception when others then
    -- Das Signal ist eine Beschleunigung, keine Voraussetzung: Die Zeile wird in jedem Fall geschrieben
    null;
  end;
  return null;
end;
$$;
comment on function public.konto_dateien_signal() is 'PixiNotes M611: kleines Realtime-Signal nach einer Änderung an konto_dateien (statt Zeilen-Mitschnitt).';
revoke all on function public.konto_dateien_signal() from public, anon, authenticated;

drop trigger if exists konto_dateien_signal on public.konto_dateien;
create trigger konto_dateien_signal
  after insert or update or delete on public.konto_dateien
  for each row execute function public.konto_dateien_signal();

-- Wer den Signalen zuhören darf (private Kanäle prüfen diese Richtlinie beim Beitritt)
do $$
begin
  if to_regclass('realtime.messages') is null then
    raise notice 'realtime.messages fehlt – Realtime ist in diesem Projekt nicht eingerichtet; die Richtlinie wird ausgelassen.';
    return;
  end if;
  execute 'drop policy if exists pixinotes_konto_signal_lesen on realtime.messages';
  execute $p$
    create policy pixinotes_konto_signal_lesen on realtime.messages
      for select to authenticated
      using (
        realtime.messages.extension = 'broadcast'
        and (
          (select realtime.topic()) = 'konto:' || (select auth.uid())::text
          or exists (
            select 1 from public.board_freigaben f
            where f.gast_id = (select auth.uid())
              and (select realtime.topic()) = 'board:' || f.besitzer::text || ':' || f.board_id
          )
        )
      )
  $p$;
end;
$$;
