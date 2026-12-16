-- M611 (Teil 2 von 2): `konto_dateien` aus dem Zeilen-Mitschnitt von Realtime nehmen.
--
-- VORBEREITET, NICHT EINGESPIELT. Erst ausführen, wenn
--   1. Teil 1 (20261216100000_konto_signal.sql) eingespielt ist und die Signale nachweislich ankommen
--      (zwei Geräte mit aktueller App: eine Änderung erscheint auf dem anderen binnen ein, zwei Sekunden), und
--   2. die benutzten Geräte die App-Fassung ab M611 geladen haben.
--
-- Was sich ändert: Der Realtime-Dienst liest Änderungen an `konto_dateien` nicht mehr aus dem Schreibprotokoll
-- (`realtime.list_changes` hat für diese Tabelle nichts mehr zu tun). Geräte ab M611 erfahren Änderungen über das
-- Signal aus Teil 1. Ein Gerät mit ÄLTERER App-Fassung bekommt für `konto_dateien` keine Live-Meldung mehr — es
-- gleicht weiter ab, aber über seinen Abruf alle zehn Sekunden (eigene Boards) bzw. alle sechzig Sekunden (geteilte
-- Boards anderer Konten). Es geht dabei nichts verloren, es dauert nur länger, bis eine fremde Änderung erscheint.
--
-- `board_freigaben` bleibt in der Publikation: Die Tabelle ist klein, ändert sich selten, und die App hört dort auf
-- neue Einladungen und Rollenwechsel.
--
-- Wiederholbar. Einspielen: Supabase Dashboard → SQL Editor → ausführen.
-- Rückweg (der Mitschnitt läuft dann wieder wie vor M611):
--   alter publication supabase_realtime add table public.konto_dateien;

do $$
begin
  if exists (
    select 1 from pg_publication_tables
    where pubname = 'supabase_realtime' and schemaname = 'public' and tablename = 'konto_dateien'
  ) then
    alter publication supabase_realtime drop table public.konto_dateien;
  end if;
end;
$$;
